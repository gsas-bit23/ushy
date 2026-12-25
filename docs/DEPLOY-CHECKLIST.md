# Ushy — Day 3 BSC Testnet (`chainId 97`) Deploy & Verification Checklist

> **STATUS: PRE-FLIGHT ONLY — PENDING MATEEN'S APPROVAL.**
> No transactions have been broadcast, no contracts have been deployed to BSC Testnet, no Vercel deployments have been triggered, and no private keys have been read or used.

---

## 1. Estimated tBNB & Token Funding Needed (Derived from Real Local Gas)

All contract execution gas figures below come directly from `benchmarks/latest-local-mock.json` (Solidity `0.8.27`, optimizer `true`, `runs: 200`, `evmVersion: cancun`). Actual chain 97 gas may differ because live Zama host contracts (`FHEVMExecutor` + `ACL` + `KMSVerifier`) replace the local cleartext mock (`CleartextDB`), so a **2.5x safety margin** is applied.

### A. Gas Breakdown (Measured Local Baseline)

| Phase | Operations Included | Measured / Estimated Gas | Source |
|---|---|---:|---|
| **1. Contract Deploy** | `PocketRouter` (`2,926,708`) + `BalanceProofDesk` (`1,436,343`) | **4,363,051** | Real local deploy receipt |
| **2. Live Benchmark (`bench:testnet`)** | Setup (`setOperator`, `ACL.allow`, 2 short-TTL links for reclaim: `~2,350,386`) + Scenario 1 (`51,589`) + Scenario 2 (`1,286,753`) + Scenario 3 (`2,876,674`) + Scenario 4 (`2,747,229`) + Scenario 5 (`2,688,780`) + Scenario 6 (`1,215,787` for 2 proofs) + Scenario 7 (`93,577`) | **13,310,775** | Real local benchmark receipts (setup `setOperator`/`ACL.allow` ~50k ea.) |
| **3. Live UI Smoke Test** | Approve + wrap `USDCMock` -> `cUSDCMock` (`~400,000` est.) + `sendPrivate` (`1,286,753`) + `createOpenClaimLink` + `claimOpenLink` (`2,016,602`) + `ACL.allow` + `proveBalance` (`738,937`) + `ACL.delegate` + `ACL.revoke` (`93,577`) | **4,535,869** | Real local receipts + ~400k wrap estimate |
| **Base Total** | Phases 1 + 2 + 3 | **22,209,695** | Sum of above |
| **With 2.5x Safety Margin** | Covers live coprocessor/host contract variance, retries, and extra QA | **55,524,238** | `2.5 × Base Total` |

### B. Estimated tBNB Cost Under Assumed Gas Prices

> **Gas price assumption notice:** This pre-flight document was prepared offline without querying live BSC Testnet RPC. Verify current `eth_gasPrice` on `https://data-seed-prebsc-1-s1.bnbchain.org:8545` before broadcasting. Typical BSC Testnet gas prices sit around `0.1–3 gwei` (with occasional spikes up to `10 gwei`).

| Assumed Gas Price | Base Cost (`22.21M` gas) | With 2.5x Margin (`55.52M` gas) |
|---|---:|---:|
| **1 gwei** (`1e-9` tBNB/gas) | `0.0222 tBNB` | **`0.0555 tBNB`** |
| **3 gwei** (`3e-9` tBNB/gas, typical default) | `0.0666 tBNB` | **`0.1666 tBNB`** |
| **10 gwei** (`10e-9` tBNB/gas, high-spike buffer) | `0.2221 tBNB` | **`0.5552 tBNB`** |

- **Recommended deployer wallet funding:** **`>= 0.25 tBNB`** (or **`>= 0.60 tBNB`** for a conservative 10 gwei spike buffer + multiple benchmark re-runs).
- **BSC Testnet faucet:** `https://www.bnbchain.org/en/testnet-faucet`

### C. Required Testnet Token Balances (Primary Signer)
- **Public `USDCMock` (`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`):** `>= 200 USDCMock` (Scenario 1 transfers `123.456789` USDCMock).
- **Confidential `cUSDCMock` (`0xbD875FBC6048461f703691793049Da082CeF9e78`):** **`>= 3,000 cUSDCMock`** (Scenarios 2–5 move `2,407.296294` gross / `1,271.594826` net after reclaims, leaving `>= $1,000` so `proveBalance` rung 0 `$100` evaluates `true` and rung 6 `$10,000` evaluates `false`).

