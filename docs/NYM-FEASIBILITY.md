# Nym mixnet (`@nymproject/mix-fetch`) — feasibility and integration

## Summary

`@nymproject/mix-fetch` **3.1.2** (published 2026-12-14, maintained) works from a browser and can reach Ushy's live endpoints. It is integrated as an **opt-in "Hide IP (Nym mixnet)" switch, default OFF**, on app pages.

## What was tested (Dec 25 2026)

| Test | Result |
|---|---|
| Node 24 standalone, attempt 1 | Tunnel set up, but every request failed: `operation timed out`, then `ExitSilent` (exit sent nothing back) |
| Node 24 standalone, attempts 2 and 3 | `example.com` 200; BSC Testnet RPC 200 (`0x61`); Zama `relayer.testnet.zama.org/v2/keyurl` 200; `ushy-six.vercel.app/api/claim-relay` 200. One RPC call to `data-seed-prebsc-1-s1.bnbchain.org:8545` timed out on attempt 2 and succeeded on attempt 3 |
| Headless Chrome 157, standalone bundle (esbuild, target chrome106) | Setup 7.2s; all five endpoints 200; per-request 4.5–9.7s |
| Chromium 106.0.5249.0, standalone bundle | Setup 11.4s; all five endpoints 200; per-request 5.0–9.2s |
| Next.js production build, switch ON, Chrome 157 | Connected in 24.9s including test request; test request 11.5s; RPC read 200; Zama keyurl 200; no direct browser requests to RPC/Zama/API while ON; setting survives reload; OFF restores direct |
| Next.js production build, switch ON, Chromium 106 | Connected in 36.5s; test request 12.8s; RPC read 200; Zama keyurl 200; no direct requests while ON |

No SharedArrayBuffer / COOP / COEP headers were needed. The mixnet chunk is about 18 MB uncompressed and is loaded only when the switch is turned on (it is not in the initial page scripts).

The local `/api/claim-relay` check failed with `IO error: connect attempt timed out` because the local test server is `localhost`, which a Nym exit node cannot reach. The public production URL `https://ushy-six.vercel.app/api/claim-relay` returned 200 through the mixnet in the standalone browser tests.

## How the integration behaves

- Default OFF. The choice is saved in `localStorage` and restored on reload.
- When ON, `window.fetch` routes only these requests through the mixnet: BSC Testnet RPC hosts, `relayer.testnet.zama.org`, and same-origin `/api/*`.
- While connecting, or if the connection fails, those requests **fail** instead of falling back to a direct connection. The switch shows "Could not connect. Requests are paused, not sent directly." with a Try again button.
- Turning the switch ON runs a real test request (BSC Testnet `eth_chainId`) through the mixnet and shows its measured time.

## Honest limits

- The wallet extension sends transactions and signatures over its own network connection. The switch does not hide the IP of wallet-broadcast transactions.
- Other requests (page assets, images, wallet connector traffic) are not routed.
- Mixnet requests are slower (several seconds each), and the first connection occasionally fails and needs a retry.
- Nym exit nodes see the destination and plaintext of non-HTTPS traffic; HTTPS stays encrypted end to end.
