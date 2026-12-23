# Ushy (`bnb-private-account`)

> **Product name:** Ushy ("U + Shy"). Quiet, honest confidential accounts on BNB Smart Chain powered by Zama fhEVM (`ZamaBscConfig`, chains `56` / `97` / `31337`).

> **Scope note:** Built and verified strictly locally. No testnet deployment, Vercel deployment, or remote git push has been executed from this workspace.

---

## Repository Structure

- `contracts/PocketRouter.sol` — Private sends with persistent receipts, 3-leg decoy sends, recipient-bound claim links, ephemeral-key **Open Bearer Claim Links**, and isolated receipt storage for expiring accountant ACL delegation.
- `contracts/BalanceProofDesk.sol` — Fixed 7-rung live-balance proofs (`$100` to `$10,000`) with fresh handle blinding and rolling 24h anti-bisection limits.
- `contracts/mocks/MockConfidentialToken.sol` — Local ERC-7984 mock for Hardhat tests.
- `test/` — 28 mocked-fhEVM tests covering `PocketRouter`, `OpenClaimLinks`, `BalanceProofDesk`, accountant ACL delegation, raw-log leak scanning, and HCU budgets.
- `web/` — Mobile-first 3-tab Next.js web app (`Pocket`, `Send`, `Prove`, plus `/claim`, `/leak-check`, and plain-English `/docs` guide) built with `@zama-fhe/sdk@3.10.0`, `wagmi`, `viem`, and Tailwind CSS.
- `docs/TECHNICAL.md` — Full contract specification, HCU table, and Day 3 invalid-join-safe `FixedExitBatcher` design.
- `reports/` — Verbatim compile/test logs (`compile-day2.txt`, `test-day2.txt`) and `BUILD-NOTES.md`.

---

## Quickstart (Local)

### 1. Smart Contracts & Tests
```bash
npm install
npm run compile
npm test
npx tsc --noEmit
```

### 2. Ushy Web App (`web/`)
```bash
cd web
cp .env.example .env.local
npm install
npx tsc --noEmit
npm run build
npm run dev
```

Leave `NEXT_PUBLIC_POCKET_ROUTER_ADDRESS`, `NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS`, and `NEXT_PUBLIC_RELAYER_API_URL` empty in `.env.local` until contracts are deployed to BSC Testnet (`chainId 97`).

---

## Honest Privacy Notes (What Still Stays Visible)

Confidential balances and amounts on fhEVM hide values, not blockchain metadata:

- **Wrap / unwrap amounts**: Moving between public `USDCMock` and private `cUSDCMock` emits public amounts on BscScan.
- **Addresses & timing**: Sender, recipient, decoy, verifier, relayer addresses, and block timestamps are public.
- **Decoy sends**: Obscures which of 3 transfers carried funds, while decoy recipients can still decrypt their own `$0` receipt.
- **Claim links**: Ephemeral keys and secrets stay strictly in `#fragment` (never sent to servers or posted in logs), while link IDs, creator, and claimer addresses become correlatable once claimed.
- **Balance proofs**: Verifier address, chosen threshold rung, and timestamp are public; exact balance and yes/no answer stay encrypted.
- **Accountant view**: Delegation transactions publicly show the accountant address and expiry while granting read-only decryption strictly for `PocketRouter` receipts (never `cUSDC` balance, never spending rights).
- **Single-person exits & RPC IP**: Exiting alone exposes the unwrap amount on your address (pooled `FixedExitBatcher` is designed for Day 3 in `docs/TECHNICAL.md`), and wallet RPC providers can observe broadcast IP addresses.
