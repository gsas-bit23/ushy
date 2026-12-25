# Ushy — Reproducible Benchmark & BscScan Exposure Methodology

> **Status separation:**
> - **Local Mock Baseline (`chainId 31337`):** **Completed** (`benchmarks/latest-local-mock.json`, `benchmarks/latest-local-mock.md`). Numbers below from `chainId 31337` are **LOCAL MOCK ONLY** and must **never** be cited as live BSC Testnet metrics.
> - **Live BSC Testnet (`chainId 97`):** **Re-run on Dec 25 2026** (`benchmarks/latest-bsc-testnet.json`, `benchmarks/latest-bsc-testnet.md`, generated `2026-12-25T16:21:42.456Z`). See section 5 for the real live results. Zama testnet relayer **user-decryption succeeded** in this run (`liveDecryption.available = true`, no errors), so the decrypted-value checks passed. The earlier Dec 24 2026 run had hit HTTP 503 `readiness_check_timed_out`.

---

## 1. Exact Reproduction Commands

### Local Mock Baseline (`chainId 31337`)
```bash
npm run compile
npm run bench:local
```
- Deploys fresh `MockERC20` (6 decimals), `MockConfidentialToken` (ERC-7984), `PocketRouter`, and `BalanceProofDesk` on Hardhat's local mocked fhEVM (`chainId 31337`).
- Writes `benchmarks/latest-local-mock.json` and `benchmarks/latest-local-mock.md`.
- Never writes or modifies `benchmarks/latest-bsc-testnet.*`.

### Live BSC Testnet (`chainId 97`)
```bash
# Requires DEPLOYER_PRIVATE_KEY (or fallback BSC_TESTNET_PRIVATE_KEY) in shell env (never hardcoded)
# plus deployed PocketRouter and BalanceProofDesk addresses (from env or deployments/bscTestnet.json):
npm run bench:testnet
```
- Runs pre-flight checks (valid EVM addresses, bytecode present on chain 97, live `gasPrice` + total tBNB budget check including deployer gas and 2 fresh proof subjects, sufficient baseline `USDCMock` balance, and initialized deployer `cUSDCMock` handle). If any prerequisite is missing or deployer tBNB is insufficient, exits with code `1` without sending any transaction.
- Uses `@fhevm/sdk` against the live Zama testnet relayer (`https://relayer.testnet.zama.org`) for encryption and decryption verification. Because BSC Testnet has no KMSGeneration contract, public-key verification uses a read-only Ethereum Sepolia RPC (`SEPOLIA_KEY_VERIFICATION_RPC_URL`, default public Sepolia endpoint).
- Set `BENCH_ALLOW_DECRYPT_UNAVAILABLE=1` to continue past relayer `readiness_check_timed_out` (HTTP 503) failures; each failed decryption is then recorded as unavailable instead of aborting the run. Without it, the run fails honestly on any decryption failure.
- Live transactions enforce a minimum fee of `0.2 gwei` because BSC Testnet nodes reject tips below `0.1 gwei` and fee estimation occasionally returned `0.05 gwei`.
- Runs a **controlled same-rung (`rung = 3`, `$1,000`)** live `proveBalance` check using two fresh in-memory subjects (`subjectTrue` with verified `1,500` cUSDC vs `subjectFalse` with verified `500` cUSDC), both cold first proofs on rung 3, and sweeps leftover subject tBNB back to the deployer in a `finally` block.
- Writes `benchmarks/latest-bsc-testnet.json`, `benchmarks/latest-bsc-testnet.md`, and copies the JSON to `web/public/benchmarks/latest-bsc-testnet.json`.
- Never writes or modifies `benchmarks/latest-local-mock.*`.

---

## 2. Scenarios Measured

All token scenarios use **6 decimals** and distinctive amounts (e.g., `123.456789` USDC = `123456789` base units) so plaintext exposure checks are meaningful without colliding with small integers (`0`, `1`, `2`, etc.):