---

## 2. Exact Environment Variables & Config Variables Needed (Placeholders Only)

Never commit `.env` or `.env.local` and never hardcode private keys in scripts or configs.

### Root Repo (`/workspace/bnb-privacy-account`)
| Variable Name | Where Set | Purpose / Placeholder |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY` | Shell env (primary; 0x prefix optional; falls back to `BSC_TESTNET_PRIVATE_KEY`) | Deployer & primary benchmark signer private key (`<DEPLOYER_TESTNET_KEY>`). If neither is set, `bscTestnet.accounts` is empty so read-only commands still work. |
| `BSC_TESTNET_PRIVATE_KEY` | Shell env (fallback if `DEPLOYER_PRIVATE_KEY` is unset) | Fallback deployer signer private key (`<DEPLOYER_TESTNET_KEY>`) |
| `BSC_TESTNET_RPC_URL` | Optional env | Custom BSC Testnet RPC (default: `https://data-seed-prebsc-1-s1.bnbchain.org:8545`) |
| `CUSDC_TOKEN_ADDRESS` | Env (optional; defaults to Zama cUSDCMock) | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| `ERC20_BASELINE_ADDRESS` | Env (optional; defaults to Zama USDCMock) | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` |
| `POCKET_ROUTER_ADDRESS` | Env (optional if `deployments/bscTestnet.json` exists) | `<DEPLOYED_POCKET_ROUTER_ADDRESS>` |
| `BALANCE_PROOF_DESK_ADDRESS` | Env (optional if `deployments/bscTestnet.json` exists) | `<DEPLOYED_BALANCE_PROOF_DESK_ADDRESS>` |
| `BENCH_SUBJECT_TBNB` | Optional env | Override per-subject tBNB funding for live same-rung proof check (default computed from live `gasPrice` with 3x margin, capped at `0.05` tBNB) |
| `FORCE_REDEPLOY` | Optional env (`1` to override guard) | Required to overwrite an existing `deployments/bscTestnet.json` |

### Web App (`web/.env.local`)
`web/src/lib/config.ts` reads `NEXT_PUBLIC_POCKET_ROUTER_ADDRESS` and `NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS` via `process.env` (validated with `viem`'s `isAddress()`), while Zama BSC Testnet addresses (`USDCMock`, `cUSDCMock`, `ACL`) are pinned in `web/src/lib/config.ts`. After running `npm run deploy:bscTestnet`, copy the two deployed addresses from `deployments/bscTestnet.json` (also copied to `web/public/deployments/bscTestnet.json`) into `web/.env.local`:

| Variable Name | Purpose / Placeholder |
|---|---|
| `NEXT_PUBLIC_POCKET_ROUTER_ADDRESS` | `<DEPLOYED_POCKET_ROUTER_ADDRESS>` |
| `NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS` | `<DEPLOYED_BALANCE_PROOF_DESK_ADDRESS>` |
| `NEXT_PUBLIC_BSC_TESTNET_RPC_URL` | Optional custom RPC (`https://data-seed-prebsc-1-s1.bnbchain.org:8545`) |
| `CLAIM_RELAYER_PRIVATE_KEY` | Optional **server-only** (never `NEXT_PUBLIC_*`) dedicated low-balance BSC Testnet wallet key enabling built-in `/api/claim-relay` free gas claims (leave unset to disable; see `docs/CLAIM-RELAY.md`) |

---

## 3. Exact Execution Commands (Run Only After Approval)

### Step 1 — Pre-Deploy Compile & Local Sanity Check
```bash
npm run compile
npm test
npx tsc --noEmit
```

### Step 2 — Deploy `PocketRouter` and `BalanceProofDesk` to BSC Testnet (`chainId 97`)
```bash
# Ensure DEPLOYER_PRIVATE_KEY (or fallback BSC_TESTNET_PRIVATE_KEY) is set in shell env (never commit .env)
npm run deploy:bscTestnet
```
This automatically writes `deployments/bscTestnet.json` and copies it to `web/public/deployments/bscTestnet.json` (including `chainId`, deployer, contract addresses, deploy tx hashes, block numbers, `gasUsed`, `effectiveGasPrice`, tBNB cost, compiler settings, and timestamp). Re-running refuses to overwrite an existing `deployments/bscTestnet.json` unless `FORCE_REDEPLOY=1`.

