'use client';

import { ArrowRight, Eye, Lock, ShieldCheck, Shuffle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { VaultOrbitCanvas } from './VaultOrbitCanvas';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

const HIGHLIGHTS = [
  {
    icon: Lock,
    title: 'Private dollar pocket',
    detail: 'Wrap your dollars into a balance only you can see.',
  },
  {
    icon: Shuffle,
    title: 'Blended transfers',
    detail: 'Hide your payment alongside dummy transfers so observers can’t trace it.',
  },
  {
    icon: ShieldCheck,
    title: 'Proof without exposure',
    detail: 'Prove you can cover an amount without revealing what you hold.',
  },
] as const;

export function VaultTilesBand() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="overflow-hidden bg-[#09090B] py-24 text-white sm:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left editorial copy */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.78, ease: EXPO_OUT }}
            className="lg:col-span-6"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#10B981]">
              Private money
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] leading-[1.03] text-white sm:text-5xl">
              Private by default. Proven when you choose.
            </h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/65">
              Your balances and transfers stay out of public view, while you stay in control of who sees what.
            </p>

            <div className="mt-9 space-y-5 border-t border-white/[0.1] pt-8">
              {HIGHLIGHTS.map(({ icon: Icon, title, detail }) => (
                <div key={title} className="flex items-start gap-4">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[#10B981]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-white/60 sm:text-[13px]">{detail}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/prove"
                  className="group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#F4F4F5]"
                >
                  <span>Prove a balance</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>

              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/leak-check"
                  className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-white/[0.05] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.1]"
                >
                  <Eye className="h-4 w-4 text-[#10B981]" />
                  <span>See what stays hidden</span>
                </Link>
              </motion.div>
            </div>
          </motion.div>

          {/* Right seamlessly masked 3D obsidian orbital stage */}
          <div className="flex items-center justify-center lg:col-span-6">
            <div
              className="relative aspect-square w-full max-w-[520px] bg-[#09090B]"
              style={{
                maskImage: 'radial-gradient(circle at center, black 54%, transparent 96%)',
                WebkitMaskImage: 'radial-gradient(circle at center, black 54%, transparent 96%)',
              }}
            >
              <VaultOrbitCanvas className="h-full w-full" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
