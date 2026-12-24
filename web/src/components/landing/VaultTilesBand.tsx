'use client';

import { ArrowRight, Eye, Lock, ShieldCheck, Shuffle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { LandingBenchmarkSummary } from './benchmarkData';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export function VaultTilesBand({ data }: { data: LandingBenchmarkSummary }) {
  const prefersReducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [inViewport, setInViewport] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setInViewport(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (inViewport && !prefersReducedMotion) {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked; poster stays visible
        });
      }
    } else {
      video.pause();
    }
  }, [inViewport, prefersReducedMotion]);

  const highlights = [
    {
      icon: Lock,
      title: 'Private USDC pocket',
      detail:
        'Wrap public USDC 1:1 into encrypted cUSDC balances that only your wallet can decrypt locally.',
    },
    {
      icon: Shuffle,
      title: '3-way decoy batching',
      detail:
        'Blend one real encrypted payment with two $0 decoys across three identical-shape on-chain legs.',
    },
    {
      icon: ShieldCheck,
      title: 'Constant-gas balance proofs',
      detail: `Prove you cover a threshold ($100–$10,000) with dead-equal ${data.sameRungColdTrueGas.toLocaleString('en-US')} gas on true and false.`,
    },
  ] as const;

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
              Zama FHE Architecture
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] leading-[1.03] text-white sm:text-5xl">
              Encrypted by default. Proven on demand.
            </h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/65">
              Every transfer amount, decoy leg, and proof outcome stays encrypted on BNB Smart Chain — and you can
              grant an accountant expiring receipt access without ever exposing your savings.
            </p>

            <div className="mt-9 space-y-5 border-t border-white/[0.1] pt-8">
              {highlights.map(({ icon: Icon, title, detail }) => (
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
                  <span>Create a Balance Proof</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>

              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/leak-check"
                  className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-white/[0.05] px-6 py-3.5 text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-white/[0.1]"
                >
                  <Eye className="h-4 w-4 text-[#10B981]" />
                  <span>Inspect Leak Check</span>
                </Link>
              </motion.div>
            </div>
          </motion.div>

          {/* Right seamlessly masked 3D brushed-titanium tile loop */}
          <div ref={stageRef} className="flex items-center justify-center lg:col-span-6">
            <div
              className="relative aspect-square w-full max-w-[520px] bg-[#09090B]"
              style={{
                maskImage: 'radial-gradient(circle at center, black 54%, transparent 96%)',
                WebkitMaskImage: 'radial-gradient(circle at center, black 54%, transparent 96%)',
              }}
            >
              {prefersReducedMotion ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/media/vault-tiles.webp"
                  alt="3D brushed titanium vault tiles with the Ushy folded pocket mark"
                  className="h-full w-full object-cover"
                />
              ) : (
                <video
                  ref={videoRef}
                  poster="/media/vault-tiles.webp"
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  aria-label="3D brushed titanium vault tiles looping smoothly"
                  className="h-full w-full object-cover"
                >
                  <source src="/media/vault-tiles.webm" type="video/webm" />
                  <source src="/media/vault-tiles.mp4" type="video/mp4" />
                </video>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
