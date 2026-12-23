# Ushy — Technical Architecture & Specification

> **Scope:** Local-only development and verification on Hardhat mocked fhEVM (`chainId 31337`) plus a BSC Testnet (`chainId 97`) ready Next.js frontend in `web/`. No testnet deployments or remote pushes have been executed.

---

## 1. System Overview

Ushy ("U + Shy") is a confidential personal account layer on BNB Smart Chain built on **Zama fhEVM (`ZamaBscConfig`)** and **OpenZeppelin ERC-7984** confidential tokens.

| Component | Path | Responsibility |
|---|---|---|
| `PocketRouter` | `contracts/PocketRouter.sol` | Private transfers with persistent receipts, 3-leg decoy sends, recipient-bound claim links, open bearer claim links (ephemeral-key EIP-712), and isolated receipt storage for expiring accountant ACL delegation. |
| `BalanceProofDesk` | `contracts/BalanceProofDesk.sol` | Live-balance 1-bit threshold proofs against a fixed 7-rung public ladder with fresh handle blinding and rolling anti-bisection rate limits. |
| `MockConfidentialToken` | `contracts/mocks/MockConfidentialToken.sol` | Local mocked ERC-7984 token used in unit, leak-scan, and HCU tests. |
| Ushy Web App | `web/` | Mobile-first 3-tab Next.js (App Router + TypeScript + Tailwind CSS) interface using `@zama-fhe/sdk@3.10.0`, `wagmi`, and `viem`. |

---

## 2. Smart Contract Specifications

### 2.1 `PocketRouter` (`contracts/PocketRouter.sol`)
Inherits `ZamaBscConfig`, `EIP712("PocketRouter", "1")`, and `ReentrancyGuard`.

1. **Private Send (`sendPrivate`)**
   - Pulls `FHE.fromExternal(encAmount, inputProof)` via `token.confidentialTransferFrom(msg.sender, to, amount)`.
   - Persists ACL access via `FHE.allowThis(transferred)`, `FHE.allow(transferred, from)`, and `FHE.allow(transferred, to)`.
   - Stores a `Receipt { from, to, euint64 amount, uint64 timestamp, bytes32 memoHash }` and emits `PrivateSent(receiptId, from, to, memoHash)`.
2. **3-Leg Decoy Send (`sendWithDecoys`)**
   - Accepts `address[3]` and `externalEuint64[3]` with one shared `inputProof` (1 real leg + 2 encrypted-zero legs, shuffled client-side).
   - Rejects duplicate, zero, or self recipients. Executes an identical loop and emits identical-shape `PrivateSent` events for all 3 legs plus `DecoyBatchSent(from, receiptIds)`.
3. **Recipient-Bound Claim Links (`createClaimLink`, `claim`, `claimFor`, `reclaimExpired`)**
   - Commits `secretHash = keccak256(abi.encode(secret, intendedRecipient))` on-chain at creation with bounded `ttl <= MAX_LINK_TTL` (90 days).
   - Claiming verifies `secretHash` plus the recipient's EIP-712 signature over `ClaimLink(uint256 linkId,address recipient,bytes32 secret,uint256 nonce,uint64 deadline)` via `ECDSA.tryRecover` (strict low-`s`).
   - Reclaimable solely by `sender` after `expiresAt`.
4. **Open Bearer Claim Links (`createOpenClaimLink`, `claimOpenLink`, `reclaimExpiredOpenLink`, `getOpenClaimLink`)**
   - **Zero recipient address needed at creation; zero mempool hijacking.**
   - Client generates a fresh ephemeral secp256k1 keypair `(k, claimSigner)` in-browser.
   - On-chain storage:
     ```solidity
     struct OpenClaimLink {
         address sender;
         address claimSigner;
         uint64 expiresAt;
         bool claimed;
         bool reclaimed;
         euint64 amount;
     }
     ```
   - `createOpenClaimLink(claimSigner, encryptedAmount, inputProof, expiresAt)` validates `claimSigner != address(0)` and `block.timestamp < expiresAt <= block.timestamp + MAX_LINK_TTL`, escrows encrypted funds via `confidentialTransferFrom`, persists `FHE.allowThis` and `FHE.allow(..., msg.sender)`, assigns `openLinkId = nextOpenLinkId++`, and emits `OpenClaimLinkCreated(openLinkId, sender, claimSigner, expiresAt)`.
   - Shareable URL places `k` strictly in `#fragment` (`/claim#type=open&id=0&k=0x...`), which browsers never send over HTTP.
   - `claimOpenLink(openLinkId, recipient, deadline, signature)` works for both direct claims (`msg.sender == recipient`) and gasless relayed claims to zero-tBNB wallets (`msg.sender != recipient`). It verifies EIP-712 signature over:
     ```solidity
     OPEN_CLAIM_TYPEHASH = keccak256("OpenClaimLink(uint256 openLinkId,address recipient,uint64 deadline)");
     ```
     via `ECDSA.tryRecover` (strict low-`s` canonical check), marks `link.claimed = true` before external transfer, transfers `link.amount` to `recipient`, records a persistent `Receipt`, and emits `OpenClaimLinkClaimed(openLinkId, recipient, msg.sender, receiptId)`.
   - Because the ephemeral private key signs `recipient` directly and is never posted in calldata, neither a mempool front-runner nor a malicious relayer can substitute `recipient`.
   - `reclaimExpiredOpenLink(openLinkId)` returns escrowed funds exclusively to `link.sender` after `block.timestamp > link.expiresAt` and emits `OpenClaimLinkReclaimed(openLinkId, sender)`.
