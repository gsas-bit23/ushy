# bnb-private-account

> **Product name:** Ushy (chosen by Mateen, Dec 23 2026). The folder, package (`bnb-private-account`) and contract names stay neutral/working names.

Local-only Solidity smart contracts and mocked fhEVM test suite for a personal confidential token account with selective disclosure on BNB Smart Chain (Zama fhEVM `ZamaBscConfig`, chains `56` / `97` / `31337`).

> **Scope note:** This repository is built and verified strictly locally against the mocked fhEVM coprocessor. No testnet or mainnet deployment has been executed from this workspace.

---

## Stack

- **Solidity:** `0.8.27` (`evmVersion: cancun`, optimizer `runs: 200`)
- **Zama fhEVM:** `@fhevm/solidity@0.14.9` (includes `ZamaBscConfig` for BSC Mainnet `56`, BSC Testnet `97`, and local `31337`)
- **Confidential Tokens:** `@openzeppelin/confidential-contracts@0.5.3` (`ERC7984` / `IERC7984`) + `@openzeppelin/contracts@5.6.1` (`EIP712`, `ECDSA`, `ReentrancyGuard`)
- **Tooling:** Hardhat `3.20.0`, `@fhevm/hardhat-plugin-v3@0.14.2`, `@fhevm/sdk@0.14.9`, `viem@2.58.15`

---

## Quickstart (Local)

```bash
npm install
npm run compile
npm test
```

Dry-run the deployment script against the local in-process simulated network:

```bash
npm run deploy:local
```

When preparing a future BSC Testnet (`chainId = 97`) deployment, copy `.env.example` to `.env`, set `BSC_TESTNET_PRIVATE_KEY` (never commit `.env`), and run `npm run deploy:bscTestnet`. On chain `97`, `scripts/deploy.ts` defaults to Zama's cUSDCMock (`0xbD875FBC6048461f703691793049Da082CeF9e78`) unless `CUSDC_TOKEN_ADDRESS` is overridden.

---

## Architecture

### 1. `PocketRouter` (`contracts/PocketRouter.sol`)
Inherits `ZamaBscConfig`, `EIP712`, and `ReentrancyGuard`. Configured with an immutable `IERC7984` token address.

- **Private Send (`sendPrivate`)**: Requires the sender to approve `PocketRouter` via `token.setOperator(router, until)`. Pulls encrypted tokens via `confidentialTransferFrom` and persists a `Receipt { from, to, euint64 amount, uint64 timestamp, bytes32 memoHash }`. Because `ERC7984.confidentialTransferFrom` grants the operator only *transient* access to the returned transferred handle, `PocketRouter` explicitly calls `FHE.allowThis(transferred)`, `FHE.allow(transferred, from)`, and `FHE.allow(transferred, to)`.
- **3-Leg Decoy Send (`sendWithDecoys`)**: Accepts `address[3]` and `externalEuint64[3]` sharing a single `inputProof` (typically 1 real leg + 2 encrypted-zero legs). Executes an identical loop body across all 3 legs and records identical-shape receipts and `PrivateSent` events.
- **Claim Links (`createClaimLink`, `claim`, `claimFor`, `reclaimExpired`)**:
  - Escrows encrypted cUSDC inside `PocketRouter` behind a recipient-bound commitment `secretHash = keccak256(abi.encode(secret, intendedRecipient))` and a bounded `ttl`.
  - Claiming requires BOTH the `secret` AND an EIP-712 signature (`ECDSA.tryRecover` with low-`s` malleability rejection) from `recipient` over `(linkId, recipient, secret, nonce, deadline)`.
  - Binding `intendedRecipient` into `secretHash` keeps the recipient hidden on-chain at creation time while preventing a mempool observer who sees `secret` in claim calldata from redirecting funds even by signing with their own key.
  - `claimFor` allows any third-party relayer to pay gas on behalf of a zero-balance recipient; funds are delivered strictly to the signed `recipient`.
  - Replay protection uses both the per-link `claimed` flag and an incrementing `claimNonces[recipient]`. After `expiresAt`, only the original `sender` can call `reclaimExpired`.
