# Build Notes — `bnb-private-account`

> **Product name:** Ushy (chosen by Mateen, Dec 23 2026). The folder, package (`bnb-private-account`) and contract names stay neutral/working names.

Local-only smart contract build and verification report. No testnet or mainnet transactions were broadcast, no remote repositories were configured or pushed to, and no secrets were accessed or committed.

---

## 1. Pinned Versions

All package versions are exact-pinned in `package.json`:

| Package | Pinned Version | Notes |
|---|---|---|
| `@fhevm/solidity` | `0.14.9` | Includes `ZamaBscConfig` for chains `56` (BSC Mainnet), `97` (BSC Testnet), and `31337` (local). (`0.13.4` lacks chain `97`.) |
| `@openzeppelin/confidential-contracts` | `0.5.3` | Real `ERC7984` / `IERC7984` implementation. Overridden in `package.json` to share `@fhevm/solidity@0.14.9`. |
| `@openzeppelin/contracts` | `5.6.1` | `EIP712`, `ECDSA`, `ReentrancyGuard`. |
| `encrypted-types` | `0.0.4` | Core encrypted handle types. |
| `@fhevm/hardhat-plugin-v3` | `0.14.2` | Local mocked fhEVM coprocessor, ACL (including real delegation), and HCU measurement. |
| `@fhevm/sdk` | `0.14.9` | Paired with `@fhevm/hardhat-plugin-v3` and `@fhevm/solidity@0.14.9`. |
| `hardhat` | `3.20.0` | Hardhat 3 + EDR simulated L1. |
| `@nomicfoundation/hardhat-toolbox-viem` | `5.0.7` | Viem integration and custom-error revert assertions. |
| `viem` | `2.58.15` | EVM client, EIP-712 signing, log decoding. |
| `typescript` | `6.0.3` | Strict type checking (`npx tsc --noEmit` passes with 0 errors). |
| `solc` | `0.8.27` | `optimizer: { enabled: true, runs: 200 }`, `evmVersion: "cancun"`. |

---

## 2. What Was Built

- **`contracts/PocketRouter.sol`** (`ZamaBscConfig`, `EIP712`, `ReentrancyGuard`):
  - Immutable `IERC7984` token configured via constructor.
  - `sendPrivate(to, encAmount, inputProof, memoHash)` with ERC-7984 operator pull, persistent `Receipt` storage, and paginated receipt lookup (`receiptOf`, `receiptCountOf`, `receiptIdsOf`).
  - `sendWithDecoys(recipients[3], encAmounts[3], inputProof)` executing an identical 3-leg transfer + receipt loop under a single input proof, rejecting duplicate/zero/self recipients.
  - `createClaimLink(secretHash, encAmount, inputProof, ttl)`, `claim(linkId, secret, deadline, signature)`, `claimFor(linkId, secret, recipient, deadline, signature)`, and `reclaimExpired(linkId)` with recipient-bound `secretHash`, EIP-712 signatures, nonce replay protection, deadlines, and expiry refunds.
  - Scoped accountant view documented and enabled by storing persistent receipt handles in `PocketRouter` (separating receipt decryption context from the `cUSDC` token balance context).
- **`contracts/BalanceProofDesk.sol`** (`ZamaBscConfig`, `ReentrancyGuard`):
  - Fixed 7-rung public ladder (`100`, `250`, `500`, `1,000`, `2,500`, `5,000`, `10,000` with 6 decimals).
  - `proveBalance(verifier, rung)` reading `token.confidentialBalanceOf(msg.sender)` live, enforcing `FHE.isInitialized(bal) && FHE.isAllowed(bal, address(this))` (`NotGranted` otherwise), blinding `FHE.ge(bal, ladder(rung))` via double XOR with `FHE.randEbool()`, and granting ACL only to `address(this)`, `msg.sender`, and `verifier`.
  - Rolling anti-bisection limits: 24-hour cooldown per `(subject, verifier)` plus a rolling 24-hour cap of 3 proofs per `subject` via a 3-slot timestamp ring buffer.
- **`contracts/mocks/MockConfidentialToken.sol`**: Local-only `ERC7984` + `ZamaBscConfig` mock token used as both `cUSDC` and a secondary `wTOKEN` to verify cross-token handle isolation.
- **`scripts/deploy.ts`**: Supports local chain `31337` (deploys mock token + router + desk; dry-run verified) and BSC Testnet `97` (defaults to Zama `cUSDCMock` `0xbD875FBC6048461f703691793049Da082CeF9e78` or `CUSDC_TOKEN_ADDRESS`). Not executed against testnet.
- **Reports**: Verbatim compiler output in `reports/compile.txt` and verbatim test output in `reports/test.txt`.

