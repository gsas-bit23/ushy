import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { type Address, type Hex, decodeEventLog, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { OPERATOR_FOREVER, USD } from './helpers/fixture.js';

const BUCKET_10 = 0;
const BUCKET_100 = 1;
const BUCKET_500 = 2;

const DENOM_10 = 10n * USD;
const DENOM_100 = 100n * USD;
const DENOM_500 = 500n * USD;

const ONE_HOUR = 3_600;
const MAX_GLOBAL_HCU = 20_000_000;
const MAX_DEPTH_HCU = 5_000_000;

const SENSITIVE_EVENT_FIELDS = new Set([
  'value',
  'amount',
  'secret',
  'secretHash',
  'answer',
  'balance',
  'cleartextTotal',
]);

async function deployBatcherFixture() {
  const connection = await network.create();
  const { fhevm, viem, provider } = connection;
  const publicClient = await viem.getPublicClient();
  const wallets = await viem.getWalletClients();
  const [alice, bob, carol, dave, erin, frank, relayer, attacker] = wallets;

  type Wallet = typeof alice;

  const usdc = await viem.deployContract('MockERC20', ['Mock USDC', 'USDC', 6]);
  const cUsdc = await viem.deployContract('MockConfidentialWrapper', [
    usdc.address,
    'Mock Confidential USDC',
    'cUSDC',
  ]);
  const batcher = await viem.deployContract('FixedExitBatcher', [cUsdc.address]);

  async function wrapUsdc(who: Wallet, amount: bigint) {
    await usdc.write.mint([who.account.address, amount], { account: who.account });
    await usdc.write.approve([cUsdc.address, amount], { account: who.account });
    await cUsdc.write.wrap([who.account.address, amount], { account: who.account });
  }

  async function approveBatcher(who: Wallet, until = OPERATOR_FOREVER) {
    await cUsdc.write.setOperator([batcher.address, until], { account: who.account });
  }

  async function fundAndApprove(who: Wallet, amount: bigint) {
    await wrapUsdc(who, amount);
    await approveBatcher(who);
  }

  async function encryptForBatcher(who: Wallet, amount: bigint) {
    return fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress: batcher.address,
      userAddress: who.account.address,
    });
  }

  async function joinBucket(who: Wallet, bucketId: number, exitRecipient: Address, amount: bigint) {
    const { externalEuint64, inputProof } = await encryptForBatcher(who, amount);
    return batcher.write.join([bucketId, exitRecipient, externalEuint64, inputProof], {
      account: who.account,
    });
  }

  async function cBalanceOf(who: Wallet): Promise<bigint> {
    const handle = await cUsdc.read.confidentialBalanceOf([who.account.address]);
    return fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: cUsdc.address,
      userAddress: who.account.address,
    });
  }

  async function usdcBalanceOf(addr: Address): Promise<bigint> {
    return usdc.read.balanceOf([addr]);
  }

  async function advanceTime(seconds: number) {
    await provider.request({ method: 'evm_increaseTime', params: [seconds] });
    await provider.request({ method: 'evm_mine', params: [] });
  }

  function freshExitAddress(): Address {
    return privateKeyToAccount(generatePrivateKey()).address;
  }

  async function buildFinalizeProofs(bucketId: number, batchId: bigint) {
    const summary = await batcher.read.getBatchSummary([bucketId, batchId]);
    const unwrapRequestId = summary[5];
    const slots = await batcher.read.getBatchSlots([bucketId, batchId]);
    const validHandles = slots[2];

    const unwrapDec = await fhevm.helpers.decryptPublicUint64WithSignatures({
      euint64: unwrapRequestId,
    });
    const validityDec = await fhevm.client.decryptPublicValuesWithSignatures({
      encryptedValues: validHandles,
    });
    const slotValids = validityDec.clearValues.map((tv) => Boolean(tv.value));

    return {
      unwrapRequestId,
      cleartextTotal: unwrapDec.clearValue,
      unwrapDecryptionProof: unwrapDec.checkSignaturesArgs.decryptionProof,
      slotValids,
      validityDecryptionProof: validityDec.checkSignaturesArgs.decryptionProof,
    };
  }

  async function gasOf(txHash: Hex): Promise<bigint> {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    return receipt.gasUsed;
  }

  return {
    fhevm,
    viem,
    publicClient,
    usdc,
    cUsdc,
    batcher,
    alice,
    bob,
    carol,
    dave,
    erin,
    frank,
    relayer,
    attacker,
    wrapUsdc,
    approveBatcher,
    fundAndApprove,
    encryptForBatcher,
    joinBucket,
    cBalanceOf,
    usdcBalanceOf,
    advanceTime,
    freshExitAddress,
    buildFinalizeProofs,
    gasOf,
  };
}

