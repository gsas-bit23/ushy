'use client';

import { motion } from 'motion/react';

export interface GasChartRow {
  step: string;
  gasUsed: number;
  plaintextAmountLeaked: boolean;
}

export interface SameRungProofComparison {
  rung: number;
  coldTrueGas: number;
  coldFalseGas: number;
  coldDeltaTrueMinusFalse: number;
}

interface GasComparisonChartProps {
  rows: GasChartRow[];
  sameRungComparison: SameRungProofComparison | null;
}

const SAME_RUNG_TRUE_STEP = 'BalanceProofDesk.proveBalance (controlled true, rung 3, cold)';
const SAME_RUNG_FALSE_STEP = 'BalanceProofDesk.proveBalance (controlled false, rung 3, cold)';

export function GasComparisonChart({ rows, sameRungComparison }: GasComparisonChartProps) {
  if (rows.length === 0) return null;

  const maxGas = Math.max(...rows.map((r) => r.gasUsed), 1);

  const trueRow = rows.find((r) => r.step === SAME_RUNG_TRUE_STEP);
  const falseRow = rows.find((r) => r.step === SAME_RUNG_FALSE_STEP);
  const showSameRungHighlight = Boolean(sameRungComparison && trueRow && falseRow);

  const pairMaxGas = showSameRungHighlight
    ? Math.max(sameRungComparison!.coldTrueGas, sameRungComparison!.coldFalseGas, 1)
    : 1;

  return (
    <div className="space-y-4">
      {/* Main horizontal bar comparison across all measured BSC Testnet operations */}
      <div className="rounded-2xl border border-border-soft bg-canvas p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
              Gas Used per Operation (Live BSC Testnet)
            </h3>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Measured directly from mined chain 97 receipts. Bar length is proportional to exact gas used.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-ink/60" />
              <span>Public amount</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-sage" />
              <span>Confidential</span>
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {rows.map((row, idx) => {
            const ratio = Math.max(row.gasUsed / maxGas, 0.015);
            const isProofPair = row.step === SAME_RUNG_TRUE_STEP || row.step === SAME_RUNG_FALSE_STEP;

            return (
              <div key={row.step} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3 text-[11px]">
                  <span
                    className={`min-w-0 truncate ${
                      isProofPair ? 'font-semibold text-sage-dark' : 'font-medium text-ink'
                    }`}
                  >
                    {row.step}
                  </span>
                  <span className="shrink-0 font-mono text-ink-muted">
                    {row.gasUsed.toLocaleString('en-US')} gas
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <motion.div
                    className={`h-full w-full origin-left rounded-full ${
                      row.plaintextAmountLeaked
                        ? 'bg-amber-ink/65'
                        : isProofPair
                          ? 'bg-sage-dark'
                          : 'bg-sage/85'
                    }`}
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: ratio }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{
                      duration: 0.65,
                      delay: idx * 0.035,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Highlighted same-rung Balance Proof comparison (controlled true vs false) */}
      {showSameRungHighlight && sameRungComparison && trueRow && falseRow && (
        <div className="rounded-2xl border border-sage/30 bg-sage-soft/50 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-dark">
                Same-Rung Balance Proof Pair (Rung {sameRungComparison.rung}, Cold)
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Comparing controlled true vs controlled false on the same threshold rung — equal gas reveals no bit.
              </p>
            </div>
            <span className="rounded-full border border-sage/25 bg-surface px-3 py-1 font-mono text-xs font-semibold text-sage-dark">
              Difference: {sameRungComparison.coldDeltaTrueMinusFalse.toLocaleString('en-US')} gas
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {[
              { label: trueRow.step, gas: sameRungComparison.coldTrueGas, tag: 'Controlled true' },
              { label: falseRow.step, gas: sameRungComparison.coldFalseGas, tag: 'Controlled false' },
            ].map((item, idx) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-ink">
                    {item.label}
                  </span>
                  <span className="font-mono font-semibold text-sage-dark">
                    {item.gas.toLocaleString('en-US')} gas
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-surface">
                  <motion.div
                    className="h-full w-full origin-left rounded-full bg-sage"
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: item.gas / pairMaxGas }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{
                      duration: 0.7,
                      delay: 0.1 + idx * 0.12,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
