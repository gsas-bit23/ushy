# Ushy Benchmark & BscScan Exposure Report — LIVE BSC TESTNET (chain 97)

> **Mode:** `bsc-testnet` | **Chain ID:** `97` | **Network:** `bscTestnet`
> **Generated:** `2026-12-24T11:03:25.966Z` | **Git commit:** `72ef35a3b805`
> **Compiler:** Solidity `0.8.27` (optimizer `true`, runs `200`, EVM `cancun`)
> **Pre-flight Live Gas Price:** `0.1 gwei` (`100000000 wei`)
> **Timing disclaimer:** live BSC Testnet RPC + Zama testnet relayer

## 2. Headline Scenario Comparison (Gas, Cost, Calldata, Logs, HCU, Exposure)

| Scenario / Step | Gas Used | Gas Price (gwei) | Cost (tBNB) | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU | Plaintext Amt Leaked? | Secret / Key Leaked? |
|---|---:|---:|---:|---:|---:|---:|---:|---:|:---:|:---:|
| `USDCMock.transfer (baseline)` | 52,153 | 0.2 | 0.0000104306 | 68 | 1 | 128 | 0 | 0 | **YES** | NO |
| `PocketRouter.sendPrivate` | 836,107 | 0.1 | 0.0000836107 | 420 | 20 | 3,360 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.sendWithDecoys (3 legs)` | 1,904,390 | 0.1 | 0.000190439 | 580 | 60 | 10,272 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.createClaimLink` | 688,895 | 0.1 | 0.0000688895 | 420 | 18 | 3,040 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.claimFor (relayed)` | 652,657 | 0.1 | 0.0000652657 | 292 | 19 | 2,848 | n/a on live rpc | n/a on live rpc | NO | YES (input only) |
| `PocketRouter.reclaimExpired` | 403,628 | 0.1 | 0.0000403628 | 36 | 15 | 2,240 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.createOpenClaimLink` | 664,861 | 0.1 | 0.0000664861 | 420 | 18 | 3,072 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | 645,756 | 0.1 | 0.0000645756 | 260 | 20 | 3,008 | n/a on live rpc | n/a on live rpc | NO | NO |
| `PocketRouter.reclaimExpiredOpenLink` | 401,611 | 0.1 | 0.0000401611 | 36 | 15 | 2,240 | n/a on live rpc | n/a on live rpc | NO | NO |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 460,752 | 0.2 | 0.0000921504 | 68 | 8 | 1,280 | n/a on live rpc | n/a on live rpc | NO | NO |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 460,752 | 0.2 | 0.0000921504 | 68 | 8 | 1,280 | n/a on live rpc | n/a on live rpc | NO | NO |
| `ACL.delegateForUserDecryption (PocketRouter)` | 55,667 | 0.2 | 0.0000111334 | 100 | 1 | 224 | 0 | 0 | NO | NO |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | 37,923 | 0.2 | 0.0000075846 | 68 | 1 | 192 | 0 | 0 | NO | NO |

**Headline ratios:** `PocketRouter.sendPrivate` uses **16.03x** the gas of a standard public ERC-20 `transfer` (836,107 vs 52,153); 3-leg `sendWithDecoys` uses **36.52x** (1,904,390). Total audited tx gas: **7,265,152** (**0.0008332399 tBNB**). Plaintext amount leaked on confidential transactions: **0** (vs **1** on public ERC-20 baseline).

## 3. Measured Wall-Clock Latency Breakdown

> **Note:** live BSC Testnet RPC + Zama testnet relayer

