import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { type Hex, pad, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { deploySuite, USD } from './helpers/fixture.js';

const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

void describe('PocketRouter — Open Bearer Claim Links', function () {
  void it('supports direct claim with ephemeral-key signature and creates decryptable receipt', async function (t) {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 2_000n * USD);

    const ephemeralKey = generatePrivateKey();
    const ephemeralAccount = privateKeyToAccount(ephemeralKey);
    const expiresAt = (await f.blockTimestamp()) + 3_600n;
    const { externalEuint64, inputProof } = await f.encryptAmount(450n * USD, f.alice.account.address);

    const createTx = await f.router.write.createOpenClaimLink(
      [ephemeralAccount.address, externalEuint64, inputProof, expiresAt],
      { account: f.alice.account },
    );
    const createHcu = await f.fhevm.computeTransactionHCU(createTx);
    t.diagnostic(`createOpenClaimLink HCU: global=${createHcu.globalHCU}, maxDepth=${createHcu.maxHCUDepth}`);
    assert.ok(createHcu.globalHCU > 0 && createHcu.globalHCU <= 20_000_000);

    assert.equal(await f.router.read.nextOpenLinkId(), 1n);
    assert.equal(await f.balanceOf(f.alice), 1_550n * USD);

    const [sender, claimSigner, storedExpiresAt, claimedBefore, reclaimedBefore] =
      await f.router.read.getOpenClaimLink([0n]);
    assert.equal(sender.toLowerCase(), f.alice.account.address.toLowerCase());
    assert.equal(claimSigner.toLowerCase(), ephemeralAccount.address.toLowerCase());
    assert.equal(storedExpiresAt, expiresAt);
    assert.equal(claimedBefore, false);
    assert.equal(reclaimedBefore, false);

    // Direct claim: Bob signs with the ephemeral key from the URL fragment and submits directly
    const deadline = (await f.blockTimestamp()) + 600n;
    const sig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline,
    });

    const claimTx = await f.router.write.claimOpenLink([0n, f.bob.account.address, deadline, sig], {
      account: f.bob.account,
    });
    const claimHcu = await f.fhevm.computeTransactionHCU(claimTx);
    t.diagnostic(`claimOpenLink (direct) HCU: global=${claimHcu.globalHCU}, maxDepth=${claimHcu.maxHCUDepth}`);
    assert.ok(claimHcu.globalHCU > 0 && claimHcu.globalHCU <= 20_000_000);

    assert.equal(await f.balanceOf(f.bob), 450n * USD);
    const [, , , claimedAfter, reclaimedAfter] = await f.router.read.getOpenClaimLink([0n]);
    assert.equal(claimedAfter, true);
    assert.equal(reclaimedAfter, false);

    // Receipt recorded and decryptable strictly by sender and recipient
    const receipt = await f.router.read.receiptOf([1n]);
    assert.equal(receipt.from.toLowerCase(), f.alice.account.address.toLowerCase());
    assert.equal(receipt.to.toLowerCase(), f.bob.account.address.toLowerCase());
    assert.equal(await f.decryptAmount(receipt.amount, f.alice), 450n * USD);
    assert.equal(await f.decryptAmount(receipt.amount, f.bob), 450n * USD);
    await assert.rejects(f.decryptAmount(receipt.amount, f.attacker), /not authorized/i);
  });

  void it('supports relayed gasless claim to a fresh zero-tBNB wallet', async function (t) {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 1_000n * USD);

    const ephemeralAccount = privateKeyToAccount(generatePrivateKey());
    const freshRecipient = privateKeyToAccount(generatePrivateKey());
    assert.equal(await f.publicClient.getBalance({ address: freshRecipient.address }), 0n);

    const expiresAt = (await f.blockTimestamp()) + 3_600n;
    const { externalEuint64, inputProof } = await f.encryptAmount(275n * USD, f.alice.account.address);
    await f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, expiresAt], {
      account: f.alice.account,
    });

    const deadline = (await f.blockTimestamp()) + 600n;
    const sig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: freshRecipient.address,
      deadline,
    });

    const txHash = await f.router.write.claimOpenLink([0n, freshRecipient.address, deadline, sig], {
      account: f.relayer.account,
    });
    const hcu = await f.fhevm.computeTransactionHCU(txHash);
    t.diagnostic(`claimOpenLink (relayed) HCU: global=${hcu.globalHCU}, maxDepth=${hcu.maxHCUDepth}`);
    assert.ok(hcu.globalHCU > 0 && hcu.globalHCU <= 20_000_000);

    // Fresh wallet still has 0 native gas yet holds and can decrypt 275 cUSDC and its receipt
    assert.equal(await f.publicClient.getBalance({ address: freshRecipient.address }), 0n);
    assert.equal(await f.balanceOf(freshRecipient), 275n * USD);
    assert.equal(await f.token.read.confidentialBalanceOf([f.relayer.account.address]), pad('0x0'));

    const receipt = await f.router.read.receiptOf([1n]);
    assert.equal(await f.decryptAmount(receipt.amount, f.alice), 275n * USD);
    assert.equal(await f.decryptAmount(receipt.amount, freshRecipient), 275n * USD);
  });

  void it('blocks mempool front-runner and malicious relayer from swapping recipient', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 1_000n * USD);

    const ephemeralAccount = privateKeyToAccount(generatePrivateKey());
    const expiresAt = (await f.blockTimestamp()) + 3_600n;
    const { externalEuint64, inputProof } = await f.encryptAmount(300n * USD, f.alice.account.address);
    await f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, expiresAt], {
      account: f.alice.account,
    });

    const deadline = (await f.blockTimestamp()) + 600n;
    const validSigForBob = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline,
    });

    // Front-runner sees Bob's pending tx and tries to substitute recipient = attacker
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.attacker.account.address, deadline, validSigForBob], {
        account: f.attacker.account,
      }),
      f.router,
      'InvalidSignature',
    );

    // Relayer receives Bob's signature and tries to divert payout to relayer
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.relayer.account.address, deadline, validSigForBob], {
        account: f.relayer.account,
      }),
      f.router,
      'InvalidSignature',
    );

    // Original signature still delivers strictly to Bob
    await f.router.write.claimOpenLink([0n, f.bob.account.address, deadline, validSigForBob], {
      account: f.relayer.account,
    });
    assert.equal(await f.balanceOf(f.bob), 300n * USD);
    assert.equal(await f.token.read.confidentialBalanceOf([f.attacker.account.address]), pad('0x0'));
    assert.equal(await f.token.read.confidentialBalanceOf([f.relayer.account.address]), pad('0x0'));
  });

  void it('rejects wrong ephemeral key, expired deadline, high-s malleable signature, and replay', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 1_000n * USD);

    const ephemeralAccount = privateKeyToAccount(generatePrivateKey());
    const wrongEphemeral = privateKeyToAccount(generatePrivateKey());
    const expiresAt = (await f.blockTimestamp()) + 3_600n;
    const { externalEuint64, inputProof } = await f.encryptAmount(150n * USD, f.alice.account.address);
    await f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, expiresAt], {
      account: f.alice.account,
    });

    const now = await f.blockTimestamp();
    const validDeadline = now + 600n;

    // 1. Wrong ephemeral key signing
    const wrongKeySig = await f.signOpenClaimLink(wrongEphemeral, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline: validDeadline,
    });
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.bob.account.address, validDeadline, wrongKeySig], {
        account: f.bob.account,
      }),
      f.router,
      'InvalidSignature',
    );

    // 2. Expired signature deadline
    const expiredDeadline = now - 1n;
    const expiredSig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline: expiredDeadline,
    });
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.bob.account.address, expiredDeadline, expiredSig], {
        account: f.bob.account,
      }),
      f.router,
      'SignatureExpired',
    );

    // 3. High-s malleable signature
    const validSig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline: validDeadline,
    });
    const rHex = validSig.slice(2, 66);
    const sVal = BigInt(`0x${validSig.slice(66, 130)}`);
    const vVal = parseInt(validSig.slice(130, 132), 16);
    const malleableS = (SECP256K1_N - sVal).toString(16).padStart(64, '0');
    const flippedV = (vVal === 27 ? 28 : 27).toString(16).padStart(2, '0');
    const malleableSig = `0x${rHex}${malleableS}${flippedV}` as Hex;

    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.bob.account.address, validDeadline, malleableSig], {
        account: f.bob.account,
      }),
      f.router,
      'InvalidSignature',
    );

    // 4. Valid claim succeeds
    await f.router.write.claimOpenLink([0n, f.bob.account.address, validDeadline, validSig], {
      account: f.bob.account,
    });
    assert.equal(await f.balanceOf(f.bob), 150n * USD);

    // 5. Replay attempt on already-claimed open link reverts
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.bob.account.address, validDeadline, validSig], {
        account: f.bob.account,
      }),
      f.router,
      'LinkAlreadyClaimed',
    );
  });

  void it('enforces open link expiry, blocks post-expiry claims, and allows sender-only single reclaim', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 1_000n * USD);

    const ephemeralAccount = privateKeyToAccount(generatePrivateKey());
    const expiresAt = (await f.blockTimestamp()) + 3_600n;
    const { externalEuint64, inputProof } = await f.encryptAmount(350n * USD, f.alice.account.address);
    await f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, expiresAt], {
      account: f.alice.account,
    });
    assert.equal(await f.balanceOf(f.alice), 650n * USD);

    // Cannot reclaim before expiry
    await f.viem.assertions.revertWithCustomError(
      f.router.write.reclaimExpiredOpenLink([0n], { account: f.alice.account }),
      f.router,
      'LinkNotExpired',
    );

    await f.advanceTime(3_601);

    // Claiming after expiry reverts
    const deadline = (await f.blockTimestamp()) + 600n;
    const sig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: f.bob.account.address,
      deadline,
    });
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, f.bob.account.address, deadline, sig], { account: f.bob.account }),
      f.router,
      'LinkExpired',
    );

    // Non-sender cannot reclaim
    await f.viem.assertions.revertWithCustomError(
      f.router.write.reclaimExpiredOpenLink([0n], { account: f.attacker.account }),
      f.router,
      'NotLinkSender',
    );

    // Sender reclaims and balance is restored
    await f.router.write.reclaimExpiredOpenLink([0n], { account: f.alice.account });
    assert.equal(await f.balanceOf(f.alice), 1_000n * USD);

    const [, , , claimed, reclaimed] = await f.router.read.getOpenClaimLink([0n]);
    assert.equal(claimed, false);
    assert.equal(reclaimed, true);

    // Reclaiming twice reverts
    await f.viem.assertions.revertWithCustomError(
      f.router.write.reclaimExpiredOpenLink([0n], { account: f.alice.account }),
      f.router,
      'LinkAlreadyReclaimed',
    );
  });

  void it('validates claimSigner, expiresAt TTL bounds, unknown link IDs, and zero recipient', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 1_000n * USD);

    const ephemeralAccount = privateKeyToAccount(generatePrivateKey());
    const now = await f.blockTimestamp();
    const maxTtl = await f.router.read.MAX_LINK_TTL();
    const { externalEuint64, inputProof } = await f.encryptAmount(50n * USD, f.alice.account.address);

    // Zero claimSigner
    await f.viem.assertions.revertWithCustomError(
      f.router.write.createOpenClaimLink([zeroAddress, externalEuint64, inputProof, now + 3_600n], {
        account: f.alice.account,
      }),
      f.router,
      'ZeroAddress',
    );

    // Past expiresAt
    await f.viem.assertions.revertWithCustomError(
      f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, now], {
        account: f.alice.account,
      }),
      f.router,
      'InvalidTtl',
    );

    // Exceeds MAX_LINK_TTL
    await f.viem.assertions.revertWithCustomError(
      f.router.write.createOpenClaimLink(
        [ephemeralAccount.address, externalEuint64, inputProof, now + maxTtl + 100n],
        { account: f.alice.account },
      ),
      f.router,
      'InvalidTtl',
    );

    // Unknown openLinkId
    await f.viem.assertions.revertWithCustomError(
      f.router.read.getOpenClaimLink([99n]),
      f.router,
      'UnknownLink',
    );

    // Create valid open link, then reject zero recipient on claim
    await f.router.write.createOpenClaimLink([ephemeralAccount.address, externalEuint64, inputProof, now + 3_600n], {
      account: f.alice.account,
    });
    const deadline = (await f.blockTimestamp()) + 600n;
    const sig = await f.signOpenClaimLink(ephemeralAccount, {
      openLinkId: 0n,
      recipient: zeroAddress,
      deadline,
    });
    await f.viem.assertions.revertWithCustomError(
      f.router.write.claimOpenLink([0n, zeroAddress, deadline, sig], { account: f.bob.account }),
      f.router,
      'ZeroAddress',
    );
  });
});
