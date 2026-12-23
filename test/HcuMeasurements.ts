import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { keccak256, pad, stringToHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { deploySuite, USD } from './helpers/fixture.js';

const MAX_GLOBAL_HCU = 20_000_000;
const MAX_DEPTH_HCU = 5_000_000;

void describe('HCU measurements (local mocked coprocessor)', function () {
  void it('measures global HCU and max HCU depth for all core PocketRouter and BalanceProofDesk operations', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 10_000n * USD);

    const rows: Array<{ op: string; globalHCU: number; maxHCUDepth: number }> = [];
    const record = async (op: string, txHash: `0x${string}`) => {
      const { globalHCU, maxHCUDepth } = await f.fhevm.computeTransactionHCU(txHash);
      rows.push({ op, globalHCU, maxHCUDepth });
      assert.ok(globalHCU > 0 && globalHCU <= MAX_GLOBAL_HCU, `${op} globalHCU ${globalHCU} out of bounds`);
      assert.ok(maxHCUDepth > 0 && maxHCUDepth <= MAX_DEPTH_HCU, `${op} maxHCUDepth ${maxHCUDepth} out of bounds`);
    };

    // 1. sendPrivate
    const e1 = await f.encryptAmount(100n * USD, f.alice.account.address);
    await record(
      'PocketRouter.sendPrivate',
      await f.router.write.sendPrivate([f.bob.account.address, e1.externalEuint64, e1.inputProof, pad('0x0')], {
        account: f.alice.account,
      }),
    );

    // 2. sendWithDecoys (3 legs)
    const eDecoy = await f.encryptAmounts([0n, 200n * USD, 0n], f.alice.account.address);
    await record(
      'PocketRouter.sendWithDecoys (3 legs)',
      await f.router.write.sendWithDecoys(
        [
          [f.bob.account.address, f.carol.account.address, f.dave.account.address],
          [eDecoy.encryptedValues[0], eDecoy.encryptedValues[1], eDecoy.encryptedValues[2]],
          eDecoy.inputProof,
        ],
        { account: f.alice.account },
      ),
    );

    // 3. createClaimLink + claimFor
    const secret1 = keccak256(stringToHex('hcu-secret-1'));
    const hash1 = await f.router.read.computeSecretHash([secret1, f.bob.account.address]);
    const eLink1 = await f.encryptAmount(150n * USD, f.alice.account.address);
    await record(
      'PocketRouter.createClaimLink',
      await f.router.write.createClaimLink([hash1, eLink1.externalEuint64, eLink1.inputProof, 3600n], {
        account: f.alice.account,
      }),
    );

    const deadline = (await f.blockTimestamp()) + 600n;
    const sig1 = await f.signClaimLink(f.bob, {
      linkId: 1n,
      recipient: f.bob.account.address,
      secret: secret1,
      nonce: 0n,
      deadline,
    });
    await record(
      'PocketRouter.claimFor',
      await f.router.write.claimFor([1n, secret1, f.bob.account.address, deadline, sig1], {
        account: f.relayer.account,
      }),
    );

    // 4. reclaimExpired
    const secret2 = keccak256(stringToHex('hcu-secret-2'));
    const hash2 = await f.router.read.computeSecretHash([secret2, f.bob.account.address]);
    const eLink2 = await f.encryptAmount(50n * USD, f.alice.account.address);
    await f.router.write.createClaimLink([hash2, eLink2.externalEuint64, eLink2.inputProof, 60n], {
      account: f.alice.account,
    });
    await f.advanceTime(61);
    await record(
      'PocketRouter.reclaimExpired',
      await f.router.write.reclaimExpired([2n], { account: f.alice.account }),
    );

    // 5. createOpenClaimLink + claimOpenLink
    const openSigner1 = privateKeyToAccount(generatePrivateKey());
    const eOpen1 = await f.encryptAmount(120n * USD, f.alice.account.address);
    const openExp1 = (await f.blockTimestamp()) + 3_600n;
    await record(
      'PocketRouter.createOpenClaimLink',
      await f.router.write.createOpenClaimLink(
        [openSigner1.address, eOpen1.externalEuint64, eOpen1.inputProof, openExp1],
        { account: f.alice.account },
      ),
    );

    const openDeadline = (await f.blockTimestamp()) + 600n;
    const openSig = await f.signOpenClaimLink(openSigner1, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline: openDeadline,
    });
    await record(
      'PocketRouter.claimOpenLink',
      await f.router.write.claimOpenLink([0n, f.bob.account.address, openDeadline, openSig], {
        account: f.relayer.account,
      }),
    );

    // 6. reclaimExpiredOpenLink
    const openSigner2 = privateKeyToAccount(generatePrivateKey());
    const eOpen2 = await f.encryptAmount(40n * USD, f.alice.account.address);
    const openExp2 = (await f.blockTimestamp()) + 60n;
    await f.router.write.createOpenClaimLink(
      [openSigner2.address, eOpen2.externalEuint64, eOpen2.inputProof, openExp2],
      { account: f.alice.account },
    );
    await f.advanceTime(61);
    await record(
      'PocketRouter.reclaimExpiredOpenLink',
      await f.router.write.reclaimExpiredOpenLink([1n], { account: f.alice.account }),
    );

    // 7. BalanceProofDesk.proveBalance
    await f.grantBalanceToDesk(f.alice);
    await record(
      'BalanceProofDesk.proveBalance',
      await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account }),
    );

    console.log('\n  [HCU Report — Zama v0.14 limits: global <= 20,000,000, maxDepth <= 5,000,000]');
    for (const r of rows) {
      console.log(
        `    ${r.op.padEnd(38)} globalHCU=${String(r.globalHCU).padStart(9)}   maxHCUDepth=${String(r.maxHCUDepth).padStart(9)}`,
      );
    }
  });
});
