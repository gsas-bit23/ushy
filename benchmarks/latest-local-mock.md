# Ushy Benchmark & BscScan Exposure Report — LOCAL MOCK BASELINE (chain 31337) — not live BSC Testnet

> **Mode:** `local-mock` | **Chain ID:** `31337` | **Network:** `default`
> **Generated:** `2026-12-24T09:32:48.832Z` | **Git commit:** `d39143af23ee`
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

## 2. Headline Scenario Comparison (Gas, Calldata, Logs, HCU, Exposure)

| Scenario / Step | Gas Used | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU | Plaintext Amt Leaked? | Secret / Key Leaked? |
|---|---:|---:|---:|---:|---:|---:|:---:|:---:|
| `MockERC20.transfer (baseline)` | 51,589 | 68 | 1 | 128 | 0 | 0 | **YES** | NO |
| `PocketRouter.sendPrivate` | 1,286,753 | 516 | 20 | 3,456 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.sendWithDecoys (3 legs)` | 2,876,674 | 740 | 59 | 10,592 | 1,758,128 | 803,000 | NO | NO |
| `PocketRouter.createClaimLink` | 1,149,960 | 516 | 19 | 3,296 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.claimFor (relayed)` | 923,074 | 292 | 19 | 2,848 | 586,032 | 369,000 | NO | YES (input only) |
| `PocketRouter.reclaimExpired` | 674,195 | 36 | 15 | 2,240 | 586,032 | 369,000 | NO | NO |
| `PocketRouter.createOpenClaimLink` | 1,100,426 | 516 | 18 | 3,168 | 586,032 | 369,000 | NO | NO |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | 916,176 | 260 | 20 | 3,008 | 586,064 | 369,000 | NO | NO |
| `PocketRouter.reclaimExpiredOpenLink` | 672,178 | 36 | 15 | 2,240 | 586,032 | 369,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #1, rung 3)` | 688,937 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #1, rung 5)` | 526,850 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #2, rung 3)` | 581,683 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #2, rung 5)` | 526,996 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (true #3, rung 3)` | 569,529 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (false #3, rung 5)` | 544,896 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 654,737 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 595,046 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | 586,483 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | 566,592 | 68 | 8 | 1,280 | 179,000 | 160,000 | NO | NO |
| `ACL.delegateForUserDecryption (PocketRouter)` | 55,649 | 100 | 1 | 224 | 0 | 0 | NO | NO |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | 37,928 | 68 | 1 | 192 | 0 | 0 | NO | NO |

**Headline ratios:** `PocketRouter.sendPrivate` uses **24.94x** the gas of a standard public ERC-20 `transfer` (1,286,753 vs 51,589); 3-leg `sendWithDecoys` uses **55.76x** (2,876,674). Plaintext amount leaked on confidential transactions: **0** (vs **1** on public ERC-20 baseline).

## 3. Measured Wall-Clock Latency Breakdown

> **Note:** mock-only, not representative of live relayer

| Scenario / Step | Encrypt (ms) | Submit (ms) | Confirm (ms) | Decrypt (ms) | Total Wall (ms) |
|---|---:|---:|---:|---:|---:|
| `MockERC20.transfer (baseline)` | — | 0.98 | 0.20 | — | 1.31 |
| `PocketRouter.sendPrivate` | 12.51 | 66.87 | 0.30 | 230.09 | 312.29 |
| `PocketRouter.sendWithDecoys (3 legs)` | 15.62 | 184.94 | 0.55 | 18.18 | 220.69 |
| `PocketRouter.createClaimLink` | 12.13 | 61.73 | 0.32 | — | 74.78 |
| `PocketRouter.claimFor (relayed)` | — | 38.30 | 0.23 | 16.96 | 56.00 |
| `PocketRouter.reclaimExpired` | — | 33.34 | 0.22 | — | 34.05 |
| `PocketRouter.createOpenClaimLink` | 11.84 | 76.02 | 0.29 | — | 88.79 |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | — | 56.52 | 0.32 | 19.34 | 76.79 |
| `PocketRouter.reclaimExpiredOpenLink` | — | 33.66 | 0.24 | — | 34.37 |
| `BalanceProofDesk.proveBalance (true #1, rung 3)` | — | 21.30 | 0.17 | 17.18 | 39.05 |
| `BalanceProofDesk.proveBalance (false #1, rung 5)` | — | 20.93 | 0.17 | 15.84 | 37.27 |
| `BalanceProofDesk.proveBalance (true #2, rung 3)` | — | 20.67 | 0.19 | 15.80 | 37.00 |
| `BalanceProofDesk.proveBalance (false #2, rung 5)` | — | 20.94 | 0.22 | 15.41 | 36.91 |
| `BalanceProofDesk.proveBalance (true #3, rung 3)` | — | 30.56 | 0.23 | 17.03 | 48.20 |
| `BalanceProofDesk.proveBalance (false #3, rung 5)` | — | 25.97 | 0.20 | 16.87 | 43.37 |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | — | 25.97 | 0.23 | 17.26 | 43.84 |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | — | 22.41 | 0.18 | 15.85 | 38.78 |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | — | 26.25 | 0.25 | 16.25 | 43.09 |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | — | 24.33 | 0.20 | 15.35 | 40.18 |
| `ACL.delegateForUserDecryption (PocketRouter)` | — | 1.46 | 0.12 | 16.56 | 18.23 |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | — | 1.53 | 0.12 | — | 1.73 |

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
- **Open bearer claim link (`createOpenClaimLink` -> `claimOpenLink`):** `claimSigner` (single-use ephemeral address) is **TRUE** at creation; `recipient` is **FALSE** at creation and **TRUE** only at claim time; the ephemeral private key is **FALSE** in both `tx.input` and `logs` across creation, relayed zero-tBNB claim, and reclaim.
- **Accountant delegation scoping verified:** decrypted PocketRouter receipt before revoke = `true`, blocked on cUSDC balance handle = `true`, blocked after revoke = `true`.

