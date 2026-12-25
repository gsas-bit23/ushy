# Ushy Open Claim-Link Gasless Relay (`/api/claim-relay`)

This document explains how Ushy's built-in free (gasless) claim endpoint works, its security guarantees and honest limitations, and how to configure, fund, test, or disable it.

---

## 1. How It Works (Plain Terms)

When a sender creates an **open payment link**, the browser generates a one-time ephemeral keypair:
- Only the public address (`claimSigner`) is stored on-chain in `PocketRouter` (`0x74989BF4e70f4886EeeaeD0a1d52cB698248b498` on BSC Testnet, chain `97`).
- The ephemeral private key lives strictly inside the URL `#fragment` (which browsers never send to servers).

When the recipient opens `/claim`:
1. The page calls `GET /api/claim-relay` to check whether free gas is currently enabled and funded.
2. If available, the recipient pastes any receiving `0x` address (or taps **Use connected wallet**) — no wallet connection or tBNB is needed.
3. The browser uses the ephemeral key from the `#fragment` to sign an EIP-712 claim approval locally and sends **only** `(openLinkId, recipient, deadline, signature, chainId)` to `POST /api/claim-relay`.
4. The server validates the payload, checks the link state on-chain, simulates `PocketRouter.claimOpenLink(...)` before spending gas, and submits the transaction using a dedicated server-side BSC Testnet wallet that pays the tBNB network fee.
5. Escrowed confidential tokens (`cUSDCMock`) are deposited directly into `recipient`'s private Pocket. If the relay is disabled or out of tBNB, `/claim` automatically defaults to **Claim with your wallet**.

*(Recipient-bound links `#type=bound` are not relayed by `/api/claim-relay` and continue using direct wallet claiming.)*

---

## 2. Contract Signature, Security Properties & Honest Limitations

### On-chain verification
`PocketRouter.claimOpenLink(uint256 openLinkId, address recipient, uint64 deadline, bytes signature)` verifies an EIP-712 signature from the link's `claimSigner` over:

- **Primary type:** `OpenClaimLink(uint256 openLinkId, address recipient, uint64 deadline)`
- **Domain:** `name = "PocketRouter"`, `version = "1"`, `chainId = 97`, `verifyingContract = 0x74989BF4e70f4886EeeaeD0a1d52cB698248b498`

### Security guarantees
- **Recipient binding:** Because `recipient` is signed inside the EIP-712 digest, neither the relay server nor a mempool observer can swap the destination address or redirect funds.
- **No bare secret on the wire:** The ephemeral private key never leaves the browser; the relay only receives the signed `(openLinkId, recipient, deadline, signature)` tuple.
- **Strict router pinning:** The server only calls its configured `PocketRouter` address (never caller-supplied contract addresses).
- **Pre-flight simulation:** The server reads `getOpenClaimLink` and runs `simulateContract` before paying any gas, rejecting unknown, already-claimed, returned, expired, or invalid-signature requests at zero gas cost.

### Honest limitations
- **Bearer-link property:** Anyone who holds the full claim URL `#fragment` holds the ephemeral signing key and can sign a valid claim to any receiving address they choose. That is inherent to any open bearer link — share claim URLs over a private channel.
- **Best-effort rate limiting on serverless:** Rate limits are enforced in memory per Node.js process / serverless instance. Under multi-instance scaling or cold starts, limits are best-effort rather than globally strict.
- **Gas-fee availability:** If the dedicated relayer wallet runs low on tBNB or RPC fees spike above the gas cap (`950,000`), free claiming pauses cleanly and users fall back to claiming with their own wallet.

---

## 3. Environment Variables

Configure these in your hosting environment (e.g. Vercel Project Settings → Environment Variables) or `web/.env.local` for local development. **Never commit `.env` files.**

| Variable | Scope | Required | Description |
|---|---|---|---|
| `CLAIM_RELAYER_PRIVATE_KEY` | **Server-only** (NEVER `NEXT_PUBLIC_*`) | Optional | 32-byte hex private key (with or without `0x`) of a dedicated low-balance BSC Testnet wallet that pays gas for `claimOpenLink`. If omitted or invalid, the relay stays cleanly disabled. |
| `POCKET_ROUTER_ADDRESS` | Server-only | Optional | Overrides the default BSC Testnet `PocketRouter` address (`0x74989BF4e70f4886EeeaeD0a1d52cB698248b498`). |
| `BSC_TESTNET_RPC_URL` | Server-only | Optional | Custom BSC Testnet RPC URL (falls back to `NEXT_PUBLIC_BSC_TESTNET_RPC_URL`, then `https://data-seed-prebsc-1-s1.bnbchain.org:8545`). |

