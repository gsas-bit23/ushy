import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { type Hex, keccak256, pad, stringToHex, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { deploySuite, USD } from './helpers/fixture.js';

void describe('PocketRouter', function () {
  void describe('Private send & receipts', function () {
    void it('transfers encrypted cUSDC, stores a persistent receipt, and restricts decryption to sender and recipient', async function (t) {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 5_000n * USD);

      const memoHash = keccak256(stringToHex('dinner-split'));
      const { externalEuint64, inputProof } = await f.encryptAmount(250n * USD, f.alice.account.address);

      const txHash = await f.router.write.sendPrivate([f.bob.account.address, externalEuint64, inputProof, memoHash], {
        account: f.alice.account,
      });

      const hcu = await f.fhevm.computeTransactionHCU(txHash);
      t.diagnostic(`sendPrivate HCU: global=${hcu.globalHCU}, maxDepth=${hcu.maxHCUDepth}`);
      assert.ok(hcu.globalHCU > 0 && hcu.globalHCU <= 20_000_000);
      assert.ok(hcu.maxHCUDepth > 0 && hcu.maxHCUDepth <= 5_000_000);

      assert.equal(await f.balanceOf(f.alice), 4_750n * USD);
      assert.equal(await f.balanceOf(f.bob), 250n * USD);

      assert.equal(await f.router.read.receiptCount(), 1n);
      const receipt = await f.router.read.receiptOf([1n]);
      assert.equal(receipt.from.toLowerCase(), f.alice.account.address.toLowerCase());
      assert.equal(receipt.to.toLowerCase(), f.bob.account.address.toLowerCase());
      assert.equal(receipt.memoHash, memoHash);
      assert.ok(receipt.timestamp > 0n);

      // Persistent ACL on router, sender, and recipient
      assert.equal(await f.aclAllows(receipt.amount, f.router.address), true);
      assert.equal(await f.aclAllows(receipt.amount, f.alice.account.address), true);
      assert.equal(await f.aclAllows(receipt.amount, f.bob.account.address), true);
      assert.equal(await f.aclAllows(receipt.amount, f.attacker.account.address), false);

      assert.equal(await f.decryptAmount(receipt.amount, f.alice), 250n * USD);
      assert.equal(await f.decryptAmount(receipt.amount, f.bob), 250n * USD);
      await assert.rejects(f.decryptAmount(receipt.amount, f.attacker), /not authorized/i);

      assert.deepEqual(await f.router.read.receiptIdsOf([f.alice.account.address, 0n, 10n]), [1n]);
      assert.deepEqual(await f.router.read.receiptIdsOf([f.bob.account.address, 0n, 10n]), [1n]);
    });

    void it('reverts when sender has not granted operator approval to PocketRouter', async function () {
      const f = await deploySuite();
      await f.mint(f.alice, 1_000n * USD);
      // Do NOT call setOperator

      const { externalEuint64, inputProof } = await f.encryptAmount(100n * USD, f.alice.account.address);
      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendPrivate([f.bob.account.address, externalEuint64, inputProof, pad('0x0')], {
          account: f.alice.account,
        }),
        f.token,
        'ERC7984UnauthorizedSpender',
      );
      assert.equal(await f.router.read.receiptCount(), 0n);
    });

    void it('records 0 in receipt when sender tries to send more than their balance', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 50n * USD);

      const { externalEuint64, inputProof } = await f.encryptAmount(500n * USD, f.alice.account.address);
      await f.router.write.sendPrivate([f.bob.account.address, externalEuint64, inputProof, pad('0x0')], {
        account: f.alice.account,
      });

      const receipt = await f.router.read.receiptOf([1n]);
      assert.equal(await f.decryptAmount(receipt.amount, f.alice), 0n);
      assert.equal(await f.decryptAmount(receipt.amount, f.bob), 0n);
      assert.equal(await f.balanceOf(f.alice), 50n * USD);
    });

    void it('rejects zero address and self-transfer', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 100n * USD);
      const { externalEuint64, inputProof } = await f.encryptAmount(10n * USD, f.alice.account.address);

      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendPrivate([zeroAddress, externalEuint64, inputProof, pad('0x0')], {
          account: f.alice.account,
        }),
        f.router,
        'ZeroAddress',
      );
      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendPrivate([f.alice.account.address, externalEuint64, inputProof, pad('0x0')], {
          account: f.alice.account,
        }),
        f.router,
        'SelfTransfer',
      );
    });
  });

  void describe('Decoy send (sendWithDecoys)', function () {
    void it('delivers real amount to real recipient, 0 to decoys, with identical per-leg event shapes', async function (t) {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const recipients = [f.bob.account.address, f.carol.account.address, f.dave.account.address] as const;
      // Middle leg (carol) is real; bob and dave are encrypted-zero decoys
      const { encryptedValues, inputProof } = await f.encryptAmounts(
        [0n, 375n * USD, 0n],
        f.alice.account.address,
      );

      const beforeBlock = await f.publicClient.getBlockNumber();
      const txHash = await f.router.write.sendWithDecoys(
        [
          [recipients[0], recipients[1], recipients[2]],
          [encryptedValues[0], encryptedValues[1], encryptedValues[2]],
          inputProof,
        ],
        { account: f.alice.account },
      );

      const hcu = await f.fhevm.computeTransactionHCU(txHash);
      t.diagnostic(`sendWithDecoys HCU: global=${hcu.globalHCU}, maxDepth=${hcu.maxHCUDepth}`);
      assert.ok(hcu.globalHCU > 0 && hcu.globalHCU <= 20_000_000);
      assert.ok(hcu.maxHCUDepth > 0 && hcu.maxHCUDepth <= 5_000_000);

      assert.equal(await f.balanceOf(f.alice), 625n * USD);
      assert.equal(await f.balanceOf(f.bob), 0n);
      assert.equal(await f.balanceOf(f.carol), 375n * USD);
      assert.equal(await f.balanceOf(f.dave), 0n);

      // Receipts recorded for every leg, isolated per leg recipient
      const r1 = await f.router.read.receiptOf([1n]);
      const r2 = await f.router.read.receiptOf([2n]);
      const r3 = await f.router.read.receiptOf([3n]);
      assert.equal(await f.decryptAmount(r1.amount, f.bob), 0n);
      assert.equal(await f.decryptAmount(r2.amount, f.carol), 375n * USD);
      assert.equal(await f.decryptAmount(r3.amount, f.dave), 0n);
      await assert.rejects(f.decryptAmount(r2.amount, f.bob), /not authorized/i);
      await assert.rejects(f.decryptAmount(r2.amount, f.dave), /not authorized/i);

      // Identical event shape for all 3 PrivateSent logs
      const txReceipt = await f.publicClient.getTransactionReceipt({ hash: txHash });
      const privateSentSig = keccak256(stringToHex('PrivateSent(uint256,address,address,bytes32)'));
      const legLogs = txReceipt.logs.filter(
        (log) =>
          log.address.toLowerCase() === f.router.address.toLowerCase() &&
          log.topics[0] === privateSentSig,
      );
      assert.equal(legLogs.length, 3);
      for (const log of legLogs) {
        assert.equal(log.topics.length, 4);
        assert.equal(log.data, pad('0x0')); // identical 32-byte zero memoHash
      }

      const batchEvents = await f.router.getEvents.DecoyBatchSent({}, { fromBlock: beforeBlock + 1n });
      assert.equal(batchEvents.length, 1);
      assert.deepEqual(batchEvents[0].args.receiptIds, [1n, 2n, 3n]);
    });

    void it('rejects duplicate recipients, zero address, or self in decoy list', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);
      const { encryptedValues, inputProof } = await f.encryptAmounts([1n, 0n, 0n], f.alice.account.address);
      const encTuple: [Hex, Hex, Hex] = [encryptedValues[0], encryptedValues[1], encryptedValues[2]];

      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendWithDecoys(
          [[f.bob.account.address, f.bob.account.address, f.carol.account.address], encTuple, inputProof],
          { account: f.alice.account },
        ),
        f.router,
        'DuplicateRecipient',
      );
      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendWithDecoys(
          [[f.bob.account.address, zeroAddress, f.carol.account.address], encTuple, inputProof],
          { account: f.alice.account },
        ),
        f.router,
        'ZeroAddress',
      );
      await f.viem.assertions.revertWithCustomError(
        f.router.write.sendWithDecoys(
          [[f.bob.account.address, f.alice.account.address, f.carol.account.address], encTuple, inputProof],
          { account: f.alice.account },
        ),
        f.router,
        'SelfTransfer',
      );
    });
  });

  void describe('Claim links (direct, front-run defense, replay, expiry, reclaim, relayed)', function () {
    void it('creates a claim link and lets the recipient claim with secret + EIP-712 signature', async function (t) {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 2_000n * USD);

      const secret = keccak256(stringToHex('secret-link-alpha-001'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(400n * USD, f.alice.account.address);

      const createTx = await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });
      const createHcu = await f.fhevm.computeTransactionHCU(createTx);
      t.diagnostic(`createClaimLink HCU: global=${createHcu.globalHCU}, maxDepth=${createHcu.maxHCUDepth}`);
      assert.ok(createHcu.globalHCU > 0 && createHcu.globalHCU <= 20_000_000);

      assert.equal(await f.balanceOf(f.alice), 1_600n * USD);

      const now = await f.blockTimestamp();
      const deadline = now + 600n;
      const nonce = await f.router.read.claimNonces([f.bob.account.address]);
      const sig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce,
        deadline,
      });

      const claimTx = await f.router.write.claim([1n, secret, deadline, sig], { account: f.bob.account });
      const claimHcu = await f.fhevm.computeTransactionHCU(claimTx);
      t.diagnostic(`claim HCU: global=${claimHcu.globalHCU}, maxDepth=${claimHcu.maxHCUDepth}`);
      assert.ok(claimHcu.globalHCU > 0 && claimHcu.globalHCU <= 20_000_000);

      assert.equal(await f.balanceOf(f.bob), 400n * USD);
      assert.equal(await f.router.read.claimNonces([f.bob.account.address]), 1n);

      const link = await f.router.read.linkOf([1n]);
      assert.equal(link.claimed, true);
      assert.equal(link.claimedBy.toLowerCase(), f.bob.account.address.toLowerCase());

      // Receipt created and decryptable by sender & recipient only
      const receipt = await f.router.read.receiptOf([1n]);
      assert.equal(await f.decryptAmount(receipt.amount, f.alice), 400n * USD);
      assert.equal(await f.decryptAmount(receipt.amount, f.bob), 400n * USD);
      await assert.rejects(f.decryptAmount(receipt.amount, f.attacker), /not authorized/i);
    });

    void it('rejects wrong secret', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const secret = keccak256(stringToHex('right-secret'));
      const wrongSecret = keccak256(stringToHex('wrong-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(100n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });

      const deadline = (await f.blockTimestamp()) + 600n;
      const sig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret: wrongSecret,
        nonce: 0n,
        deadline,
      });

      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, wrongSecret, deadline, sig], { account: f.bob.account }),
        f.router,
        'InvalidSecret',
      );
    });

    void it('blocks attacker front-running with stolen secret + own signature AND blocks relayer recipient swap', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const secret = keccak256(stringToHex('mempool-observed-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(250n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });

      const deadline = (await f.blockTimestamp()) + 600n;

      // Attack 1: Attacker sees `secret` in mempool and signs with attacker's OWN key for `recipient = attacker`.
      const attackerOwnSig = await f.signClaimLink(f.attacker, {
        linkId: 1n,
        recipient: f.attacker.account.address,
        secret,
        nonce: 0n,
        deadline,
      });
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, secret, deadline, attackerOwnSig], { account: f.attacker.account }),
        f.router,
        'InvalidSecret',
      );

      // Attack 2: Attacker intercepts Bob's valid signature and tries to call claimFor with attacker as recipient.
      const bobSig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline,
      });
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claimFor([1n, secret, f.attacker.account.address, deadline, bobSig], {
          account: f.attacker.account,
        }),
        f.router,
        'InvalidSecret',
      );

      // Attack 3: Attacker submits attackerOwnSig while naming Bob as recipient -> fails signature check.
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claimFor([1n, secret, f.bob.account.address, deadline, attackerOwnSig], {
          account: f.attacker.account,
        }),
        f.router,
        'InvalidSignature',
      );

      // Legitimate claim still succeeds and delivers funds strictly to Bob.
      await f.router.write.claimFor([1n, secret, f.bob.account.address, deadline, bobSig], {
        account: f.attacker.account,
      });
      assert.equal(await f.balanceOf(f.bob), 250n * USD);
      assert.equal(await f.token.read.confidentialBalanceOf([f.attacker.account.address]), pad('0x0'));
    });

    void it('prevents replay via claimed flag and incrementing recipient nonce', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const secret = keccak256(stringToHex('replay-test-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const e1 = await f.encryptAmount(100n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, e1.externalEuint64, e1.inputProof, 3600n], {
        account: f.alice.account,
      });
      const e2 = await f.encryptAmount(100n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, e2.externalEuint64, e2.inputProof, 3600n], {
        account: f.alice.account,
      });

      const deadline = (await f.blockTimestamp()) + 600n;
      const sigLink1Nonce0 = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline,
      });
      await f.router.write.claim([1n, secret, deadline, sigLink1Nonce0], { account: f.bob.account });

      // Replay on link 1 -> LinkAlreadyClaimed
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, secret, deadline, sigLink1Nonce0], { account: f.bob.account }),
        f.router,
        'LinkAlreadyClaimed',
      );

      // Replaying stale nonce 0 on link 2 -> InvalidSignature
      const sigLink2StaleNonce0 = await f.signClaimLink(f.bob, {
        linkId: 2n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline,
      });
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([2n, secret, deadline, sigLink2StaleNonce0], { account: f.bob.account }),
        f.router,
        'InvalidSignature',
      );

      // Using fresh nonce 1 succeeds on link 2
      const sigLink2Nonce1 = await f.signClaimLink(f.bob, {
        linkId: 2n,
        recipient: f.bob.account.address,
        secret,
        nonce: 1n,
        deadline,
      });
      await f.router.write.claim([2n, secret, deadline, sigLink2Nonce1], { account: f.bob.account });
      assert.equal(await f.balanceOf(f.bob), 200n * USD);
    });

    void it('enforces link expiry and lets only sender reclaim after expiry', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const secret = keccak256(stringToHex('expiring-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(300n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });
      assert.equal(await f.balanceOf(f.alice), 700n * USD);

      // Cannot reclaim before expiry
      await f.viem.assertions.revertWithCustomError(
        f.router.write.reclaimExpired([1n], { account: f.alice.account }),
        f.router,
        'LinkNotExpired',
      );

      await f.advanceTime(3601);

      // Cannot claim after expiry
      const deadline = (await f.blockTimestamp()) + 600n;
      const sig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline,
      });
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, secret, deadline, sig], { account: f.bob.account }),
        f.router,
        'LinkExpired',
      );

      // Non-sender cannot reclaim
      await f.viem.assertions.revertWithCustomError(
        f.router.write.reclaimExpired([1n], { account: f.attacker.account }),
        f.router,
        'NotLinkSender',
      );

      // Sender reclaims full escrowed amount
      await f.router.write.reclaimExpired([1n], { account: f.alice.account });
      assert.equal(await f.balanceOf(f.alice), 1_000n * USD);

      // Cannot reclaim twice
      await f.viem.assertions.revertWithCustomError(
        f.router.write.reclaimExpired([1n], { account: f.alice.account }),
        f.router,
        'LinkAlreadyReclaimed',
      );
    });

    void it('supports relayed claimFor by a third party to a zero-balance fresh recipient', async function (t) {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      // Brand-new recipient wallet with 0 native gas balance and 0 cUSDC
      const freshRecipient = privateKeyToAccount(generatePrivateKey());
      assert.equal(await f.publicClient.getBalance({ address: freshRecipient.address }), 0n);

      const secret = keccak256(stringToHex('gasless-fresh-wallet-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, freshRecipient.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(150n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });

      const deadline = (await f.blockTimestamp()) + 600n;
      const sig = await f.signClaimLink(freshRecipient, {
        linkId: 1n,
        recipient: freshRecipient.address,
        secret,
        nonce: 0n,
        deadline,
      });

      const txHash = await f.router.write.claimFor([1n, secret, freshRecipient.address, deadline, sig], {
        account: f.relayer.account,
      });
      const hcu = await f.fhevm.computeTransactionHCU(txHash);
      t.diagnostic(`relayed claimFor HCU: global=${hcu.globalHCU}, maxDepth=${hcu.maxHCUDepth}`);
      assert.ok(hcu.globalHCU > 0 && hcu.globalHCU <= 20_000_000);

      // Fresh recipient still has 0 native balance, yet owns and can decrypt 150 cUSDC
      assert.equal(await f.publicClient.getBalance({ address: freshRecipient.address }), 0n);
      assert.equal(await f.balanceOf(freshRecipient), 150n * USD);
      assert.equal(await f.token.read.confidentialBalanceOf([f.relayer.account.address]), pad('0x0'));
      assert.equal(toHex(await f.router.read.claimNonces([freshRecipient.address])), '0x1');
    });

    void it('rejects expired signature deadlines and malleable (high-s) ECDSA signatures', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 1_000n * USD);

      const secret = keccak256(stringToHex('malleability-and-deadline-secret'));
      const secretHash = await f.router.read.computeSecretHash([secret, f.bob.account.address]);
      const { externalEuint64, inputProof } = await f.encryptAmount(100n * USD, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, externalEuint64, inputProof, 3600n], {
        account: f.alice.account,
      });

      const now = await f.blockTimestamp();
      // 1. Expired signature deadline
      const expiredDeadline = now - 1n;
      const expiredSig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline: expiredDeadline,
      });
      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, secret, expiredDeadline, expiredSig], { account: f.bob.account }),
        f.router,
        'SignatureExpired',
      );

      // 2. Malleable signature: replace s with (N - s) and flip v (27 <-> 28)
      const validDeadline = now + 600n;
      const validSig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret,
        nonce: 0n,
        deadline: validDeadline,
      });
      const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
      const rHex = validSig.slice(2, 66);
      const sVal = BigInt(`0x${validSig.slice(66, 130)}`);
      const vVal = parseInt(validSig.slice(130, 132), 16);
      const malleableS = (SECP256K1_N - sVal).toString(16).padStart(64, '0');
      const flippedV = (vVal === 27 ? 28 : 27).toString(16).padStart(2, '0');
      const malleableSig = `0x${rHex}${malleableS}${flippedV}` as Hex;

      await f.viem.assertions.revertWithCustomError(
        f.router.write.claim([1n, secret, validDeadline, malleableSig], { account: f.bob.account }),
        f.router,
        'InvalidSignature',
      );

      // Original non-malleable signature succeeds
      await f.router.write.claim([1n, secret, validDeadline, validSig], { account: f.bob.account });
      assert.equal(await f.balanceOf(f.bob), 100n * USD);
    });
  });
});