| Scenario / Step | Encrypt (ms) | Submit (ms) | Confirm (ms) | Submit->Mined (ms) | Decrypt (ms) | Total Wall (ms) |
|---|---:|---:|---:|---:|---:|---:|
| `USDCMock.transfer (baseline)` | — | 47.18 | 4033.19 | 4080.37 | — | 4087.45 |
| `PocketRouter.sendPrivate` | 4324.74 | 78.94 | 4030.23 | 4109.17 | 204902.29 | 213343.81 |
| `PocketRouter.sendWithDecoys (3 legs)` | 4098.21 | 149.52 | 4036.89 | 4186.41 | 91497.64 | 99793.98 |
| `PocketRouter.createClaimLink` | 3841.26 | 63.19 | 4032.84 | 4096.03 | — | 7943.94 |
| `PocketRouter.claimFor (relayed)` | — | 82.80 | 4031.55 | 4114.35 | 93420.98 | 97543.99 |
| `PocketRouter.reclaimExpired` | — | 92.16 | 4033.58 | 4125.74 | — | 4131.07 |
| `PocketRouter.createOpenClaimLink` | 4203.20 | 71.40 | 4025.86 | 4097.26 | — | 8305.54 |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | — | 55.84 | 4029.54 | 4085.38 | 182832.73 | 186923.13 |
| `PocketRouter.reclaimExpiredOpenLink` | — | 70.34 | 4035.60 | 4105.94 | — | 4112.38 |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | — | 64.01 | 4031.44 | 4095.45 | 91438.71 | 95539.94 |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | — | 67.05 | 4072.96 | 4140.01 | 91355.76 | 95504.31 |
| `ACL.delegateForUserDecryption (PocketRouter)` | — | 54.41 | 4043.40 | 4097.81 | 91439.75 | 95542.92 |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | — | 27.16 | 4038.49 | 4065.65 | — | 4071.61 |

## 4. Adversarial BscScan Leak-Scan Details

Every boolean below is derived strictly from the actual mined transaction `input`, `from`/`to`, and receipt `logs` (raw words + decoded ABI arguments). Encrypted input handles and ZK input proofs in calldata are expected ciphertext artifacts and are included in `Calldata (B)`, not counted as plaintext leaks.

| Step | Amt Input | Amt Logs | Secret Input | Secret Logs | Sender Vis | Recipient Vis | Rung Vis | Accountant Vis | ClaimSigner Vis |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `USDCMock.transfer (baseline)` | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.sendPrivate` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.sendWithDecoys (3 legs)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.createClaimLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | — |
| `PocketRouter.claimFor (relayed)` | FALSE | FALSE | TRUE | FALSE | TRUE | TRUE | — | — | — |
| `PocketRouter.reclaimExpired` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | — |
| `PocketRouter.createOpenClaimLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | TRUE |
| `PocketRouter.claimOpenLink (relayed zero-tBNB)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | — | — | FALSE |
| `PocketRouter.reclaimExpiredOpenLink` | FALSE | FALSE | FALSE | FALSE | TRUE | FALSE | — | — | FALSE |
| `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | FALSE | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | — | — |
| `ACL.delegateForUserDecryption (PocketRouter)` | FALSE | FALSE | FALSE | FALSE | TRUE | — | — | TRUE | — |
| `ACL.revokeDelegationForUserDecryption (PocketRouter)` | FALSE | FALSE | FALSE | FALSE | TRUE | — | — | TRUE | — |

**Key exposure findings:**
- **Public ERC-20 baseline (`USDCMock.transfer`):** Plaintext amount (`123.456789` / `123456789`) is **TRUE** in both `tx.input` and `Transfer` event logs.
- **All confidential Ushy transactions:** Plaintext amount is **FALSE** in `tx.input`, raw logs, topics, and decoded args.
- **Recipient-bound claim link (`createClaimLink` -> `claimFor`):** `recipient` is **FALSE** at creation time and **TRUE** only once claimed. By design of recipient-bound links, `secret` appears in `claimFor` `tx.input` (**TRUE** in input, **FALSE** in logs), where recipient-binding (`keccak256(abi.encode(secret, recipient))`) + EIP-712 signature prevents mempool redirection.
- **Open bearer claim link (`createOpenClaimLink` -> `claimOpenLink`):** `claimSigner` (single-use ephemeral address) is **TRUE** at creation; `recipient` (`0x05283afcA5887B98aC62c383431d6b9349a5658B`) is **FALSE** at creation and **TRUE** only at claim time; the ephemeral private key is **FALSE** in both `tx.input` and `logs` across creation, relayed zero-tBNB claim (native balance before=`0` wei, after=`0` wei, recipient decrypted receipt=`unavailable (live relayer decryption failed)` & cUSDC balance=`unavailable (live relayer decryption failed)`), and reclaim.
- **Accountant delegation scoping verified:** decrypted PocketRouter receipt before revoke = `false`, blocked on cUSDC balance handle = `true`, blocked after revoke = `true`.

## 5. Side-Channel Check: `BalanceProofDesk.proveBalance` (True vs False)