### Step 3 — Verify Source Code on Sourcify (Chain 97)
Both contracts take a single constructor argument: `token_ = 0xbD875FBC6048461f703691793049Da082CeF9e78` (`cUSDCMock`), compiled with Solc `0.8.27`, optimizer enabled (`runs: 200`), `evmVersion: cancun`.

Using Hardhat 3 verify (Sourcify) or Sourcify Web UI (`https://sourcify.dev` -> chain `97` -> upload `artifacts/build-info/*.json`):
```bash
npx hardhat verify sourcify --network bscTestnet <DEPLOYED_POCKET_ROUTER_ADDRESS> 0xbD875FBC6048461f703691793049Da082CeF9e78
npx hardhat verify sourcify --network bscTestnet <DEPLOYED_BALANCE_PROOF_DESK_ADDRESS> 0xbD875FBC6048461f703691793049Da082CeF9e78
```
*(Optional BscScan verification if `BSCSCAN_API_KEY` is configured, or import directly from Sourcify match on `https://testnet.bscscan.com`.)*

### Step 4 — Run Live BSC Testnet Benchmark (`npm run bench:testnet`)
```bash
# Reads POCKET_ROUTER_ADDRESS / BALANCE_PROOF_DESK_ADDRESS from env or deployments/bscTestnet.json
npm run bench:testnet
```
This runs pre-flight tBNB & bytecode checks before sending any transaction, executes all scenarios including the controlled **same-rung (`rung = 3`, `$1,000`)** live `proveBalance` check with two fresh in-memory subjects (`subjectTrue` 1,500 cUSDC vs `subjectFalse` 500 cUSDC), sweeps leftover subject tBNB back to the deployer in a `finally` block, and writes:
- `benchmarks/latest-bsc-testnet.json`
- `benchmarks/latest-bsc-testnet.md`
- `web/public/benchmarks/latest-bsc-testnet.json` (copied automatically after a successful live run)

Verify in the live report:
- `confidentialTxsWithPlaintextAmountLeak === 0`
- `baselineTxsWithPlaintextAmountLeak === 1`
- Check live same-rung `proveBalance` true-vs-false `gasUsed` delta (`controlledSameRungComparison.coldDeltaTrueMinusFalse`) on real `FHEVMExecutor` (without local `CleartextDB`).
- Check zero-tBNB relayed `claimOpenLink` recipient decryption (`openClaimZeroTbnbCheck.passed === true`).
- Check live `submitToMinedMs`, `encryptMs`, `decryptMs`, `effectiveGasPriceGwei`, and `txCostTbnb` against BSC Testnet RPC and Zama testnet relayer (`https://relayer.testnet.zama.org`).

### Step 5 — Live UI Smoke Test (`web/`)
```bash
cd web
# Set NEXT_PUBLIC_POCKET_ROUTER_ADDRESS and NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS in web/.env.local
npx tsc --noEmit
npm run build
npm run dev
```
Manual end-to-end smoke test checklist on BSC Testnet:
1. **Pocket (`/`):** Connect injected wallet, switch to BSC Testnet (97), wrap `USDCMock` -> `cUSDCMock`, decrypt private balance.
2. **Send (`/send`):** Execute 1 Private Send and 1 Open Bearer Claim Link (confirm `#type=open&id=...&k=0x...` stays strictly in URL fragment).
3. **Claim (`/claim`):** Open claim link in a clean browser/wallet, claim funds, verify receipt decrypts.
4. **Prove (`/prove`):** Grant live balance handle to `BalanceProofDesk`, create 1 balance proof, verify decryption as verifier; grant + revoke Accountant delegation scoped to `PocketRouter`.
5. **Leak Check (`/leak-check`):** Paste a real `sendPrivate` or `claimOpenLink` BSC Testnet tx hash into the live RPC Transaction Inspector and confirm zero plaintext amounts appear in decoded logs.

---

## 4. Post-Deploy Checklist