5. **Scoped Accountant View**
   - Receipt handles live inside `PocketRouter`'s ACL context (`FHE.allowThis(transferred)`).
   - Delegating `ACL.delegateForUserDecryption(accountant, address(router), expirationDate)` grants the accountant temporary decryption access to `PocketRouter` receipts only—never to the user's `cUSDC` token balance handles and never with spending authority.

### 2.2 `BalanceProofDesk` (`contracts/BalanceProofDesk.sol`)
- Fixed 7-rung public ladder (6 decimals): `$100`, `$250`, `$500`, `$1,000`, `$2,500`, `$5,000`, `$10,000`.
- Live handle read from `token.confidentialBalanceOf(msg.sender)` (never caller-supplied); reverts `NotGranted` if uninitialized, ungranted, wrong-token, or stale after balance mutation.
- Blinds `raw = FHE.ge(bal, ladder(rung))` via `answer = (raw ^ mask) ^ mask` where `mask = FHE.randEbool()`.
- Rolling anti-bisection limits: 24-hour per-`(subject, verifier)` cooldown and rolling 24-hour cap of 3 proofs per subject (3-slot ring buffer).

---

## 3. Measured HCU Budgets (Local Mocked Coprocessor, Day 2)

Zama fhEVM v0.14 limits: `globalHCU <= 20,000,000`, `maxHCUDepth <= 5,000,000`.