> **Important wallet hygiene:** Always generate a **dedicated, low-balance BSC Testnet wallet** specifically for `CLAIM_RELAYER_PRIVATE_KEY`. **Never** reuse `DEPLOYER_PRIVATE_KEY` or any wallet holding mainnet assets or admin permissions.

---

## 4. Funding Guide (BSC Testnet tBNB)

- **Measured gas (`claimOpenLink`):** `645,756` gas
- **Hard gas cap:** `950,000` gas (`min(ceil(estimate * 1.2), 950_000)` and never below `estimate`)
- **Fee policy:** Legacy transaction (`type: 'legacy'`, no EIP-1559 fields) with `gasPrice = max(networkGasPrice, 0.2 gwei)` because BSC Testnet nodes reject tips below ~`0.1 gwei`.
- **Cost per claim at `0.2 gwei`:** `645,756 × 0.2 gwei ≈ 0.000129 tBNB`
- **Recommended funding:**
  - **`0.01 tBNB`** covers roughly **~75 claims** at `0.2 gwei`.
  - **`0.05 tBNB`** covers roughly **~380 claims** at `0.2 gwei`.
- **Automatic low-balance cutoff:** When the relayer balance falls below `950,000 × effectiveGasPrice` (`0.00019 tBNB` at `0.2 gwei`), `GET /api/claim-relay` reports `available: false` (cached for 15 seconds) and `POST /api/claim-relay` returns `503 RELAY_LOW_BALANCE`, prompting `/claim` to fall back to wallet claiming.
- **Public address check:** Once deployed, `GET /api/claim-relay` returns the public `relayerAddress` (never the key) so you can top it up from the BSC Testnet faucet (`https://www.bnbchain.org/en/testnet-faucet`) or check its balance on BscScan Testnet.

---

## 5. Rate Limits & Abuse Guards

`POST /api/claim-relay` applies the following checks before touching the relayer wallet:
1. **Same-origin check:** If `Origin` or `Referer` is present, its host must match `Host` / `X-Forwarded-Host` (`403` on mismatch).
2. **Strict JSON & size cap:** Requires `Content-Type: application/json`, body limit `2 KB` (`413`), rejects malformed JSON or unexpected fields (`400`).
3. **Strict field validation:** `chainId === 97`, valid `uint256` `openLinkId`, non-zero EVM `recipient`, `uint64` `deadline` strictly in the future and at most 24 hours ahead, and a 64-byte or 65-byte hex `signature`.
4. **In-memory sliding-window rate limits (`429` with `Retry-After`):**
   - **Per IP** (`x-forwarded-for` first IP / `x-real-ip`): `5` requests per `10 minutes`
   - **Per `openLinkId`:** `3` requests per `10 minutes`, counted only after the claim passes on-chain simulation, so junk signatures sent for a public link ID cannot lock that link's free claim
   - **Global burst cap:** `30` requests per `1 minute`
   *(Best-effort per instance on serverless platforms.)*
5. **One claim at a time per link:** while a claim for an `openLinkId` is being submitted and confirmed on this instance, a second request for the same link gets `409 CLAIM_IN_PROGRESS` instead of a duplicate transaction.
6. **Serialized nonce queue:** Concurrent valid claims are queued in-process with monotonic nonce tracking so simultaneous requests do not collide on nonces.

---

## 6. How to Disable Instantly

To turn off free gas claiming immediately:
1. Remove `CLAIM_RELAYER_PRIVATE_KEY` (or leave it empty) in your deployment environment variables.
2. Redeploy.

The API route will immediately return `{ available: false, ... }` on `GET` and `503 RELAY_DISABLED` on `POST`, and `/claim` will automatically default to **Claim with your wallet** with an honest status note.

---

## 7. Local Testing

### Unit tests (offline, no private key or tBNB needed)
```bash
cd web
npm run test:relay
```
This runs `web/tests/claimRelay.test.ts` with a mocked chain client covering disabled mode, body/input validation, origin checks, rate limits, on-chain status codes (`404`/`409`/`410`), simulation reverts (`400`), low-balance checks (`503`), legacy gas-price flooring and gas capping, receipt timeout (`202`), reverted receipts (`409`), and concurrent nonce serialization.

### Local end-to-end test against BSC Testnet (optional)
1. Generate a fresh throwaway testnet wallet and fund it with ~`0.01 tBNB`.
2. Add `CLAIM_RELAYER_PRIVATE_KEY=0x...` to `web/.env.local` (never commit `.env.local`).
3. Run `cd web && npm run dev` and open an open claim link at `http://localhost:3000/claim#type=open&id=...&k=0x...`.
4. Verify `GET http://localhost:3000/api/claim-relay` returns `{ "available": true, "chainId": 97, ... }` and test claiming with no wallet connected.
