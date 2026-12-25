import { isAddress, type Address } from 'viem';

export const BSC_TESTNET_CHAIN_ID = 97 as const;
export const ZAMA_RELAYER_URL = 'https://relayer.testnet.zama.org' as const;

export const BSC_TESTNET_RPC_URL =
  process.env.NEXT_PUBLIC_BSC_TESTNET_RPC_URL?.trim() ||
  'https://data-seed-prebsc-1-s1.bnbchain.org:8545';

export const BSCSCAN_TESTNET_URL = 'https://testnet.bscscan.com';
export const BNB_FAUCET_URL = 'https://www.bnbchain.org/en/testnet-faucet';

// Verified Zama fhEVM BSC Testnet (chain 97) contract addresses
export const USDC_MOCK_ADDRESS: Address = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
export const CUSDC_MOCK_ADDRESS: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';
export const ZAMA_ACL_ADDRESS: Address = '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36';

export const USDC_DECIMALS = 6;
export const OPERATOR_FOREVER = 2 ** 48 - 1;

function parseOptionalAddress(raw: string | undefined): Address | null {
  const value = raw?.trim();
  if (!value || !isAddress(value)) return null;
  return value;
}

// Live Ushy contracts on BSC Testnet (chain 97), from public/deployments/bscTestnet.json.
// Used when no NEXT_PUBLIC_* override is set, so hosted builds work without extra configuration.
export const DEPLOYED_POCKET_ROUTER_ADDRESS: Address = '0x74989BF4e70f4886EeeaeD0a1d52cB698248b498';
export const DEPLOYED_BALANCE_PROOF_DESK_ADDRESS: Address = '0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639';

export const POCKET_ROUTER_ADDRESS: Address | null =
  parseOptionalAddress(process.env.NEXT_PUBLIC_POCKET_ROUTER_ADDRESS) ?? DEPLOYED_POCKET_ROUTER_ADDRESS;

export const BALANCE_PROOF_DESK_ADDRESS: Address | null =
  parseOptionalAddress(process.env.NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS) ?? DEPLOYED_BALANCE_PROOF_DESK_ADDRESS;

// FixedExitBatcher is NOT deployed to BSC Testnet yet; stays null unless explicitly configured.
export const FIXED_EXIT_BATCHER_ADDRESS: Address | null = parseOptionalAddress(
  process.env.NEXT_PUBLIC_FIXED_EXIT_BATCHER_ADDRESS,
);

export const BATCH_EXIT_BUCKETS = [
  { id: 0, label: '$10', denomLabel: '10 cUSDC', amount: 10n * 1_000_000n },
  { id: 1, label: '$100', denomLabel: '100 cUSDC', amount: 100n * 1_000_000n },
  { id: 2, label: '$500', denomLabel: '500 cUSDC', amount: 500n * 1_000_000n },
] as const;

export const BATCH_EXIT_THRESHOLD = 4;
export const BATCH_EXIT_MIN_DEADLINE_PARTICIPANTS = 2;
export const BATCH_EXIT_WINDOW_SECONDS = 3_600;

export const RELAYER_API_URL: string | null =
  process.env.NEXT_PUBLIC_RELAYER_API_URL?.trim() || null;

export const PROOF_RUNGS = [
  { index: 0, label: '$100', amount: 100n * 1_000_000n },
  { index: 1, label: '$250', amount: 250n * 1_000_000n },
  { index: 2, label: '$500', amount: 500n * 1_000_000n },
  { index: 3, label: '$1,000', amount: 1_000n * 1_000_000n },
  { index: 4, label: '$2,500', amount: 2_500n * 1_000_000n },
  { index: 5, label: '$5,000', amount: 5_000n * 1_000_000n },
  { index: 6, label: '$10,000', amount: 10_000n * 1_000_000n },
] as const;

export const OPEN_CLAIM_EIP712_TYPES = {
  OpenClaimLink: [
    { name: 'openLinkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const BOUND_CLAIM_EIP712_TYPES = {
  ClaimLink: [
    { name: 'linkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'secret', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;
