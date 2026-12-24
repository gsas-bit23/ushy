# Build Notes — `bnb-private-account` (Ushy)

> **Product name:** Ushy ("U + Shy"). The folder, package (`bnb-private-account`), and contract names stay neutral/working names.

Local-only smart contract and frontend build & verification report. No testnet or mainnet transactions were broadcast, no remote repositories were configured or pushed to, and no secrets were accessed or committed.

---

## 1. Day 1 + Day 2 Pinned Stack

### Contracts (`/workspace/bnb-privacy-account`)
| Package | Pinned Version | Notes |
|---|---|---|
| `@fhevm/solidity` | `0.14.9` | Includes `ZamaBscConfig` for chains `56`, `97`, and `31337`. |
| `@openzeppelin/confidential-contracts` | `0.5.3` | Real `ERC7984` / `IERC7984` implementation. |
| `@openzeppelin/contracts` | `5.6.1` | `EIP712`, `ECDSA`, `ReentrancyGuard`. |
| `encrypted-types` | `0.0.4` | Core encrypted handle types. |
| `@fhevm/hardhat-plugin-v3` | `0.14.2` | Local mocked fhEVM coprocessor, ACL, and HCU measurement. |
| `hardhat` / `viem` / `typescript` | `3.20.0` / `2.58.15` / `6.0.3` | Solc `0.8.27` (`evmVersion: cancun`, optimizer `200`). |

### Frontend (`/workspace/bnb-privacy-account/web`)
| Package | Version | Notes |
|---|---|---|
| `@zama-fhe/sdk` | `3.10.0` | Verified against actual installed `.d.ts` files (`/web`, `/viem`, `/chains` built-in `bscTestnet`). |
| `next` / `react` / `react-dom` | `15.5.31` / `19.x` | App Router, TypeScript strict, Tailwind CSS v4. |
| `wagmi` / `viem` / `@tanstack/react-query` | `2.x` / `2.58.15` / `5.x` | Injected wallet + BSC Testnet chain 97 switch, zero paid API keys. |
| `lucide-react` | `0.511+` | Minimal line icons. |

---

## 2. Day 2 Upgrades Built

### A. Open Bearer Claim Links in `contracts/PocketRouter.sol`
Kept all existing Day 1 features (`sendPrivate`, `sendWithDecoys`, recipient-bound `createClaimLink`/`claim`/`claimFor`/`reclaimExpired`, and all events/errors) 100% intact and added ephemeral-key Open Bearer Claim Links:
- Storage: `OpenClaimLink { sender, claimSigner, expiresAt, claimed, reclaimed, amount }`, `nextOpenLinkId`, `_openClaimLinks`, `OPEN_CLAIM_TYPEHASH = keccak256("OpenClaimLink(uint256 openLinkId,address recipient,uint64 deadline)")`.
- Entrypoints: `createOpenClaimLink`, `claimOpenLink` (works for direct claims AND gasless relayed claims to zero-tBNB wallets), `reclaimExpiredOpenLink`, `getOpenClaimLink`, `openClaimDigest`.
- Events: `OpenClaimLinkCreated`, `OpenClaimLinkClaimed`, `OpenClaimLinkReclaimed` — zero amounts, zero secrets.

#### Why Storing `address claimSigner` vs a Hash Commitment Is Clean & Safe for Open Links
1. **No identity leakage**: Each open link generates a single-use random secp256k1 keypair `(k, claimSigner)` client-side. The 20-byte `claimSigner` address has zero on-chain history and reveals nothing about the future recipient or locked amount.
2. **Eliminates mempool hijacking without 2-tx commit-reveal**: Unlike a raw `keccak256(secret)` hashlock (where revealing `secret` in pending claim calldata lets a front-runner steal funds by submitting the same `secret` for their own address), storing `claimSigner` allows the claimer to sign `(openLinkId, recipient, deadline)` off-chain using `k`. Neither a mempool front-runner nor a malicious gas relayer can swap `recipient`, because any change invalidates the ECDSA signature.
3. **Zero secret exposure in calldata**: The ephemeral private key `k` never leaves the browser `#fragment` and is never posted on-chain; only the canonical low-`s` EIP-712 signature appears in `claimOpenLink` calldata.
4. **Compact and native**: Comparing `ECDSA.tryRecover(digest, signature) == link.claimSigner` uses Ethereum's native 20-byte address comparison directly with OpenZeppelin's strict low-`s` malleability rejection—no extra hashing indirection required.

