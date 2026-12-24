'use client';

import { ArrowRight, ArrowUpRight, Lock } from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import Link from 'next/link';
import { useRef } from 'react';
import { UshyLogo } from '@/components/UshyLogo';
import { BNB_FAUCET_URL, BSCSCAN_TESTNET_URL } from '@/lib/config';
import {
  GITHUB_REPO_URL,
  SOURCIFY_POCKET_ROUTER_URL,
  SOURCIFY_PROOF_DESK_URL,
} from './benchmarkData';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export function LandingFooter() {
  const prefersReducedMotion = useReducedMotion();
  const ctaBandRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: ctaBandRef,
    offset: ['start end', 'end start'],
  });
  const bgY = useTransform(scrollYProgress, [0, 1], ['-8%', '8%']);

  return (
    <footer className="relative overflow-hidden bg-[#09090B] text-white">
      {/* Full-bleed Architectural Vault Texture Closing CTA Band */}
      <div
        ref={ctaBandRef}
        className="relative overflow-hidden border-b border-white/[0.08] py-28 sm:py-36"
      >
        {/* Parallax brushed anodized aluminum + basalt + emerald seam background */}
        <motion.div
          aria-hidden="true"
          style={prefersReducedMotion ? undefined : { y: bgY }}
          className="pointer-events-none absolute -inset-y-16 inset-x-0 z-0 will-change-transform"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/media/vault-texture.webp"
            alt=""
            className="h-full w-full object-cover object-center"
          />
        </motion.div>

        {/* Deep architectural contrast scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-[#09090B]/78 via-[#09090B]/68 to-[#09090B]/92"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_75%_65%_at_50%_45%,rgba(9,9,11,0.35),rgba(9,9,11,0.82))]"
        />

        <div className="relative z-10 mx-auto max-w-[1240px] px-4 text-center sm:px-8">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.85, ease: EXPO_OUT }}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#10B981]">
              Live on BNB Smart Chain Testnet · Chain 97
            </p>
            <h2
              className="mx-auto mt-5 max-w-3xl font-semibold tracking-[-0.04em] text-white"
              style={{
                fontSize: 'clamp(2.4rem, 5.8vw, 4.75rem)',
                lineHeight: 1.02,
              }}
            >
              Try Ushy on BSC Testnet.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">
              Connect any browser wallet on chain 97 to shield USDC, send a 3-way decoy batch, or audit every
              on-chain receipt yourself.
            </p>

            {/* Two crisp pills */}
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/pocket"
                  className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#09090B] shadow-[0_12px_32px_-10px_rgba(255,255,255,0.28)] transition-colors hover:bg-[#F4F4F5] sm:text-[15px]"
                >
                  <span>Open your Pocket</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>

              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-2 rounded-full border border-white/22 bg-white/[0.08] px-7 py-3.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:border-white/38 hover:bg-white/[0.14] sm:text-[15px]"
                >
                  <span>Read the Guide</span>
                </Link>
              </motion.div>
            </div>

            {/* Positive privacy note with a link to the full on-chain breakdown */}
            <p className="mx-auto mt-9 flex max-w-3xl flex-col items-center justify-center gap-y-1.5 text-xs leading-relaxed text-white/65 sm:text-[13px] lg:max-w-none lg:flex-row lg:gap-x-3">
              <span className="inline-flex items-start gap-2 sm:items-center">
                <Lock className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[#10B981] sm:mt-0" aria-hidden="true" />
                <span>Powered by Zama FHE · Transfer amounts, balances, proof results, and claim secrets stay encrypted on-chain.</span>
              </span>
              <Link
                href="/leak-check"
                className="group inline-flex items-center gap-1 font-medium text-white/85 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                <span>See what hits the chain</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
              </Link>
            </p>
          </motion.div>
        </div>
      </div>

      {/* Multi-column Startup Footer on #09090B */}
      <div className="mx-auto max-w-[1240px] px-4 pb-10 pt-16 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand column */}
          <div className="space-y-4 lg:col-span-4">
            <Link href="/" className="inline-flex items-center" aria-label="Ushy home">
              <UshyLogo size={28} variant="emerald" surface="dark" markOnly={false} />
            </Link>
            <p className="max-w-xs text-xs leading-relaxed text-white/55">
              Quiet private money on BNB Smart Chain. Encrypted balances, 3-way decoy transfers, bearer claim links,
              and constant-gas balance proofs.
            </p>
            <p className="text-xs font-medium text-white/65">
              BSC Testnet hackathon build — Zama FHE Season 6
            </p>
          </div>

          {/* 3 clean columns: Product, Resources, Verification */}
          <div className="lg:col-span-2 lg:col-start-6">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/50">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li>
                <Link href="/pocket" className="transition-colors hover:text-white">
                  Pocket
                </Link>
              </li>
              <li>
                <Link href="/send" className="transition-colors hover:text-white">
                  Send
                </Link>
              </li>
              <li>
                <Link href="/claim" className="transition-colors hover:text-white">
                  Claim
                </Link>
              </li>
              <li>
                <Link href="/prove" className="transition-colors hover:text-white">
                  Prove
                </Link>
              </li>
              <li>
                <Link href="/leak-check" className="transition-colors hover:text-white">
                  Leak Check
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/50">Resources</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li>
                <Link href="/docs" className="transition-colors hover:text-white">
                  Guide
                </Link>
              </li>
              <li>
                <a
                  href="/benchmarks/latest-bsc-testnet.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>Benchmark JSON</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>GitHub</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/50">Verification</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-white/80">
              <li>
                <a
                  href={SOURCIFY_POCKET_ROUTER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>Sourcify · PocketRouter (exact_match)</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href={SOURCIFY_PROOF_DESK_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>Sourcify · BalanceProofDesk (exact_match)</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href={BSCSCAN_TESTNET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>BSC Testnet Explorer</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href={BNB_FAUCET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>BNB Testnet Faucet</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Giant full-width soft white Ushy wordmark without clipping */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none px-4 pb-6 pt-2 text-center sm:px-8 sm:pb-10"
      >
        <span
          className="block font-sans font-semibold tracking-[-0.06em] text-white/[0.16]"
          style={{
            fontSize: 'clamp(4.75rem, 23vw, 21rem)',
            lineHeight: 0.96,
          }}
        >
          Ushy
        </span>
      </div>
    </footer>
  );
}
