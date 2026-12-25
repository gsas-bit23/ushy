'use client';

import { ArrowRight, BarChart3, FileSearch } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { VaultFieldCanvas } from './VaultFieldCanvas';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export function AuditBand({ exposedAmountCount }: { exposedAmountCount: number }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="border-t border-border-soft bg-white py-24 sm:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        {/* Editorial split: Copy + Interactive Architectural Canvas */}
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.75, ease: EXPO_OUT }}
            className="lg:col-span-5"
          >
            <h2 className="text-3xl font-semibold tracking-[-0.04em] leading-[1.03] text-[#09090B] sm:text-5xl">
              Every transfer verified.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-ink-muted">
              See what stays hidden — and check the live numbers whenever you like.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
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

              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/docs#benchmarks"
                  className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-[#FAFAFA] px-5 py-3 text-sm font-medium text-[#09090B] transition-colors hover:border-[#09090B]/25 hover:bg-surface-muted"
                >
                  <BarChart3 className="h-4 w-4 text-sage" />
                  <span>View Live Benchmarks</span>
                </Link>
              </motion.div>
            </div>
          </motion.div>

          {/* Interactive 2D stacked-thickness architectural canvas */}
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-[28px] border border-border-soft bg-[#F7F8F7]">
              <VaultFieldCanvas className="h-[240px] w-full sm:h-[280px]" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#F7F8F7]/95 via-[#F7F8F7]/60 to-transparent px-5 py-3 text-xs text-ink-muted">
                <span className="font-medium">Every transfer verified</span>
                <span className="font-medium text-sage-dark tabular-nums">
                  {exposedAmountCount} {exposedAmountCount === 1 ? 'amount' : 'amounts'} exposed
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