1. **Public ERC-20 `transfer` (Baseline)** — `MockERC20.transfer` locally (`123.456789` USDC) or `USDCMock` (`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`) on chain 97.
2. **`PocketRouter.sendPrivate`** — Confidential transfer of `123.456789` cUSDC + persistent encrypted receipt + recipient/sender decryption check.
3. **`PocketRouter.sendWithDecoys`** — 3-leg batch (`[0, 234.567891, 0]` cUSDC) sharing one ZK input proof, followed by per-leg log/handle indistinguishability audit.
4. **Recipient-bound claim link** — `createClaimLink` (`345.678912` cUSDC) + relayed `claimFor` + `reclaimExpired` (on a separate expired `456.789123` cUSDC link).
5. **Open bearer claim link** — `createOpenClaimLink` (`567.891234` cUSDC) + relayed `claimOpenLink` to a fresh **zero-tBNB** wallet (verified `0` native balance before and after, able to decrypt its `567.891234` cUSDC receipt) + `reclaimExpiredOpenLink` (on a separate expired `678.912345` cUSDC link).
6. **`BalanceProofDesk.proveBalance`** — Both `>=` (`true`) and `<` (`false`) cases:
   - On **local mock (`chainId 31337`)**, runs Series A (6 alternating single-subject repeats across 2 full cycles of the 3-slot rolling rate-limit ring buffer) and Series B (controlled same-rung `rung = 3` comparison across cold and warm states).
   - On **live BSC Testnet (`chainId 97`)**, runs a **controlled same-rung (`rung = 3`, `$1,000`)** comparison using two fresh in-memory subjects (`subjectTrue` funded via `USDCMock.mint` + `cUSDCMock.wrap` to verified `1,500` cUSDC vs `subjectFalse` verified `500` cUSDC), both cold first proofs on identical rung/storage/calldata shape, sweeping leftover tBNB back to the deployer in a `finally` block.
7. **Accountant delegation grant + revoke** — `ACL.delegateForUserDecryption` scoped strictly to `PocketRouter`, verified receipt decryption by accountant, verified denial on `cUSDC` token balance handle, then `ACL.revokeDelegationForUserDecryption` and verified post-revoke denial.

---

## 3. Measurement & Exposure Audit Methodology

All metrics are computed deterministically from the **actual mined transaction object** (`getTransaction`) and **actual receipt** (`waitForTransactionReceipt`) in [`scripts/lib/exposureAudit.ts`](../scripts/lib/exposureAudit.ts) — zero hardcoded claims.

### On-Chain Footprint & Cost
- **`gasUsed`**: Exact `Number(receipt.gasUsed)`.
- **`calldataBytes`**: `(tx.input.length - 2) / 2`.
- **`intrinsicGas` vs `executionGas`**: `intrinsicGas = 21_000 + 4 * zeroBytes + 16 * nonZeroBytes`, `executionGas = gasUsed - intrinsicGas`. Separating intrinsic calldata gas isolates deterministic contract execution from random `0x00` bytes inside fresh ZK input proofs (`12` gas per zero byte).
- **`logCount`**: `receipt.logs.length`.
- **`rawLogBytes`**: Sum across all receipt logs of `(log.data.length - 2) / 2 + 32 * log.topics.length`.
- **`globalHcu` / `depthHcu`**: Computed via `fhevm.computeTransactionHCU(txHash)` on local mock; recorded as `"n/a on live rpc"` on chain 97 unless supported by the RPC.
- **Timing (`wallMs`, `encryptMs`, `submitMs`, `confirmMs`, `decryptMs`)**: Measured with `performance.now()`. Every row on chain 31337 carries `"mock-only, not representative of live relayer"`.

### Adversarial Plaintext Leak Scan & False-Positive Handling
For every mined transaction, the auditor scans `tx.input`, every `log.data`, every `log.topics[i]`, and every decoded ABI event argument:
- **Plaintext amounts**:
  - All test amounts are `>= 10_000` base units with distinctive digits (e.g., `123456789` / `123.456789`). Tiny values (`0`, `1`, `2`, etc.) are excluded to avoid matching ABI offsets, booleans, or link IDs.
  - **Hex check**: Encodes each amount as a full **32-byte big-endian ABI word** (`uint64`/`uint256`, 64 hex chars left-padded with zeros) and checks exact 32-byte word alignment in `tx.input` (after the 4-byte selector), `log.data`, and `log.topics`.
  - **Decimal/ASCII check**: Encodes base-unit decimal (`"123456789"`) and 6-decimal human string (`"123.456789"`) as UTF-8 hex (requiring `>= 6` chars) and scans raw hex; also checks exact equality against every decoded ABI argument.
  - **Expected ciphertexts**: Encrypted `externalEuint64` handles and ZK `inputProof` bytes in calldata are expected ciphertext artifacts, NOT plaintext leaks. Their size is captured transparently in `calldataBytes`.
