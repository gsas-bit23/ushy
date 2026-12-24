'use client';

import { ArrowRight, ArrowUpRight, FileSearch } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { GasComparisonChart } from '@/components/GasComparisonChart';
import {
  SOURCIFY_POCKET_ROUTER_URL,
  SOURCIFY_PROOF_DESK_URL,
  type LandingBenchmarkSummary,
} from './benchmarkData';
import { VaultFieldCanvas } from './VaultFieldCanvas';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export function AuditBand({ data }: { data: LandingBenchmarkSummary }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="border-t border-border-soft bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        {/* Top editorial split: Copy + Interactive Architectural Canvas */}
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.75, ease: EXPO_OUT }}
            className="lg:col-span-5"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
              Honest Exposure Audit
            </p>
            <h2 className="mt-3.5 text-3xl font-semibold tracking-[-0.04em] leading-[1.03] text-[#09090B] sm:text-5xl">
              Verify what hits the chain.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-ink-muted">
              Encrypted computation uses more gas than a plain ERC-20 transfer — we publish every live chain 97
              receipt openly alongside our Sourcify-verified source, with zero synthetic privacy scores.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/leak-check"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#09090B] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1F2227]"
                >
                  <FileSearch className="h-4 w-4 text-[#10B981]" />
                  <span>Open Leak Check</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>

              <a
                href="/benchmarks/latest-bsc-testnet.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-[#FAFAFA] px-5 py-3 text-xs font-medium text-[#09090B] transition-colors hover:border-[#09090B]/25 hover:bg-surface-muted"
              >
                <span>Raw Benchmark JSON</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
              </a>
            </div>
          </motion.div>

          {/* Interactive 2D stacked-thickness architectural canvas */}
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-[28px] border border-border-soft bg-[#F7F8F7]">
              <VaultFieldCanvas className="h-[240px] w-full sm:h-[280px]" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#F7F8F7]/95 via-[#F7F8F7]/60 to-transparent px-5 py-3 text-[11px] text-ink-muted">
                <span className="font-mono">Chain 97 · {data.totalBenchmarkTransactions} audited transactions</span>
                <span className="font-mono text-sage-dark">
                  {data.confidentialTxsWithPlaintextAmountLeak} plaintext leaks
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Real live BSC Testnet GasComparisonChart (all 13 operation bars + 2 controlled same-rung bars = 15 bars) */}
        <div className="mt-12">
          <GasComparisonChart
            rows={data.gasChartRows}
            sameRungComparison={data.sameRungComparison}
          />
        </div>

        {/* Source verification strip */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <p>
            Every bar above is populated directly from{' '}
            <code className="font-mono text-[#09090B]">/benchmarks/latest-bsc-testnet.json</code>.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={SOURCIFY_POCKET_ROUTER_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#09090B] transition-colors hover:text-sage-dark"
            >
              <span>PocketRouter · Sourcify</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
            <a
              href={SOURCIFY_PROOF_DESK_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#09090B] transition-colors hover:text-sage-dark"
            >
              <span>BalanceProofDesk · Sourcify</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