---

## 3. Test Summary

All **22 tests pass (0 failing, 0 skipped)** via `npm test` (`hardhat test` + `node:test`), and `npx tsc --noEmit` passes cleanly:

- **`test/PocketRouter.ts` (13 tests)**:
  - Private send happy path, persistent ACL on router/sender/recipient, outsider denial, missing-operator revert (`ERC7984UnauthorizedSpender`), underfunded send records `0`, zero/self rejections.
  - Decoy send delivers real amount to real leg and `0` to both decoy legs, per-leg receipt isolation, identical `PrivateSent` event shapes across all 3 legs, duplicate/zero/self rejections.
  - Claim link create + direct `claim`, wrong secret rejection, mempool front-run defense (attacker with stolen secret + attacker's own signature AND attacker swapping recipient on Bob's signature), replay protection via `claimed` flag + incrementing `claimNonces`, link expiry + sender-only `reclaimExpired`, relayed `claimFor` to a 0-ETH / 0-cUSDC fresh `LocalAccount`, signature deadline expiry, and high-`s` malleable ECDSA signature rejection.
- **`test/BalanceProofDesk.ts` (6 tests)**:
  - True/false proofs including exact boundary equality (`1,000 >= 1,000`), verifier decryption vs outsider & cross-verifier denial, verifier cannot decrypt subject's cUSDC balance.
  - `NotGranted` on uninitialized balance, ungranted balance, wrong-token (`wTOKEN`) granted handle, and stale handle after balance mutation.
  - Out-of-range rung (`BadRung`), zero verifier (`ZeroAddress`), and self-verification (`SelfVerification`).
  - Rolling 1-day per-`(subject, verifier)` cooldown and rolling 24h cap of 3 proofs per subject via `evm_increaseTime`.
  - Fresh blinded ciphertext handles (`p1.answer !== p2.answer`) for identical balance and rung.
- **`test/AccountantAndLeaks.ts` (2 tests)**:
  - Full real ACL delegation lifecycle (`delegateForUserDecryption` / `revokeDelegationForUserDecryption` / `isHandleDelegatedForUserDecryption`): accountant decrypts Alice's outgoing & incoming receipts before expiry, is blocked from Alice's `cUSDC` balance (contract context scoping), cannot spend (`ERC7984UnauthorizedSpender`), loses access after time-travel expiry, and loses access immediately after revocation.
  - Full event leak scanner decoding all `PocketRouter` and `BalanceProofDesk` events against their ABIs and scanning raw `data` and `topics` across router, desk, and token logs to confirm zero cleartext amounts or claim secrets appear anywhere.
- **`test/HcuMeasurements.ts` (1 test)**:
  - Measures `globalHCU` and `maxHCUDepth` via `fhevm.computeTransactionHCU` for every core state-changing operation.

---

## 4. Security Review Notes

1. **`FHE.allowThis` & Transient Handle Persistence**:
   - `ERC7984.confidentialTransferFrom` only grants the calling operator *transient* ACL access (`FHE.allowTransient(transferred, msg.sender)`). Both `PocketRouter._recordReceipt` and `createClaimLink` immediately call `FHE.allowThis(handle)` alongside `FHE.allow(handle, ...)`.
   - Persisting `FHE.allowThis` on receipt handles is also mandatory for Zama ACL delegation (`delegateForUserDecryption(accountant, router, expiry)`), which requires both `delegator` and `contractAddress` to hold persistent permission on the handle.
   - Before every `token.confidentialTransfer*` call passing an `euint64`, `PocketRouter` calls `FHE.allowTransient(handle, address(token))` so the token contract can compute on the ciphertext.
2. **Handle Spoofing & Stale Handles (`BalanceProofDesk`)**:
   - `proveBalance` never accepts an encrypted balance handle as calldata; it always queries `token.confidentialBalanceOf(msg.sender)` from the immutable configured `token`.
   - Wrong-token handles cannot be substituted, and any balance change rotates the ERC-7984 ciphertext handle so prior `ACL.allow` grants automatically fail `FHE.isAllowed(bal, address(this))` with `NotGranted`.
