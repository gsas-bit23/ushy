# Ushy Benchmark & BscScan Exposure Report — LOCAL MOCK BASELINE (chain 31337) — not live BSC Testnet

> **Mode:** `local-mock` | **Chain ID:** `31337` | **Network:** `default`
> **Generated:** `2026-12-24T09:53:04.374Z` | **Git commit:** `a9a9d38be180`
> **Compiler:** Solidity `0.8.27` (optimizer `true`, runs `200`, EVM `cancun`)
> **Timing disclaimer:** mock-only, not representative of live relayer

## 1. Contract Deployment Gas (Measured)

| Contract | Gas Used | Needed on BSC Testnet Deploy? |
|---|---:|:---:|
| `MockERC20` | 520,898 | No (mock/baseline only) |
| `MockConfidentialToken` | 1,868,311 | No (mock/baseline only) |
| `PocketRouter` | 2,926,708 | Yes |
| `BalanceProofDesk` | 1,436,343 | Yes |
| **Total Ushy Testnet Deploy (`PocketRouter` + `BalanceProofDesk`)** | **4,363,051** | **Yes** |

## 2. Headline Scenario Comparison (Gas, Cost, Calldata, Logs, HCU, Exposure)

| Scenario / Step | Gas Used | Gas Price (gwei) | Cost (tBNB) | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU | Plaintext Amt Leaked? | Secret / Key Leaked? |
|---|---:|---:|---:|---:|---:|---:|---:|---:|:---:|:---:|
| `MockERC20.transfer (baseline)` | 51,589 | 1.011729351 | 0.000052194105488739 | 68 | 1 | 128 | 0 | 0 | **YES** | NO |
| `PocketRouter.sendPrivate` | 1,286,777 | 1.010265704 | 0.001299986671796008 | 516 | 20 | 3,456 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.sendWithDecoys (3 legs)` | 2,876,662 | 1.009037532 | 0.002902659924878184 | 740 | 59 | 10,592 | 1,758,128 | 803,000 | NO | NO |
| `PocketRouter.createClaimLink` | 1,149,936 | 1.008016166 | 0.001159154077865376 | 516 | 19 | 3,296 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.claimFor (relayed)` | 923,074 | 1.007052554 | 0.000929584029230996 | 292 | 19 | 2,848 | 586,032 | 369,000 | NO | YES (input only) |
| `PocketRouter.reclaimExpired` | 674,195 | 1.004770452 | 0.00067741121488614 | 36 | 15 | 2,240 | 586,032 | 369,000 | NO | NO |
| `PocketRouter.createOpenClaimLink` | 1,100,390 | 1.004187547 | 0.00110499793484333 | 516 | 18 | 3,168 | 586,032 | 369,000 | NO | NO |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | 916,188 | 1.003683304 | 0.000919562598925152 | 260 | 20 | 3,008 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.reclaimExpiredOpenLink` | 672,178 | 1.002491077 | 0.000673852447155706 | 36 | 15 | 2,240 | 586,032 | 369,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #1, rung 3)` | 688,937 | 1.001913869 | 0.000690255535167253 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #1, rung 5)` | 526,850 | 1.001470114 | 0.0005276245295609 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #2, rung 3)` | 581,683 | 1.00112838 | 0.00058233935946354 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #2, rung 5)` | 566,796 | 1.00086631 | 0.00056728702104276 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #3, rung 3)` | 569,529 | 1.00066506 | 0.00056990777095674 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #3, rung 5)` | 544,896 | 1.000510568 | 0.000545174206460928 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 654,737 | 1.000300231 | 0.000654933572344247 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 634,846 | 1.000263522 | 0.000635013295887612 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | 586,483 | 1.00020237 | 0.00058660168656471 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | 526,792 | 1.000177569 | 0.000526885541928648 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `ACL.delegateForUserDecryption (PocketRouter)` | 55,649 | 1.000155763 | 0.000055657668055187 | 100 | 1 | 224 | 0 | 0 | NO | NO |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | 37,928 | 1.000136329 | 0.000037933170686312 | 68 | 1 | 192 | 0 | 0 | NO | NO |

**Headline ratios:** `PocketRouter.sendPrivate` uses **24.94x** the gas of a standard public ERC-20 `transfer` (1,286,777 vs 51,589); 3-leg `sendWithDecoys` uses **55.76x** (2,876,662). Total audited tx gas: **15,626,115** (**0.015699016363188468 tBNB**). Plaintext amount leaked on confidential transactions: **0** (vs **1** on public ERC-20 baseline).