### B. `FixedExitBatcher` Cleanly Deferred to Day 3
- Intentionally NOT rushed in Day 2 to avoid risky batch-exit accounting bugs.
- Exact invalid-join-safe architecture documented in `docs/TECHNICAL.md` §4:
  - Verify `cToken.confidentialTransferFrom` actually pulled `DENOM` via `FHE.eq(pulled, DENOM)` (preventing ERC-7984 silent-zero underfunded joins).
  - Use revert-free `FHE.select` to compute `ebool validSlot`, `accepted`, and `refund`.
  - Refund invalid joins cleanly in encrypted form (`cToken.confidentialTransfer(msg.sender, refund)` — encrypted `0` for valid joins).
  - Sum ONLY validated `accepted` amounts into `batch.validTotal` for the batch unwrap aggregate, and distribute underlying ERC-20 strictly to validated slots.

### C. Ushy Mobile-First 3-Tab Web App (`web/`)
- Warm, calm introvert aesthetic (`#F7F5F0` stone canvas, `#FDFCFA` surfaces, deep ink text, sage `#3D6356` accents, mobile bottom 3-tab bar `Pocket` / `Send` / `Prove` + desktop header with `Leak Check` and `Guide`).
- Real `@zama-fhe/sdk@3.10.0` wrapper (`web/src/lib/zama.ts`) using verified `.d.ts` imports (`@zama-fhe/sdk`, `/web`, `/viem`, `/chains`) and compiled contract ABIs (`web/src/lib/abis.ts`).
- Pages implemented:
  - **`/` (Pocket)**: Wallet connect + 1-tap BSC Testnet switch, public `USDCMock` vs private `cUSDCMock` balance (encrypted handle + tap-to-decrypt), Shield/Unshield panel with honest wrap/unwrap visibility note, BSC Testnet tBNB faucet link.
  - **`/send` (Send)**: Private Send, 3-Leg Decoy Send (with plain-English hides/doesn't-hide callout and local Fisher-Yates leg shuffling), Claim Links (Open Link default + Recipient-Bound toggle, secret/key strictly in `#fragment`).
  - **`/claim` (Claim)**: 100% client-side `window.location.hash` parser (never query params, never transmitted to servers), Direct Claim + Zero-tBNB Gasless Relay hook (honest waiting banner when `NEXT_PUBLIC_RELAYER_API_URL` is unset).
  - **`/prove` (Prove)**: 7-rung `"I can cover $X"` balance proof (`ACL.allow` + `BalanceProofDesk.proveBalance`), Verifier `"Check Proof"` panel (`proofOf` + Zama SDK decryption), Expiring Accountant View (`ACL.delegateForUserDecryption` / revoke strictly scoped to `PocketRouter`, NEVER `cUSDCMock`).
  - **`/leak-check` (Leak Check)**: 100% real ABI event schema comparison (Standard ERC-20 vs compiled `PocketRouter` / `BalanceProofDesk`), live BSC Testnet RPC transaction log inspector, honest 7-point "What still stays visible" checklist — zero fake scores.
  - **`/docs` (Guide)**: Plain-English user guide with zero internal technical/Solidity/HCU/env/database details.

---

## 3. Day 2 Test & Build Verification

### Contracts (`reports/compile-day2.txt`, `reports/test-day2.txt`)
- `npm run compile`: `Compiled 1 Solidity file with solc 0.8.27 (evm target: cancun)` — 0 errors, 0 warnings.
- `npm test`: **28 passing (0 failing, 0 skipped)**:
  - `test/PocketRouter.ts` (13 tests)
  - `test/OpenClaimLinks.ts` (6 tests: direct claim, relayed zero-tBNB claim, front-runner & relayer recipient-swap blocks, wrong key / expired deadline / high-s malleability / replay rejections, expiry & sender-only reclaim, input validation)
  - `test/BalanceProofDesk.ts` (6 tests)
  - `test/AccountantAndLeaks.ts` (2 tests — updated to scan `OpenClaimLinkCreated`, `OpenClaimLinkClaimed`, `OpenClaimLinkReclaimed` and ephemeral private keys across all raw logs)
  - `test/HcuMeasurements.ts` (1 test — updated to measure all 9 operations)
- `npx tsc --noEmit` (root): 0 errors.

### Measured HCU Table (Day 2)
| Operation | `globalHCU` | `maxHCUDepth` |
|---|---:|---:|
| `PocketRouter.sendPrivate` | `586,064` | `369,000` |
| `PocketRouter.sendWithDecoys (3 legs)` | `1,758,160` | `803,000` |
| `PocketRouter.createClaimLink` | `586,064` | `369,000` |
| `PocketRouter.claimFor` | `586,032` | `369,000` |
| `PocketRouter.reclaimExpired` | `586,032` | `369,000` |
| `PocketRouter.createOpenClaimLink` | `586,032` | `369,000` |
| `PocketRouter.claimOpenLink` | `586,032` | `369,000` |
| `PocketRouter.reclaimExpiredOpenLink` | `586,032` | `369,000` |
| `BalanceProofDesk.proveBalance` | `179,000` | `160,000` |

### Frontend (`web/`)
- `npx tsc --noEmit`: 0 errors.
- `npm run build`: Production build succeeded cleanly (9/9 static routes generated: `/`, `/send`, `/claim`, `/prove`, `/leak-check`, `/docs`, `/_not-found`).


---

## 4. Day 3 Prep — Reproducible Benchmark Suite & BSC Testnet Pre-Flight

Built strictly locally (`chainId 31337`); no testnet deploys, no remote pushes, and no secrets accessed.

### Artifacts Added
- `contracts/mocks/MockERC20.sol`: 6-decimal ERC-20 baseline for side-by-side public transfer comparisons locally (`USDCMock` `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` on chain 97).
- `scripts/lib/exposureAudit.ts` & `scripts/benchmark.ts`: Deterministic exposure auditor inspecting actual mined `tx.input`, `from`/`to`, receipt `logs`, gas/intrinsic/execution breakdown, calldata & raw log bytes, mock HCU, timing, decoy per-leg shapes, and `BalanceProofDesk.proveBalance` side-channel checks.
- `package.json`: Added `bench:local` (writes `benchmarks/latest-local-mock.{json,md}` only) and `bench:testnet` (pre-flight validated, writes `benchmarks/latest-bsc-testnet.{json,md}` only).
- `docs/BENCHMARK.md`: Reproducible methodology, false-positive handling, local-mock vs pending chain 97 separation, and explicit list of unmeasured surfaces.
- `docs/DEPLOY-CHECKLIST.md`: Day 3 BSC Testnet pre-flight checklist with real-gas-derived tBNB funding estimates (2.5x safety margin), placeholder env vars, deploy/Sourcify/benchmark/smoke-test commands, and post-deploy checklist (pending Mateen's approval).
- `web/src/app/leak-check/page.tsx` + `web/public/benchmarks/latest-local-mock.json`: Loads `/benchmarks/latest-bsc-testnet.json` when present, otherwise displays the clearly labeled local-mock baseline with exact gas, calldata/log bytes, leak-scan, and side-channel findings (zero fake scores). `web/src/app/docs/page.tsx` untouched.

### Day 3 Verification (`reports/bench-local-day3.txt`, `reports/test-day3.txt`)
- `npm run bench:local` (two consecutive runs): 100% identical deployments (`PocketRouter`: `2,926,708` gas, `BalanceProofDesk`: `1,436,343` gas), `calldataBytes`, `logCount`, `rawLogBytes`, `globalHcu`, `depthHcu`, exposure booleans, decoy checks, and non-`proveBalance` `executionGas` (`0` diffs; `±12–36` total gas on proof-carrying calls from random zero-bytes in fresh ZK `inputProof`s; `±39,800` gas on local-mock `proveBalance` false runs traced to `CleartextDB.set` `SSTORE 0->1` vs `0->0`).
- `npm test`: **28 passing (0 failing, 0 skipped)**.
- `npx tsc --noEmit` (root & `web/`): 0 errors; `web` `npm run build`: 9/9 static routes generated.

## 5. Day 3 Live — BSC Testnet Deploy, Sourcify Verification & Live Benchmark (Dec 24 2026)

- **Deploy (14:55 PKT):** `PocketRouter` `0x74989BF4e70f4886EeeaeD0a1d52cB698248b498` (tx `0xd3a4626cd11ceb4bf697df94f70156cae227d97e19d455193df89b392347706e`, 2,926,686 gas) and `BalanceProofDesk` `0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639` (tx `0xebc4a9e1abf0a7546f73e8ceac30c55ab991c9540b179bdda2809f6e4ec25dc8`, 1,436,321 gas) from `0x6f9ac937d6621226943fd3bb9a5b7e33ec81a616`. Log: `reports/deploy-bsc-testnet-day3.txt`.
- **Sourcify:** both `exact_match` (creation + runtime), per Sourcify v2 API `/server/v2/contract/97/<address>`. Log: `reports/sourcify-verify-day3.txt`.

### Why earlier live benchmark attempts were retried
1. Attempts 1 and 2 aborted when the first live user-decryption hit Zama relayer HTTP 503 `readiness_check_timed_out` ("Ciphertext not ready for decryption on the gateway chain"). Fix: retry once after 20 s, then, with `BENCH_ALLOW_DECRYPT_UNAVAILABLE=1`, continue and record decryption as unavailable.
2. Attempts 3 (`createClaimLink`) and 4 (`cUSDCMock.wrap`) failed with "transaction gas price below minimum: gas tip cap 50000000, minimum needed 100000000". Fix: enforce a minimum 0.2 gwei fee on live transactions, including the ephemeral subject wallets.
3. Attempt 5 was stopped manually while waiting on the relayer retry.
4. Setup also needed a read-only Ethereum Sepolia RPC so `@fhevm/sdk` can verify the FHE public key/CRS for BSC Testnet, which has no KMSGeneration contract.
The noisy failed-attempt console dumps were left out of the repo; their causes are summarized here.

### Final live run (finished 16:03 PKT)
- 13 audited transactions, 7,265,152 gas, 0.0008332399 tBNB. 0 plaintext amount leaks on confidential txs; 1 secret in input (`claimFor`, by design); 0 secrets in logs.
- Live same-rung (rung 3) cold `proveBalance`: true 460,752 gas vs false 460,752 gas, delta 0 (execution 439,180 vs 439,180); logCount 8/8, rawLogBytes 1,280/1,280, calldata 68/68, identical event topic shape, distinct answer handles.
- Decoy legs: all shapes identical, handles distinct.
- Zama relayer user-decryption unavailable for every check (503). Standalone retry at ~16:06 PKT on PocketRouter receipt #1 (~68 min old) also returned 503 after 91 s, so it is not only fresh-ciphertext lag.
- Accountant ACL state checked directly: receipt handle delegated to accountant after grant (true), cUSDC balance handle never delegated (false), receipt delegation false after revoke.
- Sweep of subject wallets failed ("Chain does not support EIP-1559 fees"); 0.000406172 tBNB left on each subject wallet (keys only in memory, unrecoverable).
- The benchmark process stayed alive after writing its reports and finishing the sweep (open SDK handles); it was stopped after confirming all output files were written.
- Deployer balance afterwards: 0.09590714959 tBNB.

### Verification
- `npm test`: 28 passing. Root and `web/` `npx tsc --noEmit`: clean. `web/` `npm run build`: 9/9 routes.