- **Scoped Accountant View**: Because receipts are stored and persistently allowed inside `PocketRouter`, a user can call Zama's ACL `delegateForUserDecryption(accountant, address(router), expirationDate)` (and later `revokeDelegationForUserDecryption`). The accountant can decrypt receipts recorded in `PocketRouter` before expiry, **never** decrypts the user's `cUSDC` balance handles (which live in the token contract's ACL context), and **never** obtains spending rights.

### 2. `BalanceProofDesk` (`contracts/BalanceProofDesk.sol`)
Inherits `ZamaBscConfig` and `ReentrancyGuard`. Configured with the same immutable `IERC7984` token address.

- **Fixed Public Ladder**: 7 rungs (`100`, `250`, `500`, `1,000`, `2,500`, `5,000`, `10,000` units with 6 decimals).
- **Live Handle Enforcement**: `proveBalance(verifier, rung)` always reads `token.confidentialBalanceOf(msg.sender)` directly from the configured token (never accepts a caller-supplied handle) and requires `FHE.isInitialized(bal) && FHE.isAllowed(bal, address(this))`. The user grants access on their current handle via `ACL.allow(currentBalanceHandle, address(desk))`. Because ERC-7984 rotates the balance ciphertext handle on every transfer, stale grants and wrong-token handles automatically revert with `NotGranted`.
- **Fresh Blinding**: Computes `answer = FHE.ge(bal, ladder(rung))` and double-XORs it with `FHE.randEbool()` (`raw ^ mask ^ mask`) so every proof receives a fresh ciphertext handle with isolated ACL permissions (`allowThis`, `allow(..., subject)`, `allow(..., verifier)`).
- **Rolling Anti-Bisection Limits**: Enforces a 24-hour rolling cooldown per `(subject, verifier)` and a rolling 24-hour cap of 3 proofs per `subject` across all verifiers (ring buffer, avoiding calendar-day boundary doubling).

### 3. Local Test Mocks (`contracts/mocks/MockConfidentialToken.sol`)
Real OpenZeppelin `ERC7984` + `ZamaBscConfig` token with an open encrypted `mint` helper used in local tests both as the primary `cUSDC` mock and as a secondary token (`wTOKEN`) to test cross-token handle isolation.

---

## Honest Privacy Notes (What Still Leaks)

Confidential amounts on fhEVM hide balances and transfer values, not blockchain metadata:

- **Addresses and timing are public**: `from`, `to`, relayer addresses, and block timestamps appear in transactions and events.
- **Wrap / unwrap boundaries**: ERC-7984 wrappers (`ERC7984ERC20Wrapper`) emit public amounts when entering or leaving confidential form. Rapid wrap -> send -> unwrap sequences can correlate amounts.
- **Decoy send limitations**: `sendWithDecoys` hides which of 3 visible recipients received the non-zero transfer, provided decoy addresses are plausible real users; decoy recipients can decrypt their own 0-value leg and see they received 0.
- **Claim links**: Once claimed, the link's creator and claimer can be correlated via `linkId` and timestamps. `secret` appears in claim calldata, which is safe against hijacking because `secretHash` commits to `recipient` and the claim is EIP-712 signed (note: this design requires knowing the intended recipient's address at link creation; fully anonymous bearer links would instead use an ephemeral signing keypair or commit-reveal).
- **Balance proofs**: The verifier address, rung threshold, and timestamp are public. Repeated proofs across days can narrow a balance to a ladder band (slowed, not eliminated, by the rolling cooldowns). A proof is a point-in-time snapshot; the subject can move funds immediately afterward.
- **Accountant delegation**: The delegation transaction on Zama's ACL publicly reveals `(delegator, delegate, contractAddress, expirationDate)` and covers only receipts created through `PocketRouter`.
- **Events**: `PocketRouter` and `BalanceProofDesk` events contain only IDs, addresses, timestamps, rungs, and opaque `memoHash` values—never plaintext amounts, secrets, or cleartext proof booleans.
