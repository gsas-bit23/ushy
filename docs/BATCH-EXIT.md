# FixedExitBatcher — Fixed-Size Pooled Exit Batching

> **Status:** Deployed to BSC Testnet (`chainId 97`) at `0xb8e9a2464a90de8a2396998e3720cdbb56a33da8` (tx `0x96d3af65ea778573224152d88b3375afb44b416cff3f343a150be29a9c94964c`, block `150578248`). Sourcify: `exact_match`. Live on BSC Testnet so far: join and leave on the $10 bucket. The full start → finish payout path has been verified on the local Hardhat fhEVM mock only. `/batch` shows live reads and actions when `NEXT_PUBLIC_FIXED_EXIT_BATCHER_ADDRESS` is set.

---

## 1. Purpose & Plain Design

Single-user unwraps from `cUSDC` back to public `USDC` expose the exact withdrawal amount and tie it directly to the withdrawing wallet. `FixedExitBatcher` (`contracts/FixedExitBatcher.sol`) pools confidential withdrawals into fixed public denominations so everyone exiting in the same batch withdraws the exact same amount in a single aggregated `cToken.unwrap` call.

The contract is **permissionless, ownerless, non-upgradeable, and protected by `ReentrancyGuard`**.

### Fixed Buckets

One contract serves three independent buckets (6-decimal `cUSDC` / `USDC`):

| Bucket ID | Constant | Denomination | Underlying Payout (`rate = 1`) |
|---:|---|---:|---:|
| `0` | `BUCKET_0_DENOM` | `10_000_000` (10 cUSDC) | 10 USDC |
| `1` | `BUCKET_1_DENOM` | `100_000_000` (100 cUSDC) | 100 USDC |
| `2` | `BUCKET_2_DENOM` | `500_000_000` (500 cUSDC) | 500 USDC |

### Batch Rules, Thresholds, and Deadlines

| Parameter | Value | Behavior |
|---|---|---|
| `BATCH_THRESHOLD` | `4` active joins | Once 4 active joins are present, anyone can call `execute(bucketId)` immediately. |
| `BATCH_DURATION` | `1 hour` (`3600s`) | Starts on the first active join in a batch (resets to `0` if all joiners leave before execution). |
| `MIN_DEADLINE_EXECUTION` | `2` active joins | Once the 1-hour deadline passes, anyone can call `execute(bucketId)` if `>= 2` joins exist (honestly smaller crowd). |
| Deadline with `< 2` joins | `1` join | Batch cannot execute; anyone can call `cancelExpiredBatch(bucketId)` (or the participant calls `reclaim(bucketId, batchId)` directly, or a new `join` auto-cancels it) and the participant reclaims their encrypted `cUSDC`. |
| `MAX_SLOTS_PER_BATCH` | `16` active slots | Caps per-batch slot count so `execute` and `finalize` always stay safely within block gas and FHE HCU limits. |
| Duplicate joiners | Rejected (`DuplicateJoiner`) | At most one active slot per `joiner` per `(bucketId, batchId)`. A user may still join different buckets concurrently. |

---

## 2. Invalid-Join Safety Under ERC-7984 & FHE

### The Hazard
OpenZeppelin `ERC7984.confidentialTransferFrom` **never reverts on insufficient balance**—it silently transfers encrypted `0`. A naive batcher that pays `DENOM` to every address that called `join` would let an underfunded attacker drain honest participants' unwrapped USDC.

### How `FixedExitBatcher` Prevents Theft
1. **Operator check**: Calling `join` without first calling `cToken.setOperator(address(batcher), until)` reverts immediately with `ERC7984UnauthorizedSpender` and creates no slot.
2. **Pull & FHE validation**:
   - Pulls `pulled = cToken.confidentialTransferFrom(msg.sender, address(this), requested)`.
   - Evaluates `valid = FHE.eq(pulled, FHE.asEuint64(denom))`.
   - Splits via `FHE.select`:
     - `accepted = FHE.select(valid, pulled, 0)`
     - `refund   = FHE.select(valid, 0, pulled)`
3. **Immediate encrypted refund**: Always transfers `refund` back to `msg.sender` via `cToken.confidentialTransfer`. Valid joins receive encrypted `0`; wrong-amount joins (e.g. sending 25 or 250 cUSDC into the 100 bucket) immediately get their full encrypted amount returned; underfunded joins keep their original balance.
4. **Validated aggregate only**: Only `accepted` is added to `batch.validTotal`.
5. **Cryptographic settlement (`execute` -> `finalize`)**:
   - `execute(bucketId)` calls `cToken.unwrap(address(this), address(this), batch.validTotal)`, marks every slot's `valid` flag publicly decryptable (`FHE.makePubliclyDecryptable`), and immediately increments `currentBatchId[bucketId]` so the next batch opens without waiting for finalization.
   - `finalize(bucketId, batchId, cleartextTotal, unwrapDecryptionProof, slotValids, validityDecryptionProof)`:
     1. Verifies the Zama KMS public decryption proof for all `slotValids` handles in exact slot order (`FHE.checkSignatures`).
     2. Counts `validCount` and enforces `cleartextTotal == validCount * denom` (`AccountingMismatch` otherwise).
     3. Marks `batch.state = Finalized` before external calls (CEI + `nonReentrant`).
     4. Calls `cToken.finalizeUnwrap(unwrapRequestId, cleartextTotal, unwrapDecryptionProof)` and verifies received underlying balance `>= validCount * denom * wrapperRate`. (If a third party already called `cToken.finalizeUnwrap` directly on `cToken`, `finalize` detects `cToken.unwrapRequester(requestId) == address(0)`, verifies the KMS signature for `unwrapRequestId` directly via `FHE.checkSignatures`, checks contract balance, and still pays every valid recipient—so third-party pre-finalization can never brick a batch.)
     5. Sends `denom * wrapperRate` underlying USDC strictly to each slot with `slotValids[i] == true`. Invalid slots receive `0`.