## 3. Measured Wall-Clock Latency Breakdown

> **Note:** mock-only, not representative of live relayer

| Scenario / Step | Encrypt (ms) | Submit (ms) | Confirm (ms) | Submit->Mined (ms) | Decrypt (ms) | Total Wall (ms) |
|---|---:|---:|---:|---:|---:|---:|
| `MockERC20.transfer (baseline)` | — | 0.98 | 0.20 | 1.18 | — | 1.32 |
| `PocketRouter.sendPrivate` | 12.77 | 69.99 | 0.32 | 70.31 | 248.11 | 333.78 |
| `PocketRouter.sendWithDecoys (3 legs)` | 14.68 | 204.22 | 0.71 | 204.93 | 19.23 | 240.31 |
| `PocketRouter.createClaimLink` | 12.45 | 82.42 | 0.31 | 82.73 | — | 95.83 |
| `PocketRouter.claimFor (relayed)` | — | 51.79 | 0.26 | 52.05 | 18.23 | 70.82 |
| `PocketRouter.reclaimExpired` | — | 35.30 | 0.25 | 35.55 | — | 36.11 |
| `PocketRouter.createOpenClaimLink` | 12.43 | 75.13 | 0.28 | 75.41 | — | 88.44 |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | — | 52.64 | 0.27 | 52.91 | 35.93 | 89.43 |
| `PocketRouter.reclaimExpiredOpenLink` | — | 33.33 | 0.23 | 33.56 | — | 34.03 |
| `BalanceProofDesk.proveBalance (true #1, rung 3)` | — | 20.58 | 0.17 | 20.75 | 16.50 | 37.66 |
| `BalanceProofDesk.proveBalance (false #1, rung 5)` | — | 23.00 | 0.20 | 23.20 | 15.91 | 39.48 |
| `BalanceProofDesk.proveBalance (true #2, rung 3)` | — | 22.24 | 0.20 | 22.44 | 15.47 | 38.24 |
| `BalanceProofDesk.proveBalance (false #2, rung 5)` | — | 21.27 | 0.16 | 21.43 | 15.89 | 37.67 |
| `BalanceProofDesk.proveBalance (true #3, rung 3)` | — | 24.45 | 0.17 | 24.62 | 17.13 | 42.06 |
| `BalanceProofDesk.proveBalance (false #3, rung 5)` | — | 23.70 | 0.29 | 23.99 | 15.41 | 39.74 |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | — | 22.01 | 0.16 | 22.17 | 15.35 | 37.85 |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | — | 20.76 | 0.24 | 21.00 | 15.93 | 37.29 |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | — | 21.67 | 0.16 | 21.83 | 14.65 | 36.78 |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | — | 21.61 | 0.18 | 21.79 | 14.75 | 36.89 |
| `ACL.delegateForUserDecryption (PocketRouter)` | — | 1.48 | 0.16 | 1.64 | 15.84 | 17.57 |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | — | 1.33 | 0.13 | 1.46 | — | 1.55 |

## 4. Adversarial BscScan Leak-Scan Details

Every boolean below is derived strictly from the actual mined transaction `input`, `from`/`to`, and receipt `logs` (raw words + decoded ABI arguments). Encrypted input handles and ZK input proofs in calldata are expected ciphertext artifacts and are included in `Calldata (B)`, not counted as plaintext leaks.

