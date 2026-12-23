import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pad, zeroAddress } from 'viem';

import { deploySuite, USD } from './helpers/fixture.js';

void describe('BalanceProofDesk', function () {
  void it('proves true and false including exact boundary equal, decryptable only by subject and verifier', async function (t) {
    const f = await deploySuite();
    // Exact boundary for rung 3 (1,000 USD)
    await f.fundAndApprove(f.alice, 1_000n * USD);
    await f.grantBalanceToDesk(f.alice);

    // Rung 3 = 1,000 USD (exact boundary -> true)
    const txEqual = await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account });
    const hcu = await f.fhevm.computeTransactionHCU(txEqual);
    t.diagnostic(`proveBalance HCU: global=${hcu.globalHCU}, maxDepth=${hcu.maxHCUDepth}`);
    assert.ok(hcu.globalHCU > 0 && hcu.globalHCU <= 20_000_000);
    assert.ok(hcu.maxHCUDepth > 0 && hcu.maxHCUDepth <= 5_000_000);

    // Rung 2 = 500 USD (below balance -> true) to verifier2
    await f.desk.write.proveBalance([f.verifier2.account.address, 2], { account: f.alice.account });
    // Rung 4 = 2,500 USD (above balance -> false) to verifier3
    await f.desk.write.proveBalance([f.verifier3.account.address, 4], { account: f.alice.account });

    const pEqual = await f.desk.read.proofOf([1n]);
    const pBelow = await f.desk.read.proofOf([2n]);
    const pAbove = await f.desk.read.proofOf([3n]);

    assert.equal(await f.decryptBool(pEqual.answer, f.verifier1), true);
    assert.equal(await f.decryptBool(pEqual.answer, f.alice), true);
    assert.equal(await f.decryptBool(pBelow.answer, f.verifier2), true);
    assert.equal(await f.decryptBool(pAbove.answer, f.verifier3), false);

    // Outsider and other verifiers cannot decrypt proof 1
    assert.equal(await f.aclAllows(pEqual.answer, f.attacker.account.address), false);
    assert.equal(await f.aclAllows(pEqual.answer, f.verifier2.account.address), false);
    await assert.rejects(f.decryptBool(pEqual.answer, f.attacker), /not authorized/i);
    await assert.rejects(f.decryptBool(pEqual.answer, f.verifier2), /not authorized/i);

    // Verifier cannot decrypt Alice's actual cUSDC balance handle
    const balHandle = await f.token.read.confidentialBalanceOf([f.alice.account.address]);
    await assert.rejects(f.decryptAmount(balHandle, f.verifier1, f.token.address), /not authorized/i);
  });

  void it('reverts NotGranted when balance handle is ungranted, uninitialized, or from a different token', async function () {
    const f = await deploySuite();

    // 1. Uninitialized balance (never funded)
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier1.account.address, 0], { account: f.alice.account }),
      f.desk,
      'NotGranted',
    );

    // 2. Funded on configured token, but not granted to desk
    await f.mint(f.alice, 2_000n * USD);
    assert.equal(await f.desk.read.isBalanceGranted([f.alice.account.address]), false);
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account }),
      f.desk,
      'NotGranted',
    );

    // 3. Wrong-token handle granted to desk (cannot spoof configured token)
    await f.mint(f.alice, 10_000n * USD, f.wrongToken);
    await f.grantBalanceToDesk(f.alice, f.wrongToken);
    assert.equal(await f.desk.read.isBalanceGranted([f.alice.account.address]), false);
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account }),
      f.desk,
      'NotGranted',
    );

    // 4. Granting the live configured token handle succeeds
    await f.grantBalanceToDesk(f.alice, f.token);
    assert.equal(await f.desk.read.isBalanceGranted([f.alice.account.address]), true);
    await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account });
    const p = await f.desk.read.proofOf([1n]);
    assert.equal(await f.decryptBool(p.answer, f.verifier1), true);
  });

  void it('reverts NotGranted on stale handle after balance changes until re-granted', async function () {
    const f = await deploySuite();
    await f.fundAndApprove(f.alice, 2_000n * USD);
    const oldHandle = await f.grantBalanceToDesk(f.alice);

    // First proof succeeds with current handle
    await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account });
    assert.equal(await f.decryptBool((await f.desk.read.proofOf([1n])).answer, f.verifier1), true);

    // Alice spends 1,500 USD -> her balance handle rotates to a new ciphertext (now 500 USD)
    const { externalEuint64, inputProof } = await f.encryptAmount(1_500n * USD, f.alice.account.address);
    await f.router.write.sendPrivate([f.bob.account.address, externalEuint64, inputProof, pad('0x0')], {
      account: f.alice.account,
    });
    const newHandle = await f.token.read.confidentialBalanceOf([f.alice.account.address]);
    assert.notEqual(newHandle, oldHandle);
    assert.equal(await f.desk.read.isBalanceGranted([f.alice.account.address]), false);

    // Stale grant cannot be reused
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier2.account.address, 3], { account: f.alice.account }),
      f.desk,
      'NotGranted',
    );

    // Re-granting the new live handle works and reflects the updated 500 USD balance (rung 3 = 1,000 -> false)
    await f.grantBalanceToDesk(f.alice);
    await f.desk.write.proveBalance([f.verifier2.account.address, 3], { account: f.alice.account });
    assert.equal(await f.decryptBool((await f.desk.read.proofOf([2n])).answer, f.verifier2), false);
  });

  void it('rejects out-of-range ladder rung, zero verifier, and self-verification', async function () {
    const f = await deploySuite();
    await f.mint(f.alice, 1_000n * USD);
    await f.grantBalanceToDesk(f.alice);

    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier1.account.address, 7], { account: f.alice.account }),
      f.desk,
      'BadRung',
    );
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([zeroAddress, 0], { account: f.alice.account }),
      f.desk,
      'ZeroAddress',
    );
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.alice.account.address, 0], { account: f.alice.account }),
      f.desk,
      'SelfVerification',
    );
    await f.viem.assertions.revertWithCustomError(f.desk.read.ladder([7]), f.desk, 'BadRung');
  });

  void it('enforces 1-day per-(subject, verifier) cooldown and rolling 24h cap of 3 proofs per subject', async function () {
    const f = await deploySuite();
    await f.mint(f.alice, 5_000n * USD);
    await f.grantBalanceToDesk(f.alice);

    // Proof 1 at t0 to verifier1
    await f.desk.write.proveBalance([f.verifier1.account.address, 0], { account: f.alice.account });
    // Immediate repeat to same verifier1 -> VerifierCooldown
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier1.account.address, 1], { account: f.alice.account }),
      f.desk,
      'VerifierCooldown',
    );

    // Proof 2 at t0 + 1h to verifier2
    await f.advanceTime(3_600);
    await f.desk.write.proveBalance([f.verifier2.account.address, 0], { account: f.alice.account });

    // Proof 3 at t0 + 2h to verifier3
    await f.advanceTime(3_600);
    await f.desk.write.proveBalance([f.verifier3.account.address, 0], { account: f.alice.account });
    assert.equal(await f.desk.read.recentProofCount([f.alice.account.address]), 3);

    // Proof 4 at t0 + 3h to verifier4 -> hits rolling 24h cap (SubjectRateLimit)
    await f.advanceTime(3_600);
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier4.account.address, 0], { account: f.alice.account }),
      f.desk,
      'SubjectRateLimit',
    );

    // Advance 21h + 10s (total > 24h since Proof 1, but < 24h since Proof 2 & 3)
    // Oldest slot frees up -> verifier1 (also past 24h) can be proven again, then slot 2 is still locked
    await f.advanceTime(21 * 3_600 + 10);
    assert.equal(await f.desk.read.recentProofCount([f.alice.account.address]), 2);
    await f.desk.write.proveBalance([f.verifier1.account.address, 0], { account: f.alice.account });

    // Now 3 proofs are again inside the rolling 24h window -> verifier4 still blocked until Proof 2 ages out
    await f.viem.assertions.revertWithCustomError(
      f.desk.write.proveBalance([f.verifier4.account.address, 0], { account: f.alice.account }),
      f.desk,
      'SubjectRateLimit',
    );

    // Advance 1h + 10s so Proof 2 ages out -> verifier4 succeeds
    await f.advanceTime(3_610);
    await f.desk.write.proveBalance([f.verifier4.account.address, 0], { account: f.alice.account });
    assert.equal(await f.desk.read.proofCount(), 5n);
  });

  void it('blinds every proof with a fresh ciphertext handle even for identical balance and rung', async function () {
    const f = await deploySuite();
    await f.mint(f.alice, 1_500n * USD);
    await f.grantBalanceToDesk(f.alice);

    // Identical balance handle and identical rung (3 = 1,000 USD) across two proofs
    await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account });
    await f.desk.write.proveBalance([f.verifier2.account.address, 3], { account: f.alice.account });

    const p1 = await f.desk.read.proofOf([1n]);
    const p2 = await f.desk.read.proofOf([2n]);

    assert.notEqual(p1.answer, p2.answer, 'double-XOR random blinding must yield distinct handles');
    assert.equal(await f.decryptBool(p1.answer, f.verifier1), true);
    assert.equal(await f.decryptBool(p2.answer, f.verifier2), true);
    // Separate handles mean verifier1 cannot read p2 and verifier2 cannot read p1
    assert.equal(await f.aclAllows(p1.answer, f.verifier2.account.address), false);
    assert.equal(await f.aclAllows(p2.answer, f.verifier1.account.address), false);
  });
});