---

## 3. Escape Hatches & Stuck-Batch Honesty

- **Before `execute`**: Any joiner may call `leave(bucketId)` at any time while the batch is `Open`. Their encrypted `accepted` amount is subtracted from `batch.validTotal`, their slot is removed via swap-and-pop (preventing join/leave array bloat), and their encrypted `cUSDC` is immediately returned.
- **Expired solo batch (`< 2` joins)**: After 1 hour, `cancelExpiredBatch(bucketId)` (permissionless), `reclaim(bucketId, batchId)`, or a new user calling `join` transitions the stale batch to `Cancelled` and rolls `currentBatchId[bucketId]` forward. The stranded joiner calls `reclaim(bucketId, batchId)` to pull back their encrypted `cUSDC` (protected against double-reclaim via `slot.reclaimed`).
- **After `execute` (honest ERC-7984 wrapper constraint)**: Once `execute` calls `cToken.unwrap`, the wrapper contract **burns** the confidential `cUSDC` immediately. In OpenZeppelin `ERC7984ERC20Wrapper`, there is no `cancelUnwrap` or remint function—the underlying `USDC` held inside `cToken` can **only** be released by calling `finalizeUnwrap` with a valid Zama KMS public decryption proof. Because of this:
  - `FixedExitBatcher` cannot refund `cUSDC` after `execute` if KMS proofs are temporarily unavailable.
  - Instead, `execute` immediately rolls over `currentBatchId[bucketId]` so a pending batch never blocks new batches, and `finalize` is **completely permissionless with no expiry**—any participant, relayer, or third party can submit the KMS proofs whenever KMS/relayer service resumes (hours, days, or weeks later) and every valid `exitRecipient` receives their exact `USDC`.

### Finish Flow in the `/batch` UI

When `NEXT_PUBLIC_FIXED_EXIT_BATCHER_ADDRESS` is configured, `/batch` supports the complete permissionless lifecycle across page reloads:

1. **Start batch (`execute`)**: Enabled on the current open batch once `canExecuteNow` is true (4 joins, or 1 hour with 2+ joins). Starting a batch moves it to `Executing` and immediately opens the next batch ID.
2. **Batches waiting to finish payout (`finalize`)**: On load and after every action, `/batch` scans recent batch IDs across all three buckets (`$10`, `$100`, `$500`) via `getBatchSummary` and lists every batch still in `Executing` state.
3. **Finish batch & pay out**: With a wallet connected on BSC Testnet, clicking **Finish batch & pay out** reads the batch summary and slots (`web/src/lib/batchFinalize.ts`), fetches Zama's public decryption proofs for `[unwrapRequestId]` and the ordered slot `valid` handles via `sdk.decryption.decryptPublicValues`, and submits `finalize(...)`. On confirmation, the UI shows the BscScan link and the valid exit addresses that received the fixed USDC payout. If someone else finalized it first, the UI reports that plainly and refreshes; if Zama's public decryption service is slow or temporarily unavailable, the UI prompts the user to retry later (there is no expiry).
4. **Cancel & reclaim**: If an open batch expires with `< 2` joins, anyone can click **Cancel expired batch**, and `/batch` scans recent cancelled batches so a connected joiner can reclaim their encrypted `cUSDC`.

---

## 4. Honest Privacy Properties & FHE Limits

What `FixedExitBatcher` **does** protect:
- **Amount matching**: All valid participants in a bucket withdraw the exact same public denomination (`$10`, `$100`, or `$500`), breaking unique-amount correlation (`$374.12` in -> `$374.12` out).
- **Zero confidential balance leaks in events**: `FixedExitBatcher` events emit only `bucketId`, `batchId`, addresses, slot counts, deadlines, and the opaque `unwrapRequestId` handle—never confidential balances or private transfer amounts.
- **Fresh exit address**: Joiners may specify a fresh `exitRecipient` address distinct from their joining wallet.

