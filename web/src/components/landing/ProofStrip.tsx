'use client';

import { ArrowUpRight, CheckCircle2, FileJson, Github } from 'lucide-react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  GITHUB_REPO_URL,
  SOURCIFY_POCKET_ROUTER_URL,
  SOURCIFY_PROOF_DESK_URL,
  type LandingBenchmarkSummary,
} from './benchmarkData';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

function CountUpNumber({
  target,
  decimals = 0,
  prefix = '',
  suffix = '',
  active,
}: {
  target: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  active: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (!active || prefersReducedMotion) {
      setDisplay(target);
      return;
    }
    if (target === 0) {
      setDisplay(0);
      return;
    }
    let rafId = 0;
    const duration = 900;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, target, prefersReducedMotion]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString('en-US');

  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function ProofStrip({ data }: { data: LandingBenchmarkSummary }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stripRef, { once: true, amount: 'some' });

  return (
    <section className="border-b border-border-soft bg-white py-16 sm:py-20">
      <div ref={stripRef} className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Measured on live BSC Testnet (chain 97)
          </p>
          <a
            href="/benchmarks/latest-bsc-testnet.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
          >
            <FileJson className="h-3.5 w-3.5 text-sage" />
            <span>Read raw benchmark JSON</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Stat 1 */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            transition={{ duration: 0.7, delay: 0, ease: EXPO_OUT }}
            className="border-t border-border-soft pt-6"
          >
            <p className="text-4xl font-semibold tracking-[-0.04em] text-ink sm:text-5xl">
              <CountUpNumber target={data.confidentialTxsWithPlaintextAmountLeak} active={inView} />
            </p>
            <p className="mt-2.5 text-sm font-semibold text-ink">Plaintext amounts leaked</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Verified across{' '}
              <span className="font-mono font-medium text-ink">
                <CountUpNumber target={data.totalBenchmarkTransactions} active={inView} />
              </span>{' '}
              live BSC Testnet transactions (inputs &amp; receipt logs).
            </p>
          </motion.div>

          {/* Stat 2 */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            transition={{ duration: 0.7, delay: 0.08, ease: EXPO_OUT }}
            className="border-t border-border-soft pt-6"
          >
            <p className="text-4xl font-semibold tracking-[-0.04em] text-ink sm:text-5xl">
              <CountUpNumber target={data.sameRungDeltaGas} suffix=" gas" active={inView} />
            </p>
            <p className="mt-2.5 text-sm font-semibold text-ink">True vs false proof delta</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Same-threshold proof measured dead-equal:{' '}
              <span className="font-mono text-ink">
                {data.sameRungColdTrueGas.toLocaleString('en-US')}
              </span>{' '}
              vs{' '}
              <span className="font-mono text-ink">
                {data.sameRungColdFalseGas.toLocaleString('en-US')}
              </span>{' '}
              gas.
            </p>
          </motion.div>

          {/* Stat 3 */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            transition={{ duration: 0.7, delay: 0.16, ease: EXPO_OUT }}
            className="border-t border-border-soft pt-6"
          >
            <p className="text-4xl font-semibold tracking-[-0.04em] text-ink sm:text-5xl">
              <CountUpNumber
                target={data.approxConfirmSec}
                decimals={1}
                prefix="~"
                suffix=" s"
                active={inView}
              />
            </p>
            <p className="mt-2.5 text-sm font-semibold text-ink">BSC Testnet confirmation</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Measured submit-to-mined window of{' '}
              <span className="font-mono text-ink">{data.confirmRangeLabel}</span> on live chain 97.
            </p>
          </motion.div>

          {/* Stat 4 */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            transition={{ duration: 0.7, delay: 0.24, ease: EXPO_OUT }}
            className="border-t border-border-soft pt-6"
          >
            <p className="font-mono text-3xl font-semibold tracking-[-0.04em] text-sage sm:text-[38px] sm:leading-[1.15]">
              exact_match
            </p>
            <p className="mt-2.5 text-sm font-semibold text-ink">Verified source on Sourcify</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              PocketRouter &amp; BalanceProofDesk bytecode independently verified on chain 97.
            </p>
          </motion.div>
        </div>

        {/* Crisp Verification Links Bar */}
        <div className="mt-10 flex flex-wrap items-center gap-2.5 border-t border-border-soft pt-7 text-xs">
          <span className="mr-1 font-medium text-ink-muted">Verify directly:</span>
          <a
            href={SOURCIFY_POCKET_ROUTER_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-sage" />
            <span>Sourcify · PocketRouter</span>
            <ArrowUpRight className="h-3 w-3 text-ink-muted" />
          </a>
          <a
            href={SOURCIFY_PROOF_DESK_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-sage" />
            <span>Sourcify · BalanceProofDesk</span>
            <ArrowUpRight className="h-3 w-3 text-ink-muted" />
          </a>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
          >
            <Github className="h-3.5 w-3.5 text-ink" />
            <span>GitHub · gsas-bit23/ushy</span>
            <ArrowUpRight className="h-3 w-3 text-ink-muted" />
          </a>
        </div>
      </div>
    </section>
  );
}