| Step | Amt Input | Amt Logs | Secret Input | Secret Logs | Sender Vis | Recipient Vis | Rung Vis | Accountant Vis | ClaimSigner Vis |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `MockERC20.transfer (baseline)` | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.sendPrivate` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.sendWithDecoys (3 legs)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.createClaimLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | — |
| `PocketRouter.claimFor (relayed)` | FALSE | FALSE | TRUE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.reclaimExpired` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | — |
| `PocketRouter.createOpenClaimLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | TRUE |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | FALSE |
| `PocketRouter.reclaimExpiredOpenLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | FALSE |
| `BalanceProofDesk.proveBalance (true #1, rung 3)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (false #1, rung 5)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (true #2, rung 3)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (false #2, rung 5)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (true #3, rung 3)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (false #3, rung 5)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `ACL.delegateForUserDecryption (PocketRouter)` | FALSE | FALSE | FALSE | FALSE | TRUE | — | — | TRUE | — |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | FALSE | FALSE | FALSE | FALSE | TRUE | — | — | TRUE | — |

**Key exposure findings:**
- **Public ERC-20 baseline (`MockERC20.transfer`):** Plaintext amount (`123.456789` / `123456789`) is **TRUE** in both `tx.input` and `Transfer` event logs.
- **All confidential Ushy transactions:** Plaintext amount is **FALSE** in `tx.input`, raw logs, topics, and decoded args.
- **Recipient-bound claim link (`createClaimLink` -> `claimFor`):** `recipient` is **FALSE** at creation time and **TRUE** only once claimed. By design of recipient-bound links, `secret` appears in `claimFor` `tx.input` (**TRUE** in input, **FALSE** in logs), where recipient-binding (`keccak256(abi.encode(secret, recipient))`) + EIP-712 signature prevents mempool redirection.
- **Open bearer claim link (`createOpenClaimLink` -> `claimOpenLink`):** `claimSigner` (single-use ephemeral address) is **TRUE** at creation; `recipient` (`0xeCc6340942b687446ACb1f83c4175cE49F187269`) is **FALSE** at creation and **TRUE** only at claim time; the ephemeral private key is **FALSE** in both `tx.input` and `logs` across creation, relayed zero-tBNB claim (native balance before=`0` wei, after=`0` wei, recipient decrypted receipt=`567891234` & cUSDC balance=`567891234`), and reclaim.
- **Accountant delegation scoping verified:** decrypted PocketRouter receipt before revoke = `true`, blocked on cUSDC balance handle = `true`, blocked after revoke = `true`.

## 5. Side-Channel Check: `BalanceProofDesk.proveBalance` (True vs False)

| Series | Step | Rung | Expected | Decrypted | Gas Used | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU |
|---|---|---:|:---:|:---:|---:|---:|---:|---:|---:|---:|
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #1, rung 3)` | 3 | `true` | `true` | 688,937 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #1, rung 5)` | 5 | `false` | `false` | 526,850 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #2, rung 3)` | 3 | `true` | `true` | 581,683 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #2, rung 5)` | 5 | `false` | `false` | 566,796 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #3, rung 3)` | 3 | `true` | `true` | 569,529 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #3, rung 5)` | 5 | `false` | `false` | 544,896 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 3 | `true` | `true` | 654,737 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 3 | `false` | `false` | 634,846 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | 3 | `true` | `true` | 586,483 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | 3 | `false` | `false` | 526,792 | 68 | 8 | 1280 | 179,000 | 160,000 |

**Controlled Same-Rung (`rung = 3`, identical cold storage state) True vs False Delta:**
- Subjects: `subjectTrue` (`0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc`, verified balance `2234.567891` cUSDC) vs `subjectFalse` (`0x70997970c51812dc3a010c7d01b50e0d17dc79c8`, verified balance `469.135701` cUSDC).
- Cold state: `true` = 654,737 gas (exec 633,165), `false` = 634,846 gas (exec 613,274), exact delta (`true - false`) = **19891 gas** (execution delta = **19891 gas**).
- Warm state: `true` = 586,483 gas, `false` = 526,792 gas, exact delta (`true - false`) = **59691 gas**.
- Shape checks: identical `logCount` = `true`, identical `rawLogBytes` = `true`, identical `calldataBytes` = `true`, identical event topics shape = `true`, distinct blinded handles = `true`.

**Alternating Single-Subject Repeats (True/False across 3-slot ring buffer):**
- Cold Proof #1 (`true`) minus Proof #2 (`false`): **162,087 gas** (688,937 vs 526,850).
- Warm ring write vs warm ring write (a5 true head 1->2 vs a4 false head 0->1): `BalanceProofDesk.proveBalance (true #3, rung 3)` (569,529) vs `BalanceProofDesk.proveBalance (false #2, rung 5)` (566,796) -> delta = **2733 gas**.
- Cold _ring[2] head 2->0 vs warm _ring[2] head 2->0 (a3 true vs a6 false): `BalanceProofDesk.proveBalance (true #2, rung 3)` (581,683) vs `BalanceProofDesk.proveBalance (false #3, rung 5)` (544,896) -> delta = **36787 gas**.
- Warm head 1->2 vs warm head 2->0 wrap refund (a5 true vs a6 false): `BalanceProofDesk.proveBalance (true #3, rung 3)` (569,529) vs `BalanceProofDesk.proveBalance (false #3, rung 5)` (544,896) -> delta = **24633 gas**.