3. **Claim Link Hijack & Signature Security (`PocketRouter`)**:
   - **Important cryptographic finding**: A naive `keccak256(secret)` hashlock combined only with a recipient's EIP-712 signature is still vulnerable to mempool front-running—an attacker who sees `secret` in pending claim calldata can construct and sign a valid EIP-712 message for `recipient = attacker` using the attacker's own private key.
   - **Mitigation implemented**: `createClaimLink` commits to `secretHash = keccak256(abi.encode(secret, intendedRecipient))`, and the EIP-712 `ClaimLink` struct binds `(linkId, recipient, secret, nonce, deadline)`. This keeps the recipient hidden on-chain until claim time while making it impossible for an attacker with a stolen `secret` to redirect funds—even with their own valid signature.
   - **Malleability & Replay**: Signatures are verified via OpenZeppelin `EIP712` + `ECDSA.tryRecover` (enforcing low-`s` canonical signatures and rejecting `address(0)`), with per-recipient `claimNonces`, per-link `claimed` state, and explicit `deadline` checks.
4. **Reentrancy**:
   - All state-changing entrypoints interacting with external contracts (`sendPrivate`, `sendWithDecoys`, `createClaimLink`, `claim`, `claimFor`, `reclaimExpired`, `proveBalance`) inherit OpenZeppelin `ReentrancyGuard` (`nonReentrant`) and follow checks-effects-interactions (e.g., `link.claimed = true` and `claimNonces` increment before `token.confidentialTransfer`; rate-limit ring updated before FHE ops).
5. **Event & Metadata Leaks**:
   - All events in `PocketRouter` and `BalanceProofDesk` emit only IDs, addresses, timestamps, rungs, and opaque `memoHash` values—never plaintext amounts, secrets, `secretHash`, or cleartext proof booleans.
   - `sendWithDecoys` runs an identical loop body and emits identical-shape `PrivateSent` logs for all 3 legs.
   - Underfunded transfers in ERC-7984 silently transfer encrypted `0`; because `PocketRouter` stores the returned `transferred` handle (not the requested handle), a sender cannot fabricate receipts or drain other escrowed links.
6. **HCU Measurements (Local Mocked Coprocessor)**:
   - Zama v0.14 defaults: `globalHCU <= 20,000,000`, `maxHCUDepth <= 5,000,000`.
   - Measured values (all well within limits, `< 17%` of depth cap and `< 9%` of global cap):
     | Operation | `globalHCU` | `maxHCUDepth` |
     |---|---|---|
     | `PocketRouter.sendPrivate` | `586,064` | `369,000` |
     | `PocketRouter.sendWithDecoys (3 legs)` | `1,758,160` | `803,000` |
     | `PocketRouter.createClaimLink` | `586,064` | `369,000` |
     | `PocketRouter.claimFor` | `586,032` | `369,000` |
     | `PocketRouter.reclaimExpired` | `586,032` | `369,000` |
     | `BalanceProofDesk.proveBalance` | `179,000` | `160,000` |

---

## 5. Known Gaps & Future Considerations

- **No live testnet deployment yet (by design)**: Verified solely on local mocked fhEVM (`chainId 31337`). Real BSC Testnet (`chainId 97`) verification will additionally exercise Zama's live KMS gateway sync latency (~10 blocks for delegation propagation), live gas estimation against `cUSDCMock`, and Sourcify/BscScan contract verification.
- **Recipient-known vs bearer claim links**: Binding `intendedRecipient` inside `secretHash` completely prevents single-tx mempool hijacking without extra transactions, at the cost of requiring the sender to know the recipient's address when creating the link. If fully anonymous bearer links (recipient address unknown at creation) are needed later, an ephemeral signing keypair (where the link URL holds an ephemeral private key that signs `(linkId, recipient)` instead of posting a raw secret in calldata) or a 2-tx commit-reveal scheme should be added.
- **Optional public badge (`makePubliclyDecryptable` + `checkSignatures`)**: Intentionally omitted from `BalanceProofDesk` to keep the contract minimal and strictly 1-to-1 private by default.
- **No frontend / relayer service / exit batcher**: Out of scope for this local contract build.
- **Metadata leaks inherent to EVM**: Addresses, timing, wrap/unwrap amounts on ERC-7984 wrappers, and public ladder rungs remain observable on-chain and are documented honestly in `README.md`.
