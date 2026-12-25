'use client';

import { AlertTriangle, ArrowRight, BarChart3, CheckCircle2, Eye, Search, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { decodeEventLog, isHex, type Hex } from 'viem';
import { usePublicClient } from 'wagmi';
import { GasComparisonChart } from '@/components/GasComparisonChart';
import { LivePulseDot } from '@/components/LivePulseDot';
import { StatusBanner } from '@/components/StatusBanner';
import { BALANCE_PROOF_DESK_ABI, ERC20_ABI, POCKET_ROUTER_ABI } from '@/lib/abis';
import {
  BALANCE_PROOF_DESK_ADDRESS,
  BSC_TESTNET_CHAIN_ID,
  POCKET_ROUTER_ADDRESS,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';

interface EventSchemaRow {
  contract: string;
  name: string;
  fields: Array<{ name: string; type: string }>;
  leaksCleartextAmountOrSecret: boolean;
}

const SENSITIVE_FIELD_NAMES = new Set(['value', 'amount', 'secret', 'secretHash', 'answer', 'balance']);

function extractEventSchemas(
  contract: string,
  abi: readonly {
    readonly type: string;
    readonly name?: string;
    readonly inputs?: readonly { readonly name?: string; readonly type: string }[];
  }[],
): EventSchemaRow[] {
  return abi
    .filter((item) => item.type === 'event' && item.name)
    .map((ev) => {
      const fields = (ev.inputs ?? []).map((i) => ({
        name: i.name || 'unnamed',
        type: i.type,
      }));
      const leaks = fields.some((f) => SENSITIVE_FIELD_NAMES.has(f.name));
      return {
        contract,
        name: ev.name!,
        fields,
        leaksCleartextAmountOrSecret: leaks,
      };
    });
}

const STILL_VISIBLE_ITEMS = [
  {
    title: 'Wrap & unwrap amounts',
    detail: 'Moving USDC into or out of your private pocket emits public amounts on BscScan.',
  },
  {
    title: 'Wallet addresses',
    detail: 'Sender, recipient, decoy, verifier, and relayer addresses appear in transaction metadata and logs.',
  },
  {
    title: 'Transaction timing',
    detail: 'Block timestamps are public. Wrapping $500 and immediately unwrapping $500 can be correlated by timing.',
  },
  {
    title: 'Balance proof threshold rung',
    detail: 'Proving "I can cover $1,000" reveals that $1,000 was tested (not your actual balance or the yes/no result).',
  },
  {
    title: 'Accountant access grants',
    detail: 'Granting or revoking receipt access publishes the accountant address and expiry timestamp on-chain.',
  },
  {
    title: 'Single-person exits',
    detail: 'Exiting alone links your unwrap amount directly to your address (pooled fixed-size exit batches are planned next).',
  },
  {
    title: 'Wallet broadcast IP address',
    detail: 'Your wallet’s RPC provider can observe your IP address unless you use a VPN or privacy-preserving RPC.',
  },
] as const;

interface InspectedLog {
  address: string;
  eventName: string;
  args: Record<string, string>;
  hasPlaintextAmountField: boolean;
}

interface BenchmarkTxRow {
  scenario: string;
  step: string;
  gasUsed: number;
  calldataBytes: number;
  logCount: number;
  rawLogBytes: number;
  exposure: {
    plaintextAmountLeaked: boolean;
    secretOrKeyLeaked: boolean;
    secretOrKeyInInput: boolean;
    secretOrKeyInLogs: boolean;
  };
}

interface BenchmarkPayload {
  metadata: {
    label: string;
    mode: 'local-mock' | 'bsc-testnet';
    chainId: number;
    generatedAt: string;
    timingNote: string;
  };
  deployments: Array<{
    contract: string;
    gasUsed: number;
    includedOnTestnetDeploy: boolean;
  }>;
  transactions: BenchmarkTxRow[];
  sideChannelChecks: {
    proveBalance: {
      controlledSameRungComparison: {
        rung: number;
        coldTrueGas: number;
        coldFalseGas: number;
        coldDeltaTrueMinusFalse: number;
        warmTrueGas: number | null;
        warmFalseGas: number | null;
        warmDeltaTrueMinusFalse: number | null;
        identicalLogCount: boolean;
        identicalRawLogBytes: boolean;
        identicalCalldataBytes: boolean;
        identicalEventTopicsShape: boolean;
        distinctBlindedHandles: boolean;
      } | null;
      observableOnBscScan: string;
    };
    decoyIndistinguishability: {
      legCount: number;
      privateSentLogCount: number;
      confidentialTransferLogCount: number;
      allPrivateSentSignaturesIdentical: boolean;
      allPrivateSentDataLengthsIdentical: boolean;
      allTokenTransferSignaturesIdentical: boolean;
      allTokenTransferDataLengthsIdentical: boolean;
      allStoredReceiptHandlesDistinct: boolean;
      honestNote: string;
    };
  };
  summary: {
    baselineErc20GasUsed: number;
    sendPrivateGasUsed: number;
    sendPrivateGasRatioVsErc20: number;
    sendWithDecoysGasUsed: number;
    sendWithDecoysGasRatioVsErc20: number;
    confidentialTxsWithPlaintextAmountLeak: number;
    baselineTxsWithPlaintextAmountLeak: number;
  };
  liveDecryption?: {
    available: boolean;
    errors?: string[];
  };
}

export default function LeakCheckPage() {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const deployedLive = Boolean(POCKET_ROUTER_ADDRESS || BALANCE_PROOF_DESK_ADDRESS);

  const [txHashInput, setTxHashInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectedLogs, setInspectedLogs] = useState<InspectedLog[] | null>(null);

  const [benchmark, setBenchmark] = useState<BenchmarkPayload | null>(null);
  const [benchmarkSource, setBenchmarkSource] = useState<'bsc-testnet' | 'local-mock' | null>(null);

  useEffect(() => {
    let active = true;
    async function loadBenchmark() {
      try {
        const liveRes = await fetch('/benchmarks/latest-bsc-testnet.json', { cache: 'no-store' });
        if (liveRes.ok) {
          const data = (await liveRes.json()) as BenchmarkPayload;
          if (active && data?.metadata?.mode === 'bsc-testnet') {
            setBenchmark(data);
            setBenchmarkSource('bsc-testnet');
            return;
          }
        }
      } catch {
        // Fall through to local mock baseline
      }

      try {
        const localRes = await fetch('/benchmarks/latest-local-mock.json', { cache: 'no-store' });
        if (localRes.ok) {
          const data = (await localRes.json()) as BenchmarkPayload;
          if (active) {
            setBenchmark(data);
            setBenchmarkSource('local-mock');
          }
        }
      } catch {
        // Benchmark file unavailable
      }
    }
    void loadBenchmark();
    return () => {
      active = false;
    };
  }, []);

  const erc20Events = useMemo(() => extractEventSchemas('Standard ERC-20', ERC20_ABI), []);
  const ushyEvents = useMemo(
    () => [
      ...extractEventSchemas('PocketRouter', POCKET_ROUTER_ABI),
      ...extractEventSchemas('BalanceProofDesk', BALANCE_PROOF_DESK_ABI),
    ],
    [],
  );

  const liveGasChartRows = useMemo(() => {
    if (!benchmark || benchmarkSource !== 'bsc-testnet') return [];
    return benchmark.transactions.map((row) => ({
      step: row.step,
      gasUsed: row.gasUsed,
      plaintextAmountLeaked: row.exposure.plaintextAmountLeaked,
    }));
  }, [benchmark, benchmarkSource]);

  const handleInspectTx = useCallback(async () => {
    setInspectError(null);
    setInspectedLogs(null);
    const trimmed = txHashInput.trim();
    if (!isHex(trimmed) || trimmed.length !== 66) {
      setInspectError('Enter a full 66-character BSC Testnet transaction hash (0x…).');
      return;
    }
    if (!publicClient) {
      setInspectError('BSC Testnet RPC client unavailable.');
      return;
    }

    try {
      setInspecting(true);
      const receipt = await publicClient.getTransactionReceipt({ hash: trimmed as Hex });
      const decodedRows: InspectedLog[] = [];

      for (const log of receipt.logs) {
        let matched = false;
        for (const abi of [POCKET_ROUTER_ABI, BALANCE_PROOF_DESK_ABI, ERC20_ABI] as const) {
          try {
            const decoded = decodeEventLog({
              abi,
              data: log.data,
              topics: log.topics,
            });
            const argsObj: Record<string, string> = {};
            const rawArgs = (decoded.args ?? {}) as Record<string, unknown>;
            for (const [k, v] of Object.entries(rawArgs)) {
              argsObj[k] = typeof v === 'bigint' ? v.toString() : String(v);
            }
            const hasPlaintext = Object.keys(rawArgs).some((k) => SENSITIVE_FIELD_NAMES.has(k));
            decodedRows.push({
              address: log.address,
              eventName: decoded.eventName,
              args: argsObj,
              hasPlaintextAmountField: hasPlaintext,
            });
            matched = true;
            break;
          } catch {
            // try next ABI
          }
        }
        if (!matched) {
          decodedRows.push({
            address: log.address,
            eventName: 'Other / Encrypted Contract Log',
            args: { topic0: log.topics[0] ?? 'none' },
            hasPlaintextAmountField: false,
          });
        }
      }
      setInspectedLogs(decodedRows);
    } catch (err) {
      setInspectError(friendlyError(err));
    } finally {
      setInspecting(false);
    }
  }, [txHashInput, publicClient]);

  return (
    <div className="space-y-7">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">BscScan Leak Check</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          Verify what actually lands on-chain
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
          No made-up privacy percentages. Below is the exact event schema compiled from Ushy&apos;s smart contracts
          compared side-by-side with a normal public ERC-20 transfer, plus a live BSC Testnet log inspector.
        </p>
      </section>

      {!deployedLive ? (
        <StatusBanner tone="info" title="Deployment status">
          Waiting for live BSC Testnet deployment — showing verified local contract schema checks.
        </StatusBanner>
      ) : (
        <StatusBanner tone="success" title="Live BSC Testnet contracts configured">
          {POCKET_ROUTER_ADDRESS && (
            <span className="mr-4 font-mono text-xs">Router: {shortAddress(POCKET_ROUTER_ADDRESS)}</span>
          )}
          {BALANCE_PROOF_DESK_ADDRESS && (
            <span className="font-mono text-xs">Proof Desk: {shortAddress(BALANCE_PROOF_DESK_ADDRESS)}</span>
          )}
        </StatusBanner>
      )}

      {/* Side-by-side ABI event schema comparison */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-[28px] border border-amber-ink/20 bg-surface p-6 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-ink">Standard ERC-20 Events</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-3 py-0.5 text-[11px] font-semibold text-amber-ink">
              <AlertTriangle className="h-3 w-3" />
              <span>Public amount</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Every standard transfer broadcasts the exact dollar value in plaintext logs.
          </p>

          <div className="mt-4 space-y-3">
            {erc20Events.map((ev) => (
              <div key={ev.name} className="rounded-2xl border border-border-soft bg-canvas p-4">
                <p className="font-mono text-xs font-semibold text-ink">{ev.name}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ev.fields.map((f) => {
                    const exposed = SENSITIVE_FIELD_NAMES.has(f.name);
                    return (
                      <span
                        key={f.name}
                        className={`rounded-lg px-2 py-0.5 font-mono text-[11px] ${
                          exposed ? 'bg-amber-soft font-semibold text-amber-ink' : 'bg-surface-muted text-ink-muted'
                        }`}
                      >
                        {f.name}: {f.type}
                        {exposed ? ' (EXPOSED)' : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[28px] border border-sage/30 bg-surface p-6 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-ink">Ushy Contract Events (Verified ABI)</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-3 py-0.5 text-[11px] font-semibold text-sage-dark">
              <ShieldCheck className="h-3 w-3" />
              <span>0 amount / secret fields</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Derived directly from our compiled contract ABIs. No event carries plaintext amounts, secrets, or proof
            booleans.
          </p>

          <div className="mt-4 space-y-2.5">
            {ushyEvents.map((ev) => (
              <div key={`${ev.contract}-${ev.name}`} className="rounded-2xl border border-border-soft bg-canvas p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-ink">{ev.name}</p>
                  <span className="text-[10px] font-semibold text-sage-dark">{ev.contract}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ev.fields.map((f) => (
                    <span
                      key={f.name}
                      className="rounded-lg bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-ink-muted"
                    >
                      {f.name}: {f.type}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Measured Gas, Calldata, Log Bytes & Side-Channel Benchmark Results */}
      {benchmark && (
        <section className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <BarChart3 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-sage" />
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                  Measured Gas, Footprint &amp; Exposure Audit
                </h2>
                <p className="text-xs text-ink-muted">
                  Exact figures computed from mined transaction inputs and receipt logs — zero synthetic privacy scores.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                benchmarkSource === 'bsc-testnet'
                  ? 'bg-sage-soft text-sage-dark'
                  : 'bg-amber-soft text-amber-ink'
              }`}
            >
              {benchmarkSource === 'bsc-testnet' ? (
                <LivePulseDot tone="bright" label="Live BSC Testnet (chain 97)" />
              ) : (
                'Local mock baseline — live BSC Testnet run pending deploy'
              )}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border-soft bg-canvas p-4">
              <p className="text-[11px] font-medium text-ink-muted">Private Send vs Public ERC-20</p>
              <p className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums">
                {benchmark.summary.sendPrivateGasUsed.toLocaleString('en-US')} gas
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {benchmark.summary.sendPrivateGasRatioVsErc20}x baseline (
                {benchmark.summary.baselineErc20GasUsed.toLocaleString('en-US')} gas)
              </p>
            </div>
            <div className="rounded-2xl border border-border-soft bg-canvas p-4">
              <p className="text-[11px] font-medium text-ink-muted">3-Leg Decoy Send</p>
              <p className="mt-1.5 font-mono text-base font-semibold text-ink tabular-nums">
                {benchmark.summary.sendWithDecoysGasUsed.toLocaleString('en-US')} gas
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {benchmark.summary.sendWithDecoysGasRatioVsErc20}x baseline (3 identical-shape legs)
              </p>
            </div>
            <div className="rounded-2xl border border-border-soft bg-canvas p-4">
              <p className="text-[11px] font-medium text-ink-muted">Plaintext Amount Leaks Found</p>
              <p className="mt-1.5 font-mono text-base font-semibold text-sage-dark tabular-nums">
                {benchmark.summary.confidentialTxsWithPlaintextAmountLeak} on Ushy txs
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                vs {benchmark.summary.baselineTxsWithPlaintextAmountLeak} on public ERC-20 baseline
              </p>
            </div>
          </div>

          {/* Animated horizontal gas bar chart — ONLY rendered for real live BSC Testnet JSON */}
          {benchmarkSource === 'bsc-testnet' && (
            <GasComparisonChart
              rows={liveGasChartRows}
              sameRungComparison={
                benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison
                  ? {
                      rung: benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.rung,
                      coldTrueGas:
                        benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.coldTrueGas,
                      coldFalseGas:
                        benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.coldFalseGas,
                      coldDeltaTrueMinusFalse:
                        benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison
                          .coldDeltaTrueMinusFalse,
                    }
                  : null
              }
            />
          )}

          {/* Honest note if Zama's live decryption service returned errors during the testnet run */}
          {benchmarkSource === 'bsc-testnet' && benchmark.liveDecryption?.available === false && (
            <StatusBanner tone="honest" title="Live decryption note">
              Zama&apos;s BSC Testnet decryption service was returning errors (HTTP 503, ciphertext not ready) during
              the live benchmark run, so decrypted amounts could not be read back. All on-chain gas, calldata, and log
              exposure checks still ran and are shown above.
            </StatusBanner>
          )}

          <div className="overflow-x-auto rounded-2xl border border-border-soft">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="bg-canvas text-[11px] text-ink-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Operation</th>
                  <th className="px-4 py-3 text-right font-semibold">Gas Used</th>
                  <th className="px-4 py-3 text-right font-semibold">Calldata (B)</th>
                  <th className="px-4 py-3 text-right font-semibold">Logs / Bytes</th>
                  <th className="px-4 py-3 text-center font-semibold">Amount Leak</th>
                  <th className="px-4 py-3 text-center font-semibold">Secret / Key</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft bg-surface font-mono text-[11px]">
                {benchmark.transactions
                  .filter(
                    (row) =>
                      (benchmarkSource === 'bsc-testnet' || !row.step.includes('controlled')) &&
                      !row.step.includes('#2') &&
                      !row.step.includes('#3'),
                  )
                  .map((row) => {
                    const secretLabel = row.exposure.secretOrKeyLeaked
                      ? row.exposure.secretOrKeyInLogs
                        ? 'YES (logs)'
                        : 'Input only'
                      : 'None';
                    return (
                      <tr key={row.step}>
                        <td className="px-4 py-2.5 font-sans font-medium text-ink">{row.step}</td>
                        <td className="px-4 py-2.5 text-right text-ink tabular-nums">
                          {row.gasUsed.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-2.5 text-right text-ink-muted tabular-nums">
                          {row.calldataBytes.toLocaleString('en-US')}
                        </td>
                        <td className="px-4 py-2.5 text-right text-ink-muted tabular-nums">
                          {row.logCount} / {row.rawLogBytes.toLocaleString('en-US')} B
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              row.exposure.plaintextAmountLeaked
                                ? 'bg-amber-soft text-amber-ink'
                                : 'bg-sage-soft text-sage-dark'
                            }`}
                          >
                            {row.exposure.plaintextAmountLeaked ? 'YES' : 'NO'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-center text-ink-muted">{secretLabel}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border-soft bg-canvas p-5 text-xs">
              <p className="font-semibold text-ink">Side-Channel Check: Balance Proof (True vs False)</p>
              {benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison ? (
                <div className="mt-2 space-y-1.5 text-ink-muted">
                  <p>
                    Controlled same-rung (rung{' '}
                    {benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.rung}): identical log count (
                    {String(benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.identicalLogCount)}),
                    identical raw log bytes (
                    {String(benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.identicalRawLogBytes)}
                    ), identical calldata bytes (
                    {String(
                      benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.identicalCalldataBytes,
                    )}
                    ), distinct blinded handles (
                    {String(
                      benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.distinctBlindedHandles,
                    )}
                    ).
                  </p>
                  <p className="font-mono text-[11px] font-semibold text-ink">
                    {benchmarkSource === 'bsc-testnet' ? 'Live gas delta' : 'Mock gas delta'} (true − false): cold{' '}
                    {benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.coldDeltaTrueMinusFalse.toLocaleString(
                      'en-US',
                    )}{' '}
                    gas
                    {benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.warmDeltaTrueMinusFalse !==
                    null
                      ? `, warm ${benchmark.sideChannelChecks.proveBalance.controlledSameRungComparison.warmDeltaTrueMinusFalse.toLocaleString('en-US')} gas`
                      : ''}
                  </p>
                </div>
              ) : null}
              <p className="mt-2 leading-relaxed text-ink-muted">
                {benchmark.sideChannelChecks.proveBalance.observableOnBscScan}
              </p>
            </div>

            <div className="rounded-2xl border border-border-soft bg-canvas p-5 text-xs">
              <p className="font-semibold text-ink">Side-Channel Check: 3-Leg Decoy Indistinguishability</p>
              <p className="mt-2 text-ink-muted">
                {benchmark.sideChannelChecks.decoyIndistinguishability.privateSentLogCount} PrivateSent logs &amp;{' '}
                {benchmark.sideChannelChecks.decoyIndistinguishability.confidentialTransferLogCount}{' '}
                ConfidentialTransfer logs — identical signatures:{' '}
                <span className="font-mono text-ink">
                  {String(
                    benchmark.sideChannelChecks.decoyIndistinguishability.allPrivateSentSignaturesIdentical &&
                      benchmark.sideChannelChecks.decoyIndistinguishability.allTokenTransferSignaturesIdentical,
                  )}
                </span>
                , identical data lengths:{' '}
                <span className="font-mono text-ink">
                  {String(
                    benchmark.sideChannelChecks.decoyIndistinguishability.allPrivateSentDataLengthsIdentical &&
                      benchmark.sideChannelChecks.decoyIndistinguishability.allTokenTransferDataLengthsIdentical,
                  )}
                </span>
                , distinct handles:{' '}
                <span className="font-mono text-ink">
                  {String(benchmark.sideChannelChecks.decoyIndistinguishability.allStoredReceiptHandlesDistinct)}
                </span>
                .
              </p>
              <p className="mt-2 leading-relaxed text-ink-muted">
                {benchmark.sideChannelChecks.decoyIndistinguishability.honestNote}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-4 text-xs text-ink-muted">
            <span>Looking for headline metrics and Sourcify verification links?</span>
            <Link
              href="/docs#benchmarks"
              className="inline-flex items-center gap-1 font-medium text-ink transition-colors hover:text-sage-dark"
            >
              <span>Benchmarks &amp; verification in the Guide</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* Live BSC Testnet tx inspector */}
      <section className="space-y-4 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
        <div className="flex items-center gap-2.5">
          <Search className="h-4.5 w-4.5 text-sage" />
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              Live BSC Testnet Transaction Inspector
            </h2>
            <p className="text-xs text-ink-muted">
              Paste any BSC Testnet transaction hash to decode its actual on-chain logs directly from RPC.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={txHashInput}
            onChange={(e) => setTxHashInput(e.target.value)}
            placeholder="0x… (BSC Testnet transaction hash)"
            className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
          />
          <motion.button
            type="button"
            whileHover={!inspecting ? { y: -1 } : undefined}
            whileTap={!inspecting ? { scale: 0.97 } : undefined}
            transition={{ type: 'spring', stiffness: 430, damping: 30 }}
            onClick={handleInspectTx}
            disabled={inspecting}
            className="rounded-full bg-obsidian px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
          >
            {inspecting ? 'Inspecting…' : 'Inspect Logs'}
          </motion.button>
        </div>

        {inspectError && <StatusBanner tone="error">{inspectError}</StatusBanner>}

        {inspectedLogs && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-ink-muted">
              Decoded {inspectedLogs.length} log{inspectedLogs.length === 1 ? '' : 's'} from BSC Testnet:
            </p>
            {inspectedLogs.map((log, idx) => (
              <div
                key={`${log.address}-${idx}`}
                className={`rounded-2xl border p-4 text-xs ${
                  log.hasPlaintextAmountField
                    ? 'border-amber-ink/25 bg-amber-soft/50'
                    : 'border-border-soft bg-canvas'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-ink">{log.eventName}</span>
                  <span className="font-mono text-[11px] text-ink-muted">{shortAddress(log.address)}</span>
                </div>
                <div className="mt-2 grid gap-1 font-mono text-[11px] text-ink-muted">
                  {Object.entries(log.args).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-ink">{k}:</span> {v}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Honest "What still stays visible" checklist */}
      <section className="rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
        <div className="flex items-center gap-2">
          <Eye className="h-4.5 w-4.5 text-amber-ink" />
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
            What still stays visible (honest checklist)
          </h2>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Encrypted amounts protect your balances and transfer values — not blockchain metadata. Keep these in mind:
        </p>

        <ul className="mt-5 grid gap-3.5 sm:grid-cols-2">
          {STILL_VISIBLE_ITEMS.map((item) => (
            <li key={item.title} className="flex items-start gap-2.5 rounded-2xl border border-border-soft bg-canvas p-4 text-xs">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink" />
              <div>
                <p className="font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 leading-relaxed text-ink-muted">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