**Root-cause analysis:** Controlled same-rung (rung 3) true vs false runs showed a NONZERO gas delta on the local cleartext mock: cold delta = 19891 gas (654737 vs 634846), warm delta = 59691 gas (586483 vs 526792), while logCount (8), rawLogBytes (1280), calldataBytes (68), event topics shape, and HCU (179,000 / 160,000) were 100% identical. Exact root cause (verified in node_modules/@fhevm/host-contracts-cleartext/src/cleartext/CleartextDB.sol, CleartextDB.set): the local cleartext mock stores each ebool plaintext into an on-chain mapping ($.plaintexts[handle] = value). Writing 1 triggers an EVM SSTORE 0->1 (+19,900 gas), whereas writing 0 is a 0->0 no-op. In proveBalance's 4 ebool operations (raw = FHE.ge, mask = FHE.randEbool, mid = raw ^ mask, answer = mid ^ mask): when raw == true (1), exactly 3 of the 4 handles equal 1 regardless of mask (0 variance across runs). When raw == false (0), either 0 handles equal 1 (mask == 0 -> delta ~59,691 gas = 3 * 19,900) or 2 handles equal 1 (mask == 1 -> delta ~19,891 gas = 1 * 19,900; swing between mask=0 and mask=1 is exactly 39,800 gas = 2 * 19,900). Production FHEVMExecutor on BSC Testnet (chain 97) does NOT include CleartextDB and never computes or stores plaintext booleans on-chain — it only derives symbolic handles, accounts HCU, and emits coprocessor events. However, live 0-gas uniformity on chain 97 is NOT yet empirically proven until npm run bench:testnet is executed. Additionally, in the alternating single-subject series (Alice), Proof #1 vs Proof #2 differed by 162087 gas due to EVM first-use cold-storage SSTORE 0->nonzero writes on proofCount, _lastProof[alice][verifier1], _bySubject[alice].length, _byVerifier[verifier1].length, and _head[alice] (0->1), plus _ring[alice][0..2] initialization on proofs #1-#3, _head 2->0 storage-clear refund on every 3rd proof, and tiny ladder(rung) dispatch differences between public rungs 3 and 5.

**BscScan observability:** On the local cleartext mock (chain 31337), gasUsed differs by ~19,891 or ~59,691 gas between true and false ONLY because the mock CleartextDB stores plaintext 0 vs 1 on-chain; logCount, rawLogBytes, calldataBytes, event topics shape, and HCU are 100% identical. Because real BSC Testnet FHEVMExecutor does not execute CleartextDB, the result bit is NOT expected to leak via gas on BscScan — but this MUST be verified empirically on chain 97 via npm run bench:testnet. Separately, BalanceProofDesk public state transitions (cold first proof vs warm repeat, 3-slot ring wraparound, public rung index) ARE observable in gasUsed on BscScan, reflecting already-public metadata.

## 6. Side-Channel Check: `PocketRouter.sendWithDecoys` Indistinguishability

- `PrivateSent` logs: **3** (signatures identical: `true`, topic counts identical: `true`, data lengths identical: `true`)
- Stored receipt handles: identical byte length (`32` B): `true`, all distinct: `true`
- Token `ConfidentialTransfer` logs: **3** (signatures identical: `true`, topic counts identical: `true`, data lengths identical: `true`, handles distinct: `true`)
- `DecoyBatchSent` logs: **1**

| Leg | Receipt ID | `PrivateSent` Topics / Data (B) | Stored Handle (B) | `ConfidentialTransfer` Topics / Data (B) |
|---:|---:|:---:|---:|:---:|
| 0 | 2 | 4 / 32 | 32 | 4 / 0 |
| 1 | 3 | 4 / 32 | 32 | 4 / 0 |
| 2 | 4 | 4 / 32 | 32 | 4 / 0 |

**Honest limitation:** All 3 legs emit identical-shape PrivateSent and ERC-7984 ConfidentialTransfer logs with 32-byte encrypted handles; however, DecoyBatchSent publicly signals a 3-leg batch, all 3 recipient addresses are public, and each decoy recipient can decrypt their own 0-value receipt.

## 7. What This Benchmark Does NOT Measure

- Live Zama testnet relayer / KMS network round-trip latency and queue delays (local wallMs is mock-only).
- Per-block FHE HCU contention when multiple unrelated confidential transactions share a BSC block.
- Public mempool propagation timing, front-running race timing, or validator MEV ordering.
- Live BSC Testnet / Mainnet gas price volatility and priority fee variance.
- Network-layer metadata leaks (RPC provider IP logging, TLS fingerprinting, browser telemetry).
- Off-chain wallet / UI / URL-sharing leaks if a user pastes a claim link into an insecure chat or server log.
- Wrap/unwrap (shield/unshield) timing correlation when a user converts between public USDC and private cUSDC.
