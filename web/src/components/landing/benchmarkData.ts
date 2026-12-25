import type { GasChartRow, SameRungProofComparison } from '@/components/GasComparisonChart';

export const SOURCIFY_POCKET_ROUTER_URL =
  'https://sourcify.dev/server/repo-ui/97/0x74989BF4e70f4886EeeaeD0a1d52cB698248b498';

export const SOURCIFY_PROOF_DESK_URL =
  'https://sourcify.dev/server/repo-ui/97/0xA10Fdd2EFc21B4AbA2E30013A76EeAa1bE067639';

export const GITHUB_REPO_URL = 'https://github.com/gsas-bit23/ushy';

export interface LandingBenchmarkSummary {
  totalBenchmarkTransactions: number;
  confidentialTxsWithPlaintextAmountLeak: number;
  baselineErc20GasUsed: number;
  sendPrivateGasUsed: number;
  sendPrivateGasRatioVsErc20: number;
  sameRungColdTrueGas: number;
  sameRungColdFalseGas: number;
  sameRungDeltaGas: number;
  medianConfirmSec: number;
  confirmRangeLabel: string;
  gasChartRows: GasChartRow[];
  sameRungComparison: SameRungProofComparison;
}

/**
 * Exact verified figures from web/public/benchmarks/latest-bsc-testnet.json (chain 97).
 * Used as immediate initial values while client fetch confirms the live JSON file.
 */
export const VERIFIED_FALLBACK_BENCHMARK: LandingBenchmarkSummary = {
  totalBenchmarkTransactions: 13,
  confidentialTxsWithPlaintextAmountLeak: 0,
  baselineErc20GasUsed: 52153,
  sendPrivateGasUsed: 836095,
  sendPrivateGasRatioVsErc20: 16.03,
  sameRungColdTrueGas: 460752,
  sameRungColdFalseGas: 460752,
  sameRungDeltaGas: 0,
  medianConfirmSec: 4.1,
  confirmRangeLabel: '4.07–4.17 s',
  sameRungComparison: {
    rung: 3,
    coldTrueGas: 460752,
    coldFalseGas: 460752,
    coldDeltaTrueMinusFalse: 0,
  },
  gasChartRows: [
    { step: 'USDCMock.transfer (baseline)', gasUsed: 52153, plaintextAmountLeaked: true },
    { step: 'PocketRouter.sendPrivate', gasUsed: 836095, plaintextAmountLeaked: false },
    { step: 'PocketRouter.sendWithDecoys (3 legs)', gasUsed: 1904366, plaintextAmountLeaked: false },
    { step: 'PocketRouter.createClaimLink', gasUsed: 688883, plaintextAmountLeaked: false },
    { step: 'PocketRouter.claimFor (relayed)', gasUsed: 652657, plaintextAmountLeaked: false },
    { step: 'PocketRouter.reclaimExpired', gasUsed: 403628, plaintextAmountLeaked: false },
    { step: 'PocketRouter.createOpenClaimLink', gasUsed: 664837, plaintextAmountLeaked: false },
    { step: 'PocketRouter.claimOpenLink (relayed zero-tBNB)', gasUsed: 645756, plaintextAmountLeaked: false },
    { step: 'PocketRouter.reclaimExpiredOpenLink', gasUsed: 401611, plaintextAmountLeaked: false },
    {
      step: 'BalanceProofDesk.proveBalance (controlled true, rung 3, cold)',
      gasUsed: 460752,
      plaintextAmountLeaked: false,
    },
    {
      step: 'BalanceProofDesk.proveBalance (controlled false, rung 3, cold)',
      gasUsed: 460752,
      plaintextAmountLeaked: false,
    },
    { step: 'ACL.delegateForUserDecryption (PocketRouter)', gasUsed: 55667, plaintextAmountLeaked: false },
    { step: 'ACL.revokeDelegationForUserDecryption (PocketRouter)', gasUsed: 37923, plaintextAmountLeaked: false },
  ],
};

interface RawBenchmarkJson {
  summary?: {
    totalBenchmarkTransactions?: number;
    confidentialTxsWithPlaintextAmountLeak?: number;
    baselineErc20GasUsed?: number;
    sendPrivateGasUsed?: number;
    sendPrivateGasRatioVsErc20?: number;
  };
  sideChannelChecks?: {
    proveBalance?: {
      controlledSameRungComparison?: {
        rung?: number;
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

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function parseLandingBenchmark(raw: RawBenchmarkJson): LandingBenchmarkSummary {
  const txs = raw.transactions ?? [];
  const submitMsList = txs
    .map((t) => t.timing?.submitToMinedMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  const minSec = submitMsList.length ? Math.min(...submitMsList) / 1000 : 4.07;
  const maxSec = submitMsList.length ? Math.max(...submitMsList) / 1000 : 4.17;
  const medianSec = submitMsList.length ? computeMedian(submitMsList) / 1000 : 4.1;

  const comp = raw.sideChannelChecks?.proveBalance?.controlledSameRungComparison;
  const coldTrueGas = comp?.coldTrueGas ?? 460752;
  const coldFalseGas = comp?.coldFalseGas ?? 460752;
  const coldDelta = comp?.coldDeltaTrueMinusFalse ?? 0;

  const gasChartRows: GasChartRow[] =
    txs.length > 0
      ? txs.map((t) => ({
          step: t.step,
          gasUsed: t.gasUsed,
          plaintextAmountLeaked: Boolean(t.exposure?.plaintextAmountLeaked),
        }))
      : VERIFIED_FALLBACK_BENCHMARK.gasChartRows;

  return {
    totalBenchmarkTransactions: raw.summary?.totalBenchmarkTransactions ?? txs.length ?? 13,
    confidentialTxsWithPlaintextAmountLeak: raw.summary?.confidentialTxsWithPlaintextAmountLeak ?? 0,
    baselineErc20GasUsed: raw.summary?.baselineErc20GasUsed ?? 52153,
    sendPrivateGasUsed: raw.summary?.sendPrivateGasUsed ?? 836095,
    sendPrivateGasRatioVsErc20: raw.summary?.sendPrivateGasRatioVsErc20 ?? 16.03,
    sameRungColdTrueGas: coldTrueGas,
    sameRungColdFalseGas: coldFalseGas,
    sameRungDeltaGas: coldDelta,
    medianConfirmSec: Number(medianSec.toFixed(1)),
    confirmRangeLabel: `${minSec.toFixed(2)}–${maxSec.toFixed(2)} s`,
    gasChartRows,
    sameRungComparison: {
      rung: comp?.rung ?? 3,
      coldTrueGas,
      coldFalseGas,
      coldDeltaTrueMinusFalse: coldDelta,
    },
  };
}