- **Secrets & ephemeral private keys**:
  - Checks full 32-byte hex match (case-insensitive) of bound claim secrets and open-link ephemeral private keys across `tx.input`, `log.data`, `log.topics`, and decoded args, reporting `secretOrKeyInInput` and `secretOrKeyInLogs` separately.
- **Address & metadata visibility**:
  - Scans `tx.from`, `tx.to`, `tx.input`, `log.topics`, and `log.data` for 20-byte lowercase addresses (`sender`, `recipient`, `accountant`, `claimSigner`) and verifies whether `thresholdRung` appears in calldata or `BalanceProven` logs.

---

## 4. Summary of Local Mock Baseline (`chainId 31337` — NOT Live BSC Testnet)

Full tables live in [`benchmarks/latest-local-mock.md`](../benchmarks/latest-local-mock.md) and [`benchmarks/latest-local-mock.json`](../benchmarks/latest-local-mock.json).

### Deployment Gas (Local Mock, Solc `0.8.27`, optimizer 200, Cancun)
- `PocketRouter`: **2,926,708** gas
- `BalanceProofDesk`: **1,436,343** gas
- Total Ushy Testnet Deploy (`PocketRouter` + `BalanceProofDesk`): **4,363,051** gas

### Key Findings (Local Mock)
1. **Gas overhead vs public ERC-20 baseline (`51,589` gas):**
   - `PocketRouter.sendPrivate`: **1,286,753** gas (**24.94x** baseline), `516` B calldata, `20` logs (`3,456` B), `586,064` global HCU / `369,000` depth HCU.
   - `PocketRouter.sendWithDecoys` (3 legs): **2,876,674** gas (**55.76x** baseline), `740` B calldata, `59` logs (`10,592` B), `1,758,128` global HCU / `803,000` depth HCU.
   - All confidential calls remain far below Zama fhEVM v0.14 HCU ceilings (`<= 8.79%` of 20M global HCU, `<= 16.06%` of 5M depth HCU).
2. **Plaintext amount exposure:**
   - Public ERC-20 baseline: **TRUE** (amount `123.456789` / `123456789` found in both `tx.input` and `Transfer` event logs).
   - Every confidential Ushy transaction (`sendPrivate`, `sendWithDecoys`, bound claim links, open bearer claim links, `proveBalance`): **FALSE** in `tx.input`, raw logs, topics, and decoded args.
3. **Bound claim link vs Open bearer claim link secret exposure:**
   - **Recipient-bound (`claimFor`):** `recipient` is hidden at creation (`FALSE`) and visible only on claim (`TRUE`). By design, `secret` appears in `claimFor` `tx.input` (`secretOrKeyInInput = TRUE`, `secretOrKeyInLogs = FALSE`); hijacking is blocked because `secretHash = keccak256(abi.encode(secret, recipient))` + recipient EIP-712 signature binds payout strictly to `recipient`.
   - **Open bearer (`claimOpenLink`):** `claimSigner` (ephemeral address) is public at creation (`TRUE`), `recipient` is hidden at creation (`FALSE`) and visible only on claim (`TRUE`), and the ephemeral private key is **`FALSE` in both `tx.input` and `logs`** across the entire lifecycle.
4. **Decoy indistinguishability (`sendWithDecoys`):**
   - All 3 legs emit identical `PrivateSent` signatures, topic counts (`4`), data lengths (`32` B), distinct `32`-byte stored receipt handles, and identical ERC-7984 `ConfidentialTransfer` signatures, topic counts (`4`), data lengths (`0` B), and distinct `32`-byte encrypted handles.
   - Honest limitation: `DecoyBatchSent` signals a 3-leg batch, all 3 recipient addresses are public, and decoy recipients can decrypt their own `0`-value receipts.