| Operation | `globalHCU` | `maxHCUDepth` | % of Global Limit | % of Depth Limit |
|---|---:|---:|---:|---:|
| `PocketRouter.sendPrivate` | `586,064` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.sendWithDecoys (3 legs)` | `1,758,160` | `803,000` | 8.79% | 16.06% |
| `PocketRouter.createClaimLink` | `586,064` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.claimFor` | `586,032` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.reclaimExpired` | `586,032` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.createOpenClaimLink` | `586,032` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.claimOpenLink` | `586,032` | `369,000` | 2.93% | 7.38% |
| `PocketRouter.reclaimExpiredOpenLink` | `586,032` | `369,000` | 2.93% | 7.38% |
| `BalanceProofDesk.proveBalance` | `179,000` | `160,000` | 0.90% | 3.20% |

---

## 4. Day 3 Design: `FixedExitBatcher` (Invalid-Join-Safe Pooled Exits)

`FixedExitBatcher` is **intentionally deferred to Day 3** to avoid rushing batch-exit accounting or introducing subtle ERC-7984 underfunded-transfer bugs.

### The Core Hazard in ERC-7984 Batch Unwrapping
In OpenZeppelin ERC-7984, `confidentialTransferFrom(user, batcher, encAmount)` **does not revert** when a user has insufficient balance—it silently transfers encrypted `0`. A naive batcher that assumes every caller who calls `joinBatch` actually deposited `DENOM` and later distributes `DENOM` of unwrapped ERC-20 to every listed joiner would allow an underfunded attacker to drain honest joiners' unwrapped USDC!

### Exact Invalid-Join-Safe Design for Day 3
1. **Fixed Public Denomination & Batch Threshold**:
   - Configure immutable denomination `DENOM` (e.g. `100e6`, `500e6`, or `1_000e6`) and `MIN_PARTICIPANTS` (e.g. `4`).
2. **Pull & Validate Exact Denomination Under FHE (Revert-Free)**:
   - On `joinBatch(externalEuint64 encAmount, bytes calldata inputProof)`:
     ```solidity
     euint64 requested = FHE.fromExternal(encAmount, inputProof);
     FHE.allowTransient(requested, address(cToken));
     euint64 pulled = cToken.confidentialTransferFrom(msg.sender, address(this), requested);

     // Verify the exact denomination actually arrived (defeats underfunded silent-0 and wrong amounts).
     ebool validSlot = FHE.eq(pulled, FHE.asEuint64(DENOM));

     // Revert-free branching via FHE.select:
     euint64 accepted = FHE.select(validSlot, pulled, FHE.asEuint64(0));
     euint64 refund   = FHE.select(validSlot, FHE.asEuint64(0), pulled);
     ```
3. **Clean Refund of Invalid Joins Without Leaking Validity**:
   - Always execute the encrypted refund leg:
     ```solidity
     FHE.allowTransient(refund, address(cToken));
     cToken.confidentialTransfer(msg.sender, refund);
     ```
   - For a valid join (`pulled == DENOM`), `refund` is encrypted `0`. For an overpaid or underpaid non-zero join, the exact `pulled` ciphertext is returned immediately to `msg.sender` in encrypted form.
4. **Sum ONLY Validated Joins for the Batch Unwrap Aggregate**:
   - Persist `validSlot` (with `FHE.allowThis(validSlot)` and `FHE.allow(validSlot, msg.sender)`) on the participant's slot record.
   - Accumulate ONLY `accepted` into the batch's encrypted aggregate:
     ```solidity
     batch.validTotal = FHE.add(batch.validTotal, accepted);
     FHE.allowThis(batch.validTotal);
     ```
5. **Safe Unwrap & Payout Finalization**:
   - When the batch closes (`batch.entries.length >= MIN_PARTICIPANTS` or deadline reached with `>= MIN_PARTICIPANTS`, else everyone recovers their encrypted `accepted`), call `cToken.unwrap(address(this), address(this), batch.validTotal)` and mark each slot's `validSlot` publicly decryptable (or batch-verify decrypted `validSlot[]` alongside the unwrapped `cleartextTotal` using `FHE.checkSignatures`, asserting `validCount * DENOM == cleartextTotal`).
   - Pay out `DENOM` of underlying ERC-20 strictly to slots whose verified `validSlot == true`. Invalid joiners receive `0` underlying ERC-20 and cannot steal from honest participants.
   - If fewer than `MIN_PARTICIPANTS` join before batch expiry, allow each participant to call `reclaimFromCancelledBatch` returning `entry.accepted` in encrypted `cToken` without ever unwrapping.

---

## 5. Frontend Architecture (`web/`)

- **Framework**: Next.js 15 (App Router, TypeScript strict, Tailwind CSS v4).
- **Wallet & Chain**: `wagmi` (`injected()` connector) + `viem` configured for BSC Testnet (`chainId 97`).
- **Zama SDK Integration (`web/src/lib/zama.ts`)**:
  - Uses exact verified exports from `@zama-fhe/sdk@3.10.0`:
    - `@zama-fhe/sdk` (`ZamaSDK`, `indexedDBStorage`, `isEncryptedValueZero`, `ZERO_ENCRYPTED_VALUE`)
    - `@zama-fhe/sdk/viem` (`createConfig`)
    - `@zama-fhe/sdk/web` (`web`)
    - `@zama-fhe/sdk/chains` (`bscTestnet`)
  - Configured for BSC Testnet (`chainId 97`, `relayer.testnet.zama.org`, `USDCMock: 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, `cUSDCMock: 0xbD875FBC6048461f703691793049Da082CeF9e78`, `ACL: 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`).
- **Contract ABIs (`web/src/lib/abis.ts`)**: Exported directly from compiled Hardhat artifacts (`artifacts/contracts/PocketRouter.sol/PocketRouter.json` and `BalanceProofDesk.json`).
- **Zero-Server Secret Handling (`web/src/lib/claimFragment.ts`)**: Claim link ephemeral keys (`#type=open&id=...&k=0x...`) and bound secrets (`#type=bound&id=...&s=0x...`) are generated and parsed strictly inside `#fragment` in the browser; never placed in query strings and never sent to any backend.

---

## 6. Developer Setup (Local Only)

### Contracts & Tests
```bash
npm install
npm run compile
npm test
npx tsc --noEmit
```

### Frontend (`web/`)
```bash
cd web
cp .env.example .env.local   # leave addresses empty until BSC Testnet deployment
npm install
npx tsc --noEmit
npm run build
npm run dev
```
