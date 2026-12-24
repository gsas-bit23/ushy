export const SOURCIFY_POCKET_ROUTER_URL =
  'https://sourcify.dev/server/repo-ui/97/0x74989BF4e70f4886EeeaeD0a1d52cB698248b498';

export const SOURCIFY_PROOF_DESK_URL =
  'https://sourcify.dev/server/repo-ui/97/0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639';

export const GITHUB_REPO_URL = 'https://github.com/gsas-bit23/ushy';

export interface AuditBarItem {
  id: string;
  label: string;
  gasUsed: number;
  plaintextAmountLeaked: boolean;
  tag?: string;
}

export interface LandingBenchmarkSummary {
  totalBenchmarkTransactions: number;
  confidentialTxsWithPlaintextAmountLeak: number;
  sameRungColdTrueGas: number;
  sameRungColdFalseGas: number;
  sameRungDeltaGas: number;
  approxConfirmSec: number;
  confirmRangeLabel: string;
  auditBars: AuditBarItem[];
}

/**
 * Exact verified figures from web/public/benchmarks/latest-bsc-testnet.json (chain 97).
 * Used as immediate initial values while client fetch confirms the live JSON file.
 */
export const VERIFIED_FALLBACK_BENCHMARK: LandingBenchmarkSummary = {
  totalBenchmarkTransactions: 13,
  confidentialTxsWithPlaintextAmountLeak: 0,
  sameRungColdTrueGas: 460752,
  sameRungColdFalseGas: 460752,
  sameRungDeltaGas: 0,
  approxConfirmSec: 4.1,
  confirmRangeLabel: '4.07–4.19 s',
  auditBars: [
    {
      id: 'erc20',
      label: 'Public ERC-20 transfer',
      gasUsed: 52153,
      plaintextAmountLeaked: true,
      tag: 'Leaks amount',
    },
    {
      id: 'proof-true',
      label: 'Balance proof (true, $1,000)',
      gasUsed: 460752,
      plaintextAmountLeaked: false,
      tag: '0 gas delta',
    },
    {
      id: 'proof-false',
      label: 'Balance proof (false, $1,000)',
      gasUsed: 460752,
      plaintextAmountLeaked: false,
      tag: '0 gas delta',
    },
    {
      id: 'open-link',
      label: 'Open claim link (create)',
      gasUsed: 664861,
      plaintextAmountLeaked: false,
    },
    {
      id: 'private-send',
      label: 'Private send',
      gasUsed: 836107,
      plaintextAmountLeaked: false,
    },
    {
      id: 'decoy-send',
      label: 'Decoy send (3 identical legs)',
      gasUsed: 1904390,
      plaintextAmountLeaked: false,
    },
  ],
};

interface RawBenchmarkJson {
  summary?: {
    totalBenchmarkTransactions?: number;
    confidentialTxsWithPlaintextAmountLeak?: number;
  };
  sideChannelChecks?: {
    proveBalance?: {
      controlledSameRungComparison?: {
        coldTrueGas?: number;
        coldFalseGas?: number;
        coldDeltaTrueMinusFalse?: number;
      };
    };
  };
  transactions?: Array<{
    step: string;
    gasUsed: number;
    timing?: { submitToMinedMs?: number | null };
    exposure?: { plaintextAmountLeaked?: boolean };
  }>;
}

export function parseLandingBenchmark(raw: RawBenchmarkJson): LandingBenchmarkSummary {
  const txs = raw.transactions ?? [];
  const findTx = (substr: string) => txs.find((t) => t.step.includes(substr));

  const erc20 = findTx('USDCMock.transfer');
  const proofTrue = findTx('controlled true, rung 3, cold');
  const proofFalse = findTx('controlled false, rung 3, cold');
  const openLink = findTx('createOpenClaimLink');
  const privateSend = findTx('PocketRouter.sendPrivate');
  const decoySend = findTx('PocketRouter.sendWithDecoys');

  const submitMsList = txs
    .map((t) => t.timing?.submitToMinedMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  const minSec = submitMsList.length ? Math.min(...submitMsList) / 1000 : 4.07;
  const maxSec = submitMsList.length ? Math.max(...submitMsList) / 1000 : 4.19;
  const avgSec = submitMsList.length
    ? submitMsList.reduce((acc, v) => acc + v, 0) / submitMsList.length / 1000
    : 4.1;

  const comp = raw.sideChannelChecks?.proveBalance?.controlledSameRungComparison;

  const auditBars: AuditBarItem[] = [
    {
      id: 'erc20',
      label: 'Public ERC-20 transfer',
      gasUsed: erc20?.gasUsed ?? 52153,
      plaintextAmountLeaked: erc20?.exposure?.plaintextAmountLeaked ?? true,
      tag: 'Leaks amount',
    },
    {
      id: 'proof-true',
      label: 'Balance proof (true, $1,000)',
      gasUsed: proofTrue?.gasUsed ?? comp?.coldTrueGas ?? 460752,
      plaintextAmountLeaked: proofTrue?.exposure?.plaintextAmountLeaked ?? false,
      tag: '0 gas delta',
    },
    {
      id: 'proof-false',
      label: 'Balance proof (false, $1,000)',
      gasUsed: proofFalse?.gasUsed ?? comp?.coldFalseGas ?? 460752,
      plaintextAmountLeaked: proofFalse?.exposure?.plaintextAmountLeaked ?? false,
      tag: '0 gas delta',
    },
    {
      id: 'open-link',
      label: 'Open claim link (create)',
      gasUsed: openLink?.gasUsed ?? 664861,
      plaintextAmountLeaked: openLink?.exposure?.plaintextAmountLeaked ?? false,
    },
    {
      id: 'private-send',
      label: 'Private send',
      gasUsed: privateSend?.gasUsed ?? 836107,
      plaintextAmountLeaked: privateSend?.exposure?.plaintextAmountLeaked ?? false,
    },
    {
      id: 'decoy-send',
      label: 'Decoy send (3 identical legs)',
      gasUsed: decoySend?.gasUsed ?? 1904390,
      plaintextAmountLeaked: decoySend?.exposure?.plaintextAmountLeaked ?? false,
    },
  ];

  return {
    totalBenchmarkTransactions: raw.summary?.totalBenchmarkTransactions ?? 13,
    confidentialTxsWithPlaintextAmountLeak: raw.summary?.confidentialTxsWithPlaintextAmountLeak ?? 0,
    sameRungColdTrueGas: comp?.coldTrueGas ?? 460752,
    sameRungColdFalseGas: comp?.coldFalseGas ?? 460752,
    sameRungDeltaGas: comp?.coldDeltaTrueMinusFalse ?? 0,
    approxConfirmSec: Number(avgSec.toFixed(1)),
    confirmRangeLabel: `${minSec.toFixed(2)}–${maxSec.toFixed(2)} s`,
    auditBars,
  };
}