5. **`BalanceProofDesk.proveBalance` true-vs-false side-channel analysis:**
   - **Shapes & HCU:** `calldataBytes` (`68` B), `logCount` (`8`), `rawLogBytes` (`1,280` B), event topics shape, and HCU (`179,000` global / `160,000` depth) are **100% identical** between `true` and `false`.
   - **Observed local-mock gas delta (honest forensic root cause):** Controlled same-rung (`rung = 3`), identical-storage-state `true` vs `false` runs on chain 31337 showed a nonzero delta of **`19,891` gas** or **`59,691` gas** (with `false` runs swinging by exactly **`39,800` gas = `2 × 19,900`** across runs). Tracing `@fhevm/host-contracts-cleartext/src/cleartext/CleartextDB.sol` (`CleartextDB.set`) reveals why:
     - The local cleartext mock stores each `ebool` plaintext in an on-chain mapping (`$.plaintexts[handle] = value`). Writing `1` pays EVM `SSTORE 0 -> 1` (`+19,900` gas), while writing `0` is a `0 -> 0` no-op.
     - Across `proveBalance`'s 4 `ebool` handles (`raw`, `mask = FHE.randEbool()`, `raw ^ mask`, `(raw ^ mask) ^ mask`): when `raw == true`, **3** handles are always `1` regardless of `mask` (`0` variance across runs). When `raw == false`, either **0** handles (`mask == 0`, delta `~59,691` gas) or **2** handles (`mask == 1`, delta `~19,891` gas) are `1`.
     - Production `FHEVMExecutor` on BSC Testnet (`chainId 97`) **does not deploy `CleartextDB`** and never computes or stores plaintext booleans on-chain — it only computes symbolic handle hashes, updates HCU, and emits events for off-chain FHE coprocessors. **However, live 0-gas uniformity on chain 97 is NOT yet empirically proven until `npm run bench:testnet` runs on chain 97.**
   - **Public-state gas variations (observable on BscScan):** Independent of the mock, `BalanceProofDesk` exhibits expected gas differences on first proof vs repeat proof (cold `SSTORE` on `proofCount`, `_lastProof`, `_bySubject`, `_byVerifier`, `_ring[0..2]`), every 3rd proof when `_head` wraps `2 -> 0` (EVM storage refund), and tiny `ladder(rung)` branch differences. These reflect already-public on-chain metadata (proof history and public rung), not the encrypted boolean answer.
6. **Reproducibility across consecutive local runs:**
   - Two consecutive `npm run bench:local` runs verified **100% identical** deployment gas, `calldataBytes`, `logCount`, `rawLogBytes`, `globalHcu`, `depthHcu`, exposure booleans, decoy checks, and `executionGas` across every non-`proveBalance` transaction (total `gasUsed` on proof-carrying calls varies by `±12` to `±36` gas solely from random `0x00` bytes in freshly signed ZK input proofs, and `proveBalance` false runs vary by `±39,800` gas due to `CleartextDB` + `FHE.randEbool()` as explained above).


---

## 5. Live BSC Testnet Results (`chainId 97`, Dec 25 2026 re-run)

Full tables: [`benchmarks/latest-bsc-testnet.md`](../benchmarks/latest-bsc-testnet.md), [`benchmarks/latest-bsc-testnet.json`](../benchmarks/latest-bsc-testnet.json). Raw console output of the earlier Dec 24 2026 run: [`reports/bench-testnet-day3.txt`](../reports/bench-testnet-day3.txt).