- [ ] Record deployed contract addresses (`PocketRouter`, `BalanceProofDesk`) and deployment transaction hashes in `docs/DEPLOYMENTS.md` (or `reports/`).
- [ ] Confirm Sourcify exact/full match on chain 97 (`https://repo.sourcify.dev/contracts/full_match/97/<ADDRESS>/`) and BscScan Testnet verification (`https://testnet.bscscan.com/address/<ADDRESS>#code`).
- [ ] Review `benchmarks/latest-bsc-testnet.md` and `benchmarks/latest-bsc-testnet.json`; confirm local-mock files (`benchmarks/latest-local-mock.*`) were NOT overwritten.
- [ ] Copy live testnet benchmark JSON into the frontend public folder so `/leak-check` automatically displays live BSC Testnet data:
  ```bash
  cp benchmarks/latest-bsc-testnet.json web/public/benchmarks/latest-bsc-testnet.json
  ```
- [ ] Re-run `cd web && npx tsc --noEmit && npm run build` and verify `/leak-check` shows the **"Live BSC Testnet (chain 97)"** dataset banner.
- [ ] Confirm `git status` shows zero `.env` or secret files before any commit.

---

## 5. Live BSC Testnet Status (deployed Dec 24 2026; benchmark re-run Dec 25 2026)

- [x] Deployed `PocketRouter` at `0x74989BF4e70f4886EeeaeD0a1d52cB698248b498` (tx `0xd3a4626cd11ceb4bf697df94f70156cae227d97e19d455193df89b392347706e`, block 150,323,097, 2,926,686 gas).
- [x] Deployed `BalanceProofDesk` at `0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639` (tx `0xebc4a9e1abf0a7546f73e8ceac30c55ab991c9540b179bdda2809f6e4ec25dc8`, block 150,323,112, 1,436,321 gas).
- [x] Manifest written to `deployments/bscTestnet.json` and `web/public/deployments/bscTestnet.json` (log: `reports/deploy-bsc-testnet-day3.txt`).
- [x] Sourcify verification on chain 97: **`exact_match`** (creation and runtime) for both contracts, checked via the Sourcify v2 API:
  - https://sourcify.dev/server/repo-ui/97/0x74989BF4e70f4886EeeaeD0a1d52cB698248b498
  - https://sourcify.dev/server/repo-ui/97/0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639
  - BscScan testnet source verification was not submitted (no explorer API key configured).
- [x] Live benchmark `npm run bench:testnet` re-run on Dec 25 2026 (generated `2026-12-25T16:21:42.456Z`) completed: 13 audited transactions, 7,265,080 gas, 0.001453016 tBNB at 0.2 gwei. `confidentialTxsWithPlaintextAmountLeak = 0`, `baselineTxsWithPlaintextAmountLeak = 1`. Live same-rung `proveBalance` true vs false: 460,752 vs 460,752 gas, delta **0**. Local mock files were not overwritten.
- [x] Zama testnet relayer user-decryption: **succeeded** on Dec 25 2026 (`liveDecryption.available = true`, `errors = []`). `openClaimZeroTbnbCheck.passed = true` (recipient decrypted receipt and cUSDC balance `567891234`), proof answers decrypted to `true` / `false` as expected, subject balances decrypted to `1500` / `500` cUSDC, and `accountantScopingCheck.decryptedReceiptBeforeRevoke = true`. The Dec 24 2026 run had failed with HTTP 503 `readiness_check_timed_out`.
- [x] Subject tBNB sweep succeeded on Dec 25 2026: both fresh subjects returned `0.000401972 tBNB` each to the deployer and hold `0` tBNB. History: the Dec 24 2026 sweep failed ("Chain does not support EIP-1559 fees"), leaving `0.000406172 tBNB` on each of those two in-memory subject wallets (`0.000812344 tBNB` total, unrecoverable).
- [x] Live JSON copied to `web/public/benchmarks/latest-bsc-testnet.json`.
- [ ] Live UI smoke test in a browser wallet and Vercel preview: not done in this step.
- Deployer `0x6f9ac937d6621226943fd3bb9a5b7e33ec81a616` balance after the Dec 25 2026 re-run: **0.0934751168025 tBNB** (0.09590714959 tBNB before it; the Dec 25 runs spent 0.0024320327875 tBNB in total, including one earlier attempt that stopped at `reclaimExpired` on a rejected 0.05 gwei tip).
