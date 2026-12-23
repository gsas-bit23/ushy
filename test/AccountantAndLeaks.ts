import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { type Hex, decodeEventLog, keccak256, pad, stringToHex, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { deploySuite, USD } from './helpers/fixture.js';

void describe('Accountant delegation & Event leak check', function () {
  void describe('Accountant ACL delegation scoped to PocketRouter', function () {
    void it('allows delegated receipt decryption before expiry, blocks after expiry/revoke, never exposes cUSDC balance, and cannot spend', async function () {
      const f = await deploySuite();
      await f.fundAndApprove(f.alice, 10_000n * USD);
      await f.fundAndApprove(f.carol, 5_000n * USD);

      // Outgoing receipt (Alice -> Bob: 1,234 USD) and incoming receipt (Carol -> Alice: 567 USD)
      const outEnc = await f.encryptAmount(1_234n * USD, f.alice.account.address);
      await f.router.write.sendPrivate(
        [f.bob.account.address, outEnc.externalEuint64, outEnc.inputProof, keccak256(stringToHex('rent'))],
        { account: f.alice.account },
      );
      const inEnc = await f.encryptAmount(567n * USD, f.carol.account.address);
      await f.router.write.sendPrivate(
        [f.alice.account.address, inEnc.externalEuint64, inEnc.inputProof, keccak256(stringToHex('refund'))],
        { account: f.carol.account },
      );

      const rOut = await f.router.read.receiptOf([1n]);
      const rIn = await f.router.read.receiptOf([2n]);
      const aliceBalHandle = await f.token.read.confidentialBalanceOf([f.alice.account.address]);

      // 1. Before delegation: accountant cannot decrypt Alice's receipts
      assert.equal(
        await f.isHandleDelegated(f.alice.account.address, f.accountant.account.address, f.router.address, rOut.amount),
        false,
      );
      await assert.rejects(
        f.decryptAmount(rOut.amount, f.accountant, f.router.address, f.alice.account.address),
        /not authorized|not delegated/i,
      );

      // 2. Alice delegates user decryption scoped strictly to PocketRouter for 2 hours
      const now = await f.blockTimestamp();
      const expiry = now + 7_200n;
      await f.delegateDecryption(f.alice, f.accountant.account.address, f.router.address, expiry);

      assert.equal(
        await f.isHandleDelegated(f.alice.account.address, f.accountant.account.address, f.router.address, rOut.amount),
        true,
      );
      assert.equal(
        await f.isHandleDelegated(f.alice.account.address, f.accountant.account.address, f.router.address, rIn.amount),
        true,
      );

      // Accountant decrypts both receipts on Alice's behalf
      assert.equal(
        await f.decryptAmount(rOut.amount, f.accountant, f.router.address, f.alice.account.address),
        1_234n * USD,
      );
      assert.equal(
        await f.decryptAmount(rIn.amount, f.accountant, f.router.address, f.alice.account.address),
        567n * USD,
      );

      // 3. Scoping: accountant STILL cannot decrypt Alice's cUSDC balance handle (lives in token context)
      assert.equal(
        await f.isHandleDelegated(
          f.alice.account.address,
          f.accountant.account.address,
          f.token.address,
          aliceBalHandle,
        ),
        false,
      );
      await assert.rejects(
        f.decryptAmount(aliceBalHandle, f.accountant, f.token.address, f.alice.account.address),
        /not authorized|not delegated/i,
      );

      // 4. Cannot spend: accountant is NOT an ERC-7984 operator for Alice
      assert.equal(await f.token.read.isOperator([f.alice.account.address, f.accountant.account.address]), false);
      const stealEnc = await f.encryptAmount(100n * USD, f.accountant.account.address, f.token.address);
      await f.viem.assertions.revertWithCustomError(
        f.token.write.confidentialTransferFrom(
          [f.alice.account.address, f.accountant.account.address, stealEnc.externalEuint64, stealEnc.inputProof],
          { account: f.accountant.account },
        ),
        f.token,
        'ERC7984UnauthorizedSpender',
      );

      // 5. After expiry: accountant can no longer decrypt
      await f.advanceTime(7_205);
      assert.equal(
        await f.isHandleDelegated(f.alice.account.address, f.accountant.account.address, f.router.address, rOut.amount),
        false,
      );
      await assert.rejects(
        f.decryptAmount(rOut.amount, f.accountant, f.router.address, f.alice.account.address),
        /not authorized|not delegated/i,
      );

      // 6. Re-delegate for 7 days, verify access, then revoke immediately
      const newExpiry = (await f.blockTimestamp()) + 7n * 86_400n;
      await f.delegateDecryption(f.alice, f.accountant.account.address, f.router.address, newExpiry);
      assert.equal(
        await f.decryptAmount(rOut.amount, f.accountant, f.router.address, f.alice.account.address),
        1_234n * USD,
      );

      await f.revokeDelegation(f.alice, f.accountant.account.address, f.router.address);
      assert.equal(
        await f.isHandleDelegated(f.alice.account.address, f.accountant.account.address, f.router.address, rOut.amount),
        false,
      );
      await assert.rejects(
        f.decryptAmount(rOut.amount, f.accountant, f.router.address, f.alice.account.address),
        /not authorized|not delegated/i,
      );
    });
  });

  void describe('Event leak scanner', function () {
    void it('emits no cleartext amounts or claim secrets in any PocketRouter, BalanceProofDesk, or token event', async function () {
      const f = await deploySuite();
      const MINT_AMT = 9_876_543_210n;
      const SEND_AMT = 1_337_421_987n;
      const DECOY_AMT = 2_468_135_791n;
      const LINK_AMT = 3_141_592_653n;
      const OPEN_LINK_AMT = 1_122_334_455n;
      const OPEN_RECLAIM_AMT = 556_677_889n;
      const CLAIM_SECRET = keccak256(stringToHex('ultra-distinct-secret-value-9999'));
      const OPEN_EPHEMERAL_KEY = generatePrivateKey();
      const OPEN_EPHEMERAL_ACCT = privateKeyToAccount(OPEN_EPHEMERAL_KEY);
      const OPEN_RECLAIM_KEY = generatePrivateKey();
      const OPEN_RECLAIM_ACCT = privateKeyToAccount(OPEN_RECLAIM_KEY);

      await f.fundAndApprove(f.alice, MINT_AMT);

      // 1. Private send
      const eSend = await f.encryptAmount(SEND_AMT, f.alice.account.address);
      await f.router.write.sendPrivate(
        [f.bob.account.address, eSend.externalEuint64, eSend.inputProof, pad('0x1234')],
        { account: f.alice.account },
      );

      // 2. Decoy send
      const eDecoy = await f.encryptAmounts([0n, DECOY_AMT, 0n], f.alice.account.address);
      await f.router.write.sendWithDecoys(
        [
          [f.bob.account.address, f.carol.account.address, f.dave.account.address],
          [eDecoy.encryptedValues[0], eDecoy.encryptedValues[1], eDecoy.encryptedValues[2]],
          eDecoy.inputProof,
        ],
        { account: f.alice.account },
      );

      // 3. Claim link create + relayed claimFor
      const secretHash = await f.router.read.computeSecretHash([CLAIM_SECRET, f.bob.account.address]);
      const eLink = await f.encryptAmount(LINK_AMT, f.alice.account.address);
      await f.router.write.createClaimLink([secretHash, eLink.externalEuint64, eLink.inputProof, 3600n], {
        account: f.alice.account,
      });
      const deadline = (await f.blockTimestamp()) + 600n;
      const sig = await f.signClaimLink(f.bob, {
        linkId: 1n,
        recipient: f.bob.account.address,
        secret: CLAIM_SECRET,
        nonce: 0n,
        deadline,
      });
      await f.router.write.claimFor([1n, CLAIM_SECRET, f.bob.account.address, deadline, sig], {
        account: f.relayer.account,
      });

      // 3b. Open bearer claim link create + relayed claim
      const eOpen = await f.encryptAmount(OPEN_LINK_AMT, f.alice.account.address);
      const openExp = (await f.blockTimestamp()) + 3_600n;
      await f.router.write.createOpenClaimLink(
        [OPEN_EPHEMERAL_ACCT.address, eOpen.externalEuint64, eOpen.inputProof, openExp],
        { account: f.alice.account },
      );
      const openDeadline = (await f.blockTimestamp()) + 600n;
      const openSig = await f.signOpenClaimLink(OPEN_EPHEMERAL_ACCT, {
        openLinkId: 0n,
        recipient: f.carol.account.address,
        deadline: openDeadline,
      });
      await f.router.write.claimOpenLink([0n, f.carol.account.address, openDeadline, openSig], {
        account: f.relayer.account,
      });

      // 3c. Open bearer claim link create + expire + reclaim
      const eOpenReclaim = await f.encryptAmount(OPEN_RECLAIM_AMT, f.alice.account.address);
      const openReclaimExp = (await f.blockTimestamp()) + 60n;
      await f.router.write.createOpenClaimLink(
        [OPEN_RECLAIM_ACCT.address, eOpenReclaim.externalEuint64, eOpenReclaim.inputProof, openReclaimExp],
        { account: f.alice.account },
      );
      await f.advanceTime(61);
      await f.router.write.reclaimExpiredOpenLink([1n], { account: f.alice.account });

      // 4. Balance proof
      await f.grantBalanceToDesk(f.alice);
      await f.desk.write.proveBalance([f.verifier1.account.address, 3], { account: f.alice.account });

      // Collect and decode all logs from PocketRouter, BalanceProofDesk, and MockConfidentialToken
      const routerLogs = await f.publicClient.getLogs({ address: f.router.address, fromBlock: 0n });
      const deskLogs = await f.publicClient.getLogs({ address: f.desk.address, fromBlock: 0n });
      const tokenLogs = await f.publicClient.getLogs({ address: f.token.address, fromBlock: 0n });

      assert.ok(
        routerLogs.length >= 13,
        'expected PrivateSent, DecoyBatchSent, ClaimLink*, and OpenClaimLink* logs',
      );
      assert.equal(deskLogs.length, 1, 'expected 1 BalanceProven log');
      assert.ok(tokenLogs.length >= 6, 'expected ERC-7984 ConfidentialTransfer/OperatorSet logs');

      // Decode every router and desk event against ABI and verify no amount/secret field exists
      const decodedRouterEvents = routerLogs.map((log) =>
        decodeEventLog({ abi: f.router.abi, data: log.data, topics: log.topics }),
      );
      const decodedDeskEvents = deskLogs.map((log) =>
        decodeEventLog({ abi: f.desk.abi, data: log.data, topics: log.topics }),
      );
      for (const ev of [...decodedRouterEvents, ...decodedDeskEvents]) {
        const argKeys = Object.keys((ev.args ?? {}) as Record<string, unknown>);
        assert.ok(!argKeys.includes('amount'), `event ${ev.eventName} must not carry amount`);
        assert.ok(!argKeys.includes('secret'), `event ${ev.eventName} must not carry secret`);
        assert.ok(!argKeys.includes('secretHash'), `event ${ev.eventName} must not carry secretHash`);
        assert.ok(!argKeys.includes('answer'), `event ${ev.eventName} must not carry answer`);
      }

      // Raw hex scan across every log word (data + all topics)
      const sensitiveHexFragments = [
        MINT_AMT,
        SEND_AMT,
        DECOY_AMT,
        LINK_AMT,
        OPEN_LINK_AMT,
        OPEN_RECLAIM_AMT,
        MINT_AMT - SEND_AMT - DECOY_AMT - LINK_AMT - OPEN_LINK_AMT,
      ].map((v) => toHex(v).slice(2).toLowerCase());
      sensitiveHexFragments.push(CLAIM_SECRET.slice(2).toLowerCase());
      sensitiveHexFragments.push(OPEN_EPHEMERAL_KEY.slice(2).toLowerCase());
      sensitiveHexFragments.push(OPEN_RECLAIM_KEY.slice(2).toLowerCase());

      const allLogs = [...routerLogs, ...deskLogs, ...tokenLogs];
      for (const log of allLogs) {
        const words: Hex[] = [log.data, ...log.topics];
        for (const word of words) {
          const lower = word.toLowerCase();
          for (const frag of sensitiveHexFragments) {
            assert.ok(!lower.includes(frag), `found sensitive fragment ${frag} in log word ${word}`);
          }
        }
      }
    });
  });
});