void describe('FixedExitBatcher', function () {
  void describe('Bucket configuration and join validation', function () {
    void it('serves 10, 100, and 500 cUSDC buckets and rejects invalid bucket IDs or zero exit recipient', async function () {
      const f = await deployBatcherFixture();
      assert.equal(await f.batcher.read.BUCKET_COUNT(), 3);
      assert.equal(await f.batcher.read.bucketDenomination([BUCKET_10]), DENOM_10);
      assert.equal(await f.batcher.read.bucketDenomination([BUCKET_100]), DENOM_100);
      assert.equal(await f.batcher.read.bucketDenomination([BUCKET_500]), DENOM_500);
      assert.equal(
        (await f.batcher.read.underlying()).toLowerCase(),
        f.usdc.address.toLowerCase(),
      );
      assert.equal(await f.batcher.read.wrapperRate(), 1n);

      await f.viem.assertions.revertWithCustomError(
        f.batcher.read.bucketDenomination([3]),
        f.batcher,
        'InvalidBucket',
      );

      await f.fundAndApprove(f.alice, 200n * USD);
      const enc = await f.encryptForBatcher(f.alice, DENOM_100);

      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.join([3, f.alice.account.address, enc.externalEuint64, enc.inputProof], {
          account: f.alice.account,
        }),
        f.batcher,
        'InvalidBucket',
      );

      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.join([BUCKET_100, zeroAddress, enc.externalEuint64, enc.inputProof], {
          account: f.alice.account,
        }),
        f.batcher,
        'ZeroAddress',
      );
    });

    void it('reverts when caller has not approved FixedExitBatcher as ERC-7984 operator', async function () {
      const f = await deployBatcherFixture();
      await f.wrapUsdc(f.alice, 200n * USD);
      // Do NOT call approveBatcher

      const enc = await f.encryptForBatcher(f.alice, DENOM_100);
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.join([BUCKET_100, f.alice.account.address, enc.externalEuint64, enc.inputProof], {
          account: f.alice.account,
        }),
        f.cUsdc,
        'ERC7984UnauthorizedSpender',
      );

      const summary = await f.batcher.read.getCurrentBatchSummary([BUCKET_100]);
      assert.equal(summary[4], 0n); // participantCount == 0
    });

    void it('rejects duplicate joins from the same address in the same batch', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 500n * USD);

      await f.joinBucket(f.alice, BUCKET_100, f.freshExitAddress(), DENOM_100);

      const enc2 = await f.encryptForBatcher(f.alice, DENOM_100);
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.join([BUCKET_100, f.freshExitAddress(), enc2.externalEuint64, enc2.inputProof], {
          account: f.alice.account,
        }),
        f.batcher,
        'DuplicateJoiner',
      );

      // Joining a DIFFERENT bucket simultaneously is allowed.
      await f.joinBucket(f.alice, BUCKET_10, f.freshExitAddress(), DENOM_10);
      assert.equal(await f.batcher.read.hasActiveSlot([BUCKET_100, 0n, f.alice.account.address]), true);
      assert.equal(await f.batcher.read.hasActiveSlot([BUCKET_10, 0n, f.alice.account.address]), true);
      assert.equal(await f.cBalanceOf(f.alice), 390n * USD);
    });
  });

  void describe('Full batch lifecycle: threshold execute and finalize', function () {
    void it('executes at threshold (4 joins), unwraps once, and pays exact DENOM USDC to each valid exitRecipient', async function () {
      const f = await deployBatcherFixture();
      const users = [f.alice, f.bob, f.carol, f.dave] as const;
      const exits = users.map(() => f.freshExitAddress());

      for (const u of users) {
        await f.fundAndApprove(u, 250n * USD);
      }

      // First 3 joins: cannot execute yet before deadline
      for (let i = 0; i < 3; i++) {
        await f.joinBucket(users[i], BUCKET_100, exits[i], DENOM_100);
      }
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.execute([BUCKET_100], { account: f.relayer.account }),
        f.batcher,
        'BatchNotReady',
      );

      // 4th join reaches BATCH_THRESHOLD = 4
      await f.joinBucket(users[3], BUCKET_100, exits[3], DENOM_100);
      const preExec = await f.batcher.read.getCurrentBatchSummary([BUCKET_100]);
      assert.equal(preExec[0], 0n); // batchId
      assert.equal(preExec[4], 4n); // participantCount
      assert.equal(preExec[5], true); // canExecuteNow

      // Verify user-decryptable slot handles
      const aliceSlot = await f.batcher.read.getSlotFor([BUCKET_100, 0n, f.alice.account.address]);
      assert.equal(aliceSlot[0], true);
      assert.equal(
        await f.fhevm.helpers.decryptUint64({
          euint64: aliceSlot[2],
          contractAddress: f.batcher.address,
          userAddress: f.alice.account.address,
        }),
        DENOM_100,
      );
      assert.equal(
        await f.fhevm.helpers.decryptBool({
          ebool: aliceSlot[3],
          contractAddress: f.batcher.address,
          userAddress: f.alice.account.address,
        }),
        true,
      );

      // Permissionless execute by relayer; opens batch 1 immediately
      await f.batcher.write.execute([BUCKET_100], { account: f.relayer.account });
      assert.equal(await f.batcher.read.currentBatchId([BUCKET_100]), 1n);

      // Someone can immediately join batch 1 while batch 0 is still awaiting finalize
      await f.fundAndApprove(f.erin, 100n * USD);
      await f.joinBucket(f.erin, BUCKET_100, f.freshExitAddress(), DENOM_100);
      assert.equal(await f.batcher.read.hasActiveSlot([BUCKET_100, 1n, f.erin.account.address]), true);

      // Permissionless finalize for batch 0
      const proofs = await f.buildFinalizeProofs(BUCKET_100, 0n);
      assert.equal(proofs.cleartextTotal, 4n * DENOM_100);
      assert.deepEqual(proofs.slotValids, [true, true, true, true]);

      await f.batcher.write.finalize(
        [
          BUCKET_100,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      // Every fresh exitRecipient received exactly 100 USDC; batcher retains 0 USDC
      for (let i = 0; i < 4; i++) {
        assert.equal(await f.usdcBalanceOf(exits[i]), DENOM_100);
        assert.equal(await f.cBalanceOf(users[i]), 150n * USD);
      }
      assert.equal(await f.usdcBalanceOf(f.batcher.address), 0n);

      // Double finalize is rejected
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.finalize(
          [
            BUCKET_100,
            0n,
            proofs.cleartextTotal,
            proofs.unwrapDecryptionProof,
            proofs.slotValids,
            proofs.validityDecryptionProof,
          ],
          { account: f.relayer.account },
        ),
        f.batcher,
        'BatchNotExecuting',
      );
    });
  });

  void describe('Invalid-join safety (underfunded & wrong-amount joins)', function () {
    void it('refunds wrong-amount and underfunded joins in encrypted cUSDC and pays them 0 USDC on finalize', async function () {
      const f = await deployBatcherFixture();
      // Alice & Carol are honest (valid 100 cUSDC)
      await f.fundAndApprove(f.alice, 300n * USD);
      await f.fundAndApprove(f.carol, 300n * USD);
      // Bob is underfunded: has 40 cUSDC, tries to join 100 cUSDC bucket -> ERC-7984 silently transfers 0
      await f.fundAndApprove(f.bob, 40n * USD);
      // Attacker has 500 cUSDC, deliberately sends wrong amount (25 cUSDC) into 100 cUSDC bucket
      await f.fundAndApprove(f.attacker, 500n * USD);

      const exitAlice = f.freshExitAddress();
      const exitBob = f.freshExitAddress();
      const exitCarol = f.freshExitAddress();
      const exitAttacker = f.freshExitAddress();

      await f.joinBucket(f.alice, BUCKET_100, exitAlice, DENOM_100);
      await f.joinBucket(f.bob, BUCKET_100, exitBob, DENOM_100); // underfunded -> silent 0
      await f.joinBucket(f.carol, BUCKET_100, exitCarol, DENOM_100);
      await f.joinBucket(f.attacker, BUCKET_100, exitAttacker, 25n * USD); // wrong amount -> refunded immediately

      // Check immediate encrypted balances: Bob keeps 40, Attacker keeps full 500 (25 refunded immediately!)
      assert.equal(await f.cBalanceOf(f.alice), 200n * USD);
      assert.equal(await f.cBalanceOf(f.bob), 40n * USD);
      assert.equal(await f.cBalanceOf(f.carol), 200n * USD);
      assert.equal(await f.cBalanceOf(f.attacker), 500n * USD);

      // Execute & finalize
      await f.batcher.write.execute([BUCKET_100], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_100, 0n);
      assert.equal(proofs.cleartextTotal, 2n * DENOM_100);
      assert.deepEqual(proofs.slotValids, [true, false, true, false]);

      // Forged slotValids trying to pay the attacker MUST revert
      await assert.rejects(
        f.batcher.write.finalize(
          [
            BUCKET_100,
            0n,
            proofs.cleartextTotal,
            proofs.unwrapDecryptionProof,
            [true, false, true, true],
            proofs.validityDecryptionProof,
          ],
          { account: f.attacker.account },
        ),
      );

      // Valid proof finalizes cleanly
      // First check mismatched cleartextTotal and wrong slotValids length revert cleanly
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.finalize(
          [
            BUCKET_100,
            0n,
            proofs.cleartextTotal + DENOM_100,
            proofs.unwrapDecryptionProof,
            proofs.slotValids,
            proofs.validityDecryptionProof,
          ],
          { account: f.attacker.account },
        ),
        f.batcher,
        'AccountingMismatch',
      );
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.finalize(
          [
            BUCKET_100,
            0n,
            proofs.cleartextTotal,
            proofs.unwrapDecryptionProof,
            [true, false],
            proofs.validityDecryptionProof,
          ],
          { account: f.attacker.account },
        ),
        f.batcher,
        'InvalidValidityLength',
      );

      await f.batcher.write.finalize(
        [
          BUCKET_100,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      // Honest joiners receive exact 100 USDC; invalid joiners receive 0 USDC
      assert.equal(await f.usdcBalanceOf(exitAlice), DENOM_100);
      assert.equal(await f.usdcBalanceOf(exitCarol), DENOM_100);
      assert.equal(await f.usdcBalanceOf(exitBob), 0n);
      assert.equal(await f.usdcBalanceOf(exitAttacker), 0n);
      assert.equal(await f.usdcBalanceOf(f.batcher.address), 0n);

      const summary = await f.batcher.read.getBatchSummary([BUCKET_100, 0n]);
      assert.equal(summary[0], 2); // BatchState.Finalized
      assert.equal(summary[6], 2n); // finalizedValidCount == 2
    });

    void it('handles an adversarial all-invalid batch without reverting or leaking funds', async function () {
      const f = await deployBatcherFixture();
      const attackers = [f.alice, f.bob, f.carol, f.dave] as const;
      const exits = attackers.map(() => f.freshExitAddress());

      for (const a of attackers) {
        await f.fundAndApprove(a, 5n * USD); // too little for 500 bucket
        await f.joinBucket(a, BUCKET_500, exits[attackers.indexOf(a)], DENOM_500);
      }

      await f.batcher.write.execute([BUCKET_500], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_500, 0n);
      assert.equal(proofs.cleartextTotal, 0n);
      assert.deepEqual(proofs.slotValids, [false, false, false, false]);

      await f.batcher.write.finalize(
        [
          BUCKET_500,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      for (const ex of exits) {
        assert.equal(await f.usdcBalanceOf(ex), 0n);
      }
    });

    void it('still finalizes cleanly if a third party calls cToken.finalizeUnwrap directly beforehand', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 100n * USD);
      await f.fundAndApprove(f.bob, 100n * USD);
      const exitA = f.freshExitAddress();
      const exitB = f.freshExitAddress();

      await f.joinBucket(f.alice, BUCKET_10, exitA, DENOM_10);
      await f.joinBucket(f.bob, BUCKET_10, exitB, DENOM_10);
      await f.advanceTime(ONE_HOUR + 1);

      await f.batcher.write.execute([BUCKET_10], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_10, 0n);

      // Third party directly calls cToken.finalizeUnwrap before FixedExitBatcher.finalize
      await f.cUsdc.write.finalizeUnwrap(
        [proofs.unwrapRequestId, proofs.cleartextTotal, proofs.unwrapDecryptionProof],
        { account: f.attacker.account },
      );
      assert.equal(await f.usdcBalanceOf(f.batcher.address), 2n * DENOM_10);

      // FixedExitBatcher.finalize must NOT brick; it verifies KMS signatures and distributes USDC
      await f.batcher.write.finalize(
        [
          BUCKET_10,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      assert.equal(await f.usdcBalanceOf(exitA), DENOM_10);
      assert.equal(await f.usdcBalanceOf(exitB), DENOM_10);
      assert.equal(await f.usdcBalanceOf(f.batcher.address), 0n);
    });
  });

  void describe('Leave, deadline execute (>=2), and deadline cancel/reclaim (<2)', function () {
    void it('allows leaving an open batch before execution and refunds exact encrypted cUSDC', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 200n * USD);
      await f.fundAndApprove(f.bob, 200n * USD);
      await f.fundAndApprove(f.carol, 200n * USD);

      const exitA = f.freshExitAddress();
      const exitB = f.freshExitAddress();
      const exitC = f.freshExitAddress();

      await f.joinBucket(f.alice, BUCKET_100, exitA, DENOM_100);
      await f.joinBucket(f.bob, BUCKET_100, exitB, DENOM_100);
      await f.joinBucket(f.carol, BUCKET_100, exitC, DENOM_100);

      // Alice leaves before execution
      await f.batcher.write.leave([BUCKET_100], { account: f.alice.account });
      assert.equal(await f.cBalanceOf(f.alice), 200n * USD);
      assert.equal(await f.batcher.read.hasActiveSlot([BUCKET_100, 0n, f.alice.account.address]), false);

      // Leaving again fails
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.leave([BUCKET_100], { account: f.alice.account }),
        f.batcher,
        'NotInBatch',
      );

      // Remaining 2 participants (Bob & Carol) execute after deadline and finalize cleanly
      await f.advanceTime(ONE_HOUR + 1);
      await f.batcher.write.execute([BUCKET_100], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_100, 0n);
      assert.equal(proofs.cleartextTotal, 2n * DENOM_100);
      assert.deepEqual(proofs.slotValids, [true, true]);

      await f.batcher.write.finalize(
        [
          BUCKET_100,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      assert.equal(await f.usdcBalanceOf(exitA), 0n);
      assert.equal(await f.usdcBalanceOf(exitB), DENOM_100);
      assert.equal(await f.usdcBalanceOf(exitC), DENOM_100);
    });

    void it('cancels an expired batch with <2 joins, rolls over the bucket, and allows single reclaim only', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 500n * USD);
      await f.fundAndApprove(f.bob, 500n * USD);

      await f.joinBucket(f.alice, BUCKET_500, f.freshExitAddress(), DENOM_500);
      assert.equal(await f.cBalanceOf(f.alice), 0n);

      // Before deadline: cancelExpiredBatch reverts
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.cancelExpiredBatch([BUCKET_500], { account: f.relayer.account }),
        f.batcher,
        'DeadlineNotReached',
      );

      // Advance past 1-hour deadline with only 1 join
      await f.advanceTime(ONE_HOUR + 1);

      // Execute reverts because joins < 2
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.execute([BUCKET_500], { account: f.relayer.account }),
        f.batcher,
        'BatchNotReady',
      );

      const cur = await f.batcher.read.getCurrentBatchSummary([BUCKET_500]);
      assert.equal(cur[5], false); // canExecuteNow
      assert.equal(cur[6], true); // canCancelNow

      // Permissionless cancel opens batch 1
      await f.batcher.write.cancelExpiredBatch([BUCKET_500], { account: f.relayer.account });
      assert.equal(await f.batcher.read.currentBatchId([BUCKET_500]), 1n);

      // Non-participant cannot reclaim
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.reclaim([BUCKET_500, 0n], { account: f.bob.account }),
        f.batcher,
        'NotInBatch',
      );

      // Alice reclaims her encrypted 500 cUSDC
      await f.batcher.write.reclaim([BUCKET_500, 0n], { account: f.alice.account });
      assert.equal(await f.cBalanceOf(f.alice), 500n * USD);

      // Double reclaim rejected
      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.reclaim([BUCKET_500, 0n], { account: f.alice.account }),
        f.batcher,
        'AlreadyReclaimed',
      );
    });

    void it('executes at deadline when >=2 joins exist and rejects cancelExpiredBatch', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 100n * USD);
      await f.fundAndApprove(f.bob, 100n * USD);
      const exitA = f.freshExitAddress();
      const exitB = f.freshExitAddress();

      await f.joinBucket(f.alice, BUCKET_10, exitA, DENOM_10);
      await f.joinBucket(f.bob, BUCKET_10, exitB, DENOM_10);

      await f.advanceTime(ONE_HOUR + 1);

      await f.viem.assertions.revertWithCustomError(
        f.batcher.write.cancelExpiredBatch([BUCKET_10], { account: f.relayer.account }),
        f.batcher,
        'BatchCanExecute',
      );

      await f.batcher.write.execute([BUCKET_10], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_10, 0n);
      await f.batcher.write.finalize(
        [
          BUCKET_10,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      assert.equal(await f.usdcBalanceOf(exitA), DENOM_10);
      assert.equal(await f.usdcBalanceOf(exitB), DENOM_10);
    });

    void it('auto-cancels a stale expired solo batch when a new user joins so buckets never deadlock', async function () {
      const f = await deployBatcherFixture();
      await f.fundAndApprove(f.alice, 100n * USD);
      await f.fundAndApprove(f.bob, 100n * USD);

      await f.joinBucket(f.alice, BUCKET_10, f.freshExitAddress(), DENOM_10);
      await f.advanceTime(ONE_HOUR + 1);

      // Bob joins after Alice's solo batch expired -> batch 0 auto-cancels, Bob lands in batch 1
      await f.joinBucket(f.bob, BUCKET_10, f.freshExitAddress(), DENOM_10);
      assert.equal(await f.batcher.read.currentBatchId([BUCKET_10]), 1n);
      assert.equal(await f.batcher.read.hasActiveSlot([BUCKET_10, 1n, f.bob.account.address]), true);

      // Alice still reclaims her encrypted cUSDC from batch 0
      await f.batcher.write.reclaim([BUCKET_10, 0n], { account: f.alice.account });
      assert.equal(await f.cBalanceOf(f.alice), 100n * USD);
    });
  });

  void describe('Event leak audit, gas, and HCU measurements', function () {
    void it('emits zero confidential plaintext amount fields in FixedExitBatcher events and records gas + HCU', async function () {
      const f = await deployBatcherFixture();

      // 1. Static ABI audit on FixedExitBatcher events
      for (const item of f.batcher.abi) {
        if (item.type !== 'event') continue;
        for (const input of item.inputs) {
          assert.equal(
            SENSITIVE_EVENT_FIELDS.has(input.name ?? ''),
            false,
            `Event ${item.name} exposes sensitive field "${input.name}"`,
          );
        }
      }

      // 2. Live lifecycle measurements
      const users = [f.alice, f.bob, f.carol, f.dave, f.erin] as const;
      for (const u of users) {
        await f.fundAndApprove(u, 1_000n * USD);
      }

      const startBlock = await f.publicClient.getBlockNumber();

      // Join 1..4 on bucket 100
      const join1Tx = await f.joinBucket(f.alice, BUCKET_100, f.freshExitAddress(), DENOM_100);
      const join2Tx = await f.joinBucket(f.bob, BUCKET_100, f.freshExitAddress(), DENOM_100);
      const join3Tx = await f.joinBucket(f.carol, BUCKET_100, f.freshExitAddress(), DENOM_100);

      // Measure leave
      const leaveTx = await f.batcher.write.leave([BUCKET_100], { account: f.carol.account });
      // Re-join carol and add dave to reach 4
      const join3AgainTx = await f.joinBucket(f.carol, BUCKET_100, f.freshExitAddress(), DENOM_100);
      const join4Tx = await f.joinBucket(f.dave, BUCKET_100, f.freshExitAddress(), DENOM_100);

      const execTx = await f.batcher.write.execute([BUCKET_100], { account: f.relayer.account });
      const proofs = await f.buildFinalizeProofs(BUCKET_100, 0n);
      const finTx = await f.batcher.write.finalize(
        [
          BUCKET_100,
          0n,
          proofs.cleartextTotal,
          proofs.unwrapDecryptionProof,
          proofs.slotValids,
          proofs.validityDecryptionProof,
        ],
        { account: f.relayer.account },
      );

      // Also measure cancelExpiredBatch + reclaim on bucket 10
      await f.joinBucket(f.erin, BUCKET_10, f.freshExitAddress(), DENOM_10);
      await f.advanceTime(ONE_HOUR + 1);
      const cancelTx = await f.batcher.write.cancelExpiredBatch([BUCKET_10], { account: f.relayer.account });
      const reclaimTx = await f.batcher.write.reclaim([BUCKET_10, 0n], { account: f.erin.account });

      const endBlock = await f.publicClient.getBlockNumber();

      // Decode every log emitted by FixedExitBatcher and assert no sensitive fields exist
      const logs = await f.publicClient.getLogs({
        address: f.batcher.address,
        fromBlock: startBlock,
        toBlock: endBlock,
      });
      assert.ok(logs.length >= 9, `Expected >= 9 FixedExitBatcher logs, got ${logs.length}`);
      for (const log of logs) {
        const decoded = decodeEventLog({
          abi: f.batcher.abi,
          data: log.data,
          topics: log.topics,
        });
        const argsObj = (decoded.args ?? {}) as Record<string, unknown>;
        for (const key of Object.keys(argsObj)) {
          assert.equal(
            SENSITIVE_EVENT_FIELDS.has(key),
            false,
            `Emitted event ${decoded.eventName} contained sensitive key ${key}`,
          );
        }
      }

      // Measure gas + HCU for each operation
      const ops: Array<{ label: string; tx: Hex }> = [
        { label: 'join (first in batch)', tx: join1Tx },
        { label: 'join (subsequent)', tx: join2Tx },
        { label: 'join (3rd)', tx: join3Tx },
        { label: 'leave (open batch)', tx: leaveTx },
        { label: 'join (re-join)', tx: join3AgainTx },
        { label: 'join (4th / threshold)', tx: join4Tx },
        { label: 'execute (4 slots)', tx: execTx },
        { label: 'finalize (4 valid slots)', tx: finTx },
        { label: 'cancelExpiredBatch', tx: cancelTx },
        { label: 'reclaim (cancelled)', tx: reclaimTx },
      ];

      console.log('\n  [FixedExitBatcher Gas & HCU Report (Local Mocked fhEVM)]');
      for (const op of ops) {
        const gas = await f.gasOf(op.tx);
        const hcu = await f.fhevm.computeTransactionHCU(op.tx);
        assert.ok(hcu.globalHCU <= MAX_GLOBAL_HCU, `${op.label} globalHCU exceeded limit`);
        assert.ok(hcu.maxHCUDepth <= MAX_DEPTH_HCU, `${op.label} maxHCUDepth exceeded limit`);
        console.log(
          `    ${op.label.padEnd(28)} gas=${String(gas).padStart(9)}   globalHCU=${String(hcu.globalHCU).padStart(9)}   maxDepth=${String(hcu.maxHCUDepth).padStart(9)}`,
        );
      }
    });
  });
});