What remains **public or limited** (be honest with users):
- **Joining addresses are public**: Anyone reading `BatchJoined` logs sees which wallet entered a batch.
- **Exit addresses and fixed payouts are public**: Underlying ERC-20 `Transfer` logs show every valid `exitRecipient` receiving the fixed bucket amount at finalization.
- **Crowd size depends on real participants**: Anonymity only exists when other independent, valid users are in the same batch. A 2-person deadline batch offers at most a 1-in-2 crowd; a batch where you are the only real user offers no crowd anonymity.
- **Invalid-join count padding**: Because slot validity is encrypted while the batch is open, `FixedExitBatcher` counts all active joins toward `BATCH_THRESHOLD`. An adversary can pad a batch with underfunded/invalid joins to trigger `execute` early (shrinking the real crowd size for honest participants in that batch), though they **cannot** steal any funds and receive `0` USDC on finalize.
- **Validity becomes public at `execute`**: Marking `slot.valid` publicly decryptable reveals at finalization which joiners submitted valid vs. invalid deposits (valid deposits are indistinguishable from each other inside the batch).
- **Network/IP & timing**: Wallet RPC providers still see broadcast IP addresses unless the user uses a VPN/private RPC, and re-combining fresh exit addresses later can re-link funds.

---

## 5. Measured Gas & HCU (Local Mocked fhEVM)

Measured in `test/FixedExitBatcher.test.ts` (`solc 0.8.27`, optimizer 200 runs, EVM `cancun`).
Zama fhEVM v0.14 limits: `globalHCU <= 20,000,000`, `maxHCUDepth <= 5,000,000`.

| Operation | Gas Used | `globalHCU` | `maxHCUDepth` | % Global HCU | % Depth HCU |
|---|---:|---:|---:|---:|---:|
| `join` (first in batch) | `2,135,630` | `1,402,160` | `751,000` | 7.01% | 15.02% |
| `join` (subsequent) | `2,150,622` | `1,564,128` | `751,000` | 7.82% | 15.02% |
| `leave` (open batch) | `824,967` | `748,032` | `369,000` | 3.74% | 7.38% |
| `execute` (4 slots) | `850,175` | `586,032` | `369,000` | 2.93% | 7.38% |
| `finalize` (4 valid slots) | `630,063` | `0` | `0` | 0.00% | 0.00% |
| `cancelExpiredBatch` | `56,133` | `0` | `0` | 0.00% | 0.00% |
| `reclaim` (cancelled batch) | `694,176` | `586,032` | `369,000` | 2.93% | 7.38% |

---

## 6. Deployment Estimate (BSC Testnet, Read-Only `eth_estimateGas`)

Estimated live against BSC Testnet (`chainId 97`) `cUSDCMock` (`0xbD875FBC6048461f703691793049Da082CeF9e78`, `underlying = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, `rate = 1`, `decimals = 6`) via `scripts/deployBatcher.ts` without signing or broadcasting any transaction:

| Metric | Value |
|---|---|
| Runtime bytecode size | `13,394 / 24,576` bytes (54.5% of EIP-170 limit) |
| Initcode size | `14,698` bytes |
| Estimated deploy gas (`eth_estimateGas`) | `3,709,068` gas |
| Estimated cost @ `0.2 gwei` | `0.0007418136 tBNB` (`741,813,600,000,000 wei`) |
| Estimated cost @ live `0.1 gwei` | `0.0003709068 tBNB` |

---

## 7. Deployment Record (BSC Testnet)

| Item | Value |
|---|---|
| Address | `0xb8e9a2464a90de8a2396998e3720cdbb56a33da8` |
| Deploy tx | `0x96d3af65ea778573224152d88b3375afb44b416cff3f343a150be29a9c94964c` |
| Block | `150578248` |
| Gas used | `3,065,394` (legacy, `0.2 gwei`) |
| Deploy fee | `0.0006130788 tBNB` |
| Sourcify | `exact_match` (creation and runtime) |
| Manifest | `deployments/fixedExitBatcher.json` |

Live smoke test on BSC Testnet: the deployer wrapped 10 USDC, joined the $10 bucket (participant count went to 1), and left (count back to 0, no active slot). This was repeated once. All joins and leaves succeeded. A 4-person batch was not run live, and no batch has been started or paid out on BSC Testnet yet.

## 8. How to Deploy (reference)

1. **Dry-run / re-estimate gas (no private key needed, broadcasts nothing):**
   ```bash
   npx hardhat compile
   npx hardhat run scripts/deployBatcher.ts --network bscTestnet
   ```
2. **Broadcast deployment to BSC Testnet** (requires funded `DEPLOYER_PRIVATE_KEY` and explicit `BATCHER_BROADCAST=1` opt-in):
   ```bash
   BATCHER_BROADCAST=1 npx hardhat run scripts/deployBatcher.ts --network bscTestnet
   ```
3. **Enable live mode in the web app**: Set the deployed address in `web/.env.local` (or Vercel environment variables):
   ```bash
   NEXT_PUBLIC_FIXED_EXIT_BATCHER_ADDRESS=0x...
   ```
   Once configured and rebuilt, `/batch` automatically switches from preview mode to live BSC Testnet reads and actions.