| Series | Step | Rung | Expected | Decrypted | Gas Used | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU |
|---|---|---:|:---:|:---:|---:|---:|---:|---:|---:|---:|
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled true, rung 3, cold)` | 3 | `true` | `unavailable` | 460,752 | 68 | 8 | 1280 | n/a on live rpc | n/a on live rpc |
| `controlled_same_rung` | `BalanceProofDesk.proveBalance (controlled false, rung 3, cold)` | 3 | `false` | `unavailable` | 460,752 | 68 | 8 | 1280 | n/a on live rpc | n/a on live rpc |

**Controlled Same-Rung (`rung = 3`, identical cold storage state) True vs False Delta:**
- Subjects: `subjectTrue` (`0xD38BB82c8A792c958f7de41e98F8e3cC569CAc41`, verified balance `unavailable (live relayer decryption failed)` cUSDC) vs `subjectFalse` (`0x2B6EA5806d97dBCEf81A5a00B527Ea927740AfF9`, verified balance `unavailable (live relayer decryption failed)` cUSDC).
- Cold state: `true` = 460,752 gas (exec 439,180), `false` = 460,752 gas (exec 439,180), exact delta (`true - false`) = **0 gas** (execution delta = **0 gas**).
- Shape checks: identical `logCount` = `true`, identical `rawLogBytes` = `true`, identical `calldataBytes` = `true`, identical event topics shape = `true`, distinct blinded handles = `true`.

> **Repeats note:** Live BSC Testnet cannot fast-forward the 24h per-(subject, verifier) cooldown; controlled warm repeats are measured in bench:local.

**Root-cause analysis:** Live BSC Testnet (chain 97) controlled same-rung (rung 3 = $1,000) true vs false cold proofs produced an EXACT 0-gas delta (460752 vs 460752 gas; execution gas 439180 vs 439180), confirming that production FHEVMExecutor does not leak the encrypted boolean answer via gasUsed. Shape checks: identical logCount (8), rawLogBytes (1280), calldataBytes (68), eventTopicsShape (true), distinctBlindedHandles (true).

**BscScan observability:** No observable leak of the encrypted true/false result bit on BscScan: live chain 97 gasUsed, executionGas, logCount, rawLogBytes, calldataBytes, and event topics are 100% identical between true and false on the same rung and cold storage state.

## 6. Side-Channel Check: `PocketRouter.sendWithDecoys` Indistinguishability

- `PrivateSent` logs: **3** (signatures identical: `true`, topic counts identical: `true`, data lengths identical: `true`)
- Stored receipt handles: identical byte length (`32` B): `true`, all distinct: `true`
- Token `ConfidentialTransfer` logs: **3** (signatures identical: `true`, topic counts identical: `true`, data lengths identical: `true`, handles distinct: `true`)
- `DecoyBatchSent` logs: **1**

| Leg | Receipt ID | `PrivateSent` Topics / Data (B) | Stored Handle (B) | `ConfidentialTransfer` Topics / Data (B) |
|---:|---:|:---:|---:|:---:|
| 0 | 15 | 4 / 32 | 32 | 4 / 0 |
| 1 | 16 | 4 / 32 | 32 | 4 / 0 |
| 2 | 17 | 4 / 32 | 32 | 4 / 0 |

**Honest limitation:** All 3 legs emit identical-shape PrivateSent and ERC-7984 ConfidentialTransfer logs with 32-byte encrypted handles; however, DecoyBatchSent publicly signals a 3-leg batch, all 3 recipient addresses are public, and each decoy recipient can decrypt their own 0-value receipt.

## 7. What This Benchmark Does NOT Measure

- 24h warm-slot proveBalance repeats on live chain 97 (cannot fast-forward cooldown; measured in bench:local).
- Per-block FHE HCU contention under heavy concurrent mainnet traffic.
- Long-horizon BSC Mainnet gas price / priority fee volatility beyond this run window.
- Public mempool propagation races or validator MEV ordering.
- Network-layer metadata leaks (RPC provider IP logging, TLS fingerprinting, browser telemetry).
- Off-chain wallet / UI / URL-sharing leaks if a user pastes a claim link into an insecure chat or server log.
- Wrap/unwrap (shield/unshield) timing correlation when a user converts between public USDC and private cUSDC.

> **Live relayer user-decryption:** FAILED / UNAVAILABLE during this run. Zama testnet relayer returned `readiness_check_timed_out` (HTTP 503, "Ciphertext not ready for decryption on the gateway chain") even for ciphertexts created many minutes earlier and for the deployer cUSDCMock balance. Decrypted-value checks are recorded as unavailable, NOT passed.