### Deployed contracts (Solc `0.8.27`, optimizer 200, Cancun)
| Contract | Address | Deploy tx | Block | Gas used |
|---|---|---|---:|---:|
| `PocketRouter` | [`0x74989BF4e70f4886EeeaeD0a1d52cB698248b498`](https://testnet.bscscan.com/address/0x74989BF4e70f4886EeeaeD0a1d52cB698248b498) | `0xd3a4626cd11ceb4bf697df94f70156cae227d97e19d455193df89b392347706e` | 150,323,097 | 2,926,686 |
| `BalanceProofDesk` | [`0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639`](https://testnet.bscscan.com/address/0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639) | `0xebc4a9e1abf0a7546f73e8ceac30c55ab991c9540b179bdda2809f6e4ec25dc8` | 150,323,112 | 1,436,321 |

Both are verified on Sourcify with **`exact_match`** for creation and runtime bytecode (Sourcify v2 API): [PocketRouter](https://sourcify.dev/server/repo-ui/97/0x74989BF4e70f4886EeeaeD0a1d52cB698248b498), [BalanceProofDesk](https://sourcify.dev/server/repo-ui/97/0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639). Total deploy gas **4,363,007** (0.0004363007 tBNB at 0.1 gwei).

### Live vs local mock
| Step | Live gas | Local mock gas | Live calldata (B) | Local calldata (B) | Live logs / raw log B | Live submit->mined (ms) | Amount leaked | Secret/key leaked |
|---|---:|---:|---:|---:|---:|---:|:---:|:---:|
| Public ERC-20 `transfer` (baseline) | 52,153 | 51,589 | 68 | 68 | 1 / 128 | 4,072 | **YES** | No |
| `sendPrivate` | 836,095 (16.03x) | 1,286,777 | 420 | 516 | 20 / 3,360 | 4,072 | No | No |
| `sendWithDecoys` (3 legs) | 1,904,366 (36.51x) | 2,876,662 | 580 | 740 | 60 / 10,272 | 4,171 | No | No |
| `createClaimLink` | 688,883 | 1,149,936 | 420 | 516 | 18 / 3,040 | 4,077 | No | No |
| `claimFor` (relayed) | 652,657 | 923,074 | 292 | 292 | 19 / 2,848 | 4,091 | No | Input only (by design) |
| `reclaimExpired` | 403,628 | 674,195 | 36 | 36 | 15 / 2,240 | 4,082 | No | No |
| `createOpenClaimLink` | 664,837 | 1,100,390 | 420 | 516 | 18 / 3,072 | 4,093 | No | No |
| `claimOpenLink` (relayed, zero-tBNB) | 645,756 | 916,188 | 260 | 260 | 20 / 3,008 | 4,087 | No | No |
| `reclaimExpiredOpenLink` | 401,611 | 672,178 | 36 | 36 | 15 / 2,240 | 4,095 | No | No |
| `proveBalance` (true, rung 3, cold) | 460,752 | 654,737 | 68 | 68 | 8 / 1,280 | 4,093 | No | No |
| `proveBalance` (false, rung 3, cold) | 460,752 | 634,846 | 68 | 68 | 8 / 1,280 | 4,118 | No | No |
| ACL accountant grant | 55,667 | 55,649 | 100 | 100 | 1 / 224 | 4,078 | No | No |
| ACL accountant revoke | 37,923 | 37,928 | 68 | 68 | 1 / 192 | 4,067 | No | No |

- 13 audited transactions, **7,265,080** total gas, **0.001453016 tBNB** (every live transaction paid 0.2 gwei). Live confidential calls cost less gas than the local mock; the smaller live calldata on input-carrying calls comes from the real ZK input proof encoding.
- Plaintext amount leaks on confidential transactions: **0** (baseline public transfer: 1). Secrets in logs: **0**. Secret in input: **1** (`claimFor`, the bound-link secret, by design).
- Every live transaction was mined about 4.1 s after submission.
- Decoy legs: all 3 legs have identical `PrivateSent` and `ConfidentialTransfer` shapes with distinct handles. Honest limitation unchanged: the batch event, the 3 recipient addresses, and each decoy recipient's own $0 receipt remain visible.

### Live same-rung `proveBalance`: true vs false (rung 3 = $1,000, both cold first proofs)
| | true (`subjectTrue`) | false (`subjectFalse`) | delta (true - false) |
|---|---:|---:|---:|
| `gasUsed` | **460,752** | **460,752** | **0** |
| execution gas | 439,180 | 439,180 | 0 |
| `logCount` | 8 | 8 | identical |
| `rawLogBytes` | 1,280 | 1,280 | identical |
| `calldataBytes` | 68 | 68 | identical |
| event topic shape | `BalanceProven`, 4 topics, 32 B data | same | identical |

- Transactions: true `0x11c883be1b31dbb5f60845f1b35905a82535fd5bb35097c7ced4033e0b14e8b0` (block 150,566,133), false `0xc951bb3b659e890236ba34bb22520314c812099ff6864a18a878a98d38bcc053` (block 150,566,163).
- The log address sequence and topic0 sequence are identical; answer handles are distinct.
- This confirms the local-mock gas gap (19,891 / 59,691 gas) came from the mock's plaintext `CleartextDB` storage and does not exist on live BSC Testnet.
- Decrypted read-back: the true proof decrypted to `true` and the false proof to `false`; `subjectTrue` (`0x7Bae7c0AA67FEE7968953AD4E106a8b84CEC37e8`) decrypted balance `1500` cUSDC and `subjectFalse` (`0xB9C58AF527c22B9e4F75a6d5671aFF1174748c48`) decrypted balance `500` cUSDC, matching the wrap amounts.

### Zama testnet relayer user-decryption: SUCCEEDED (Dec 25 2026)
- Every live `user-decrypt` check in the Dec 25 2026 run succeeded (`liveDecryption.available = true`, `errors = []`).
- Before the full run, a read-only check decrypted two settled handles from Dec 24: the deployer `cUSDCMock` balance handle and PocketRouter receipt #1 (created Dec 24 2026, 14:57 PKT), which decrypted to `123456789` (`123.456789` cUSDC).
- `openClaimZeroTbnbCheck.passed = true`: the fresh recipient `0x778cAF4dac3e969Fd48B98b4766b9dE82f79D547` had native balance `0` wei before and `0` wei after, and decrypted both its receipt and its cUSDC balance as `567891234` (`567.891234` cUSDC).
- `accountantScopingCheck`: decrypted receipt before revoke = `true`, blocked on cUSDC balance handle = `true`, blocked after revoke = `true`.
- History: in the Dec 24 2026 run, every live `user-decrypt` call returned HTTP 503 `readiness_check_timed_out` ("Ciphertext not ready for decryption on the gateway chain"), including a separate retry at about 4:06 PM PKT on PocketRouter receipt #1 when it was about 68 minutes old (same 503 after 91 s).

### Leftover subject tBNB
- Dec 25 2026 run: the final sweep succeeded. Both fresh proof subjects (`subjectTrue` `0x7Bae7c0AA67FEE7968953AD4E106a8b84CEC37e8`, `subjectFalse` `0xB9C58AF527c22B9e4F75a6d5671aFF1174748c48`) returned `0.000401972 tBNB` each to the deployer and now hold `0` tBNB.
- History (Dec 24 2026 run): the sweep failed for both fresh proof subjects because it sent EIP-1559 fee fields that the BSC Testnet chain definition rejected ("Chain does not support EIP-1559 fees"). `0.000406172 tBNB` remains on each of those Dec 24 subjects (`0xD38BB82c8A792c958f7de41e98F8e3cC569CAc41`, `0x2B6EA5806d97dBCEf81A5a00B527Ea927740AfF9`); their keys were held only in memory, so these funds cannot be recovered. Total stranded: `0.000812344 tBNB`.

---

## 6. What This Benchmark Does NOT Measure

- **Live Zama testnet relayer & KMS latency**: Local `wallMs`, `encryptMs`, and `decryptMs` execute in-process against cleartext mocks and are NOT representative of real BSC Testnet / Zama relayer round trips.
- **Per-block FHE HCU contention**: Local runs execute one transaction per block with zero competing confidential traffic.
- **Mempool & MEV timing**: Does not model public mempool propagation delays, front-runner races, or validator ordering.
- **Live BSC Testnet gas price variance**: Local Hardhat does not experience testnet/mainnet base fee or priority fee volatility.
- **Network-layer / IP leaks**: Wallet RPC providers can observe broadcast IP addresses and correlate multiple addresses from the same client unless routed via VPN/private RPC.
- **Off-chain link-sharing leaks**: Open claim links keep ephemeral keys in `#fragment` (excluded from HTTP requests), but pasting a full URL into logged chats or screenshots leaks bearer custody.
- **Shield / unshield timing correlation**: Converting public `USDCMock` into `cUSDCMock` and unwrapping back to public `USDCMock` emits plaintext amounts and public timestamps.