## 5. Side-Channel Check: `BalanceProofDesk.proveBalance` (True vs False)

| Series | Step | Rung | Expected | Decrypted | Gas Used | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU |
|---|---|---:|:---:|:---:|---:|---:|---:|---:|---:|---:|
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #1, rung 3)` | 3 | `true` | `true` | 688,937 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #1, rung 5)` | 5 | `false` | `false` | 526,850 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #2, rung 3)` | 3 | `true` | `true` | 581,683 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #2, rung 5)` | 5 | `false` | `false` | 526,996 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (true #3, rung 3)` | 3 | `true` | `true` | 569,529 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `alternating_subject_repeats` | `BalanceProofDesk.proveBalance (false #3, rung 5)` | 5 | `false` | `false` | 544,896 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 3 | `true` | `true` | 654,737 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 3 | `false` | `false` | 595,046 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled true, rung 3, warm)` | 3 | `true` | `true` | 586,483 | 68 | 8 | 1280 | 179,000 | 160,000 |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled false, rung 3, warm)` | 3 | `false` | `false` | 566,592 | 68 | 8 | 1280 | 179,000 | 160,000 |

**Controlled Same-Rung (`rung = 3`, identical storage state) True vs False Delta:**
- Cold state: `true` = 654,737 gas, `false` = 595,046 gas, exact delta (`true - false`) = **59691 gas**.
- Warm state: `true` = 586,483 gas, `false` = 566,592 gas, exact delta (`true - false`) = **19891 gas**.
- Shape checks: identical `logCount` = `true`, identical `rawLogBytes` = `true`, identical `calldataBytes` = `true`, identical event topics shape = `true`, distinct blinded handles = `true`.

**Alternating Single-Subject Repeats (True/False across 3-slot ring buffer):**
- Cold Proof #1 (`true`) minus Proof #2 (`false`): **162,087 gas** (688,937 vs 526,850).
- Warm ring write vs warm ring write (a5 true head 1->2 vs a4 false head 0->1): `BalanceProofDesk.proveBalance (true #3, rung 3)` (569,529) vs `BalanceProofDesk.proveBalance (false #2, rung 5)` (526,996) -> delta = **42533 gas**.
- Cold _ring[2] head 2->0 vs warm _ring[2] head 2->0 (a3 true vs a6 false): `BalanceProofDesk.proveBalance (true #2, rung 3)` (581,683) vs `BalanceProofDesk.proveBalance (false #3, rung 5)` (544,896) -> delta = **36787 gas**.
- Warm head 1->2 vs warm head 2->0 wrap refund (a5 true vs a6 false): `BalanceProofDesk.proveBalance (true #3, rung 3)` (569,529) vs `BalanceProofDesk.proveBalance (false #3, rung 5)` (544,896) -> delta = **24633 gas**.

**Root-cause analysis:** Controlled same-rung (rung 3) true vs false runs showed a NONZERO gas delta on the local cleartext mock: cold delta = 59691 gas (654737 vs 595046), warm delta = 19891 gas (586483 vs 566592), while logCount (8), rawLogBytes (1280), calldataBytes (68), event topics shape, and HCU (179,000 / 160,000) were 100% identical. Exact root cause (verified in node_modules/@fhevm/host-contracts-cleartext/src/cleartext/CleartextDB.sol, CleartextDB.set): the local cleartext mock stores each ebool plaintext into an on-chain mapping ($.plaintexts[handle] = value). Writing 1 triggers an EVM SSTORE 0->1 (+19,900 gas), whereas writing 0 is a 0->0 no-op. In proveBalance's 4 ebool operations (raw = FHE.ge, mask = FHE.randEbool, mid = raw ^ mask, answer = mid ^ mask): when raw == true (1), exactly 3 of the 4 handles equal 1 regardless of mask (0 variance across runs). When raw == false (0), either 0 handles equal 1 (mask == 0 -> delta ~59,691 gas = 3 * 19,900) or 2 handles equal 1 (mask == 1 -> delta ~19,891 gas = 1 * 19,900; swing between mask=0 and mask=1 is exactly 39,800 gas = 2 * 19,900). Production FHEVMExecutor on BSC Testnet (chain 97) does NOT include CleartextDB and never computes or stores plaintext booleans on-chain — it only derives symbolic handles, accounts HCU, and emits coprocessor events. However, live 0-gas uniformity on chain 97 is NOT yet empirically proven until npm run bench:testnet is executed. Additionally, in the alternating single-subject series (Alice), Proof #1 vs Proof #2 differed by 162087 gas due to EVM first-use cold-storage SSTORE 0->nonzero writes on proofCount, _lastProof[alice][verifier1], _bySubject[alice].length, _byVerifier[verifier1].length, and _head[alice] (0->1), plus _ring[alice][0..2] initialization on proofs #1-#3, _head 2->0 storage-clear refund on every 3rd proof, and tiny ladder(rung) dispatch differences between public rungs 3 and 5.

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
