'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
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
  return (
    <footer className="relative overflow-hidden bg-obsidian text-[#F5F6F4]">
      {/* Bold Closing CTA Band */}
      <div className="border-b border-white/[0.08] py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 text-center sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.85, ease: EXPO_OUT }}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#10B981]">
              Ready on BSC Testnet
            </p>
            <h2
              className="mx-auto mt-5 max-w-3xl font-semibold tracking-[-0.04em] text-[#F5F6F4]"
              style={{
                fontSize: 'clamp(2.5rem, 6vw, 4.75rem)',
                lineHeight: 1.01,
              }}
            >
              Keep your balance yours.
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base text-[#9BA1A6] sm:text-lg">
              Connect any browser wallet on chain 97 to shield USDC, run a decoy send, or inspect every on-chain log
              yourself.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/pocket"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#F5F6F4] px-7 py-3.5 text-sm font-semibold text-obsidian transition-colors hover:bg-white sm:text-[15px]"
                >
                  <span>Open your Pocket</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>

              <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-7 py-3.5 text-sm font-medium text-[#F5F6F4] transition-colors hover:border-white/25 hover:bg-white/[0.1] sm:text-[15px]"
                >
                  <span>Read the guide</span>
                </Link>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Multi-column Startup Footer */}
      <div className="mx-auto max-w-[1240px] px-4 pb-12 pt-16 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-white/[0.08] ring-1 ring-white/15">
                <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
                  <path
                    d="M10.5 10.5V17.25C10.5 20.4256 12.9624 23 16 23C19.0376 23 21.5 20.4256 21.5 17.25V10.5"
                    stroke="#F5F6F4"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="22.5" cy="9.5" r="2.5" fill="#10B981" />
                </svg>
              </span>
              <span className="text-base font-semibold tracking-[-0.03em] text-[#F5F6F4]">Ushy</span>
            </div>
            <p className="max-w-xs text-xs leading-relaxed text-[#8A918E]">
              Quiet private money on BNB Smart Chain. Encrypted balances, decoy transfers, bearer claim links, and
              constant-gas balance proofs.
            </p>
            <p className="text-xs font-medium text-[#9BA1A6]">
              BSC Testnet hackathon build — Zama FHE Season 6
            </p>
          </div>

          {/* Product */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9BA1A6]">Product</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D2D6D4]">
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

          {/* Resources */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9BA1A6]">Resources</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D2D6D4]">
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

          {/* Verification */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9BA1A6]">Verification</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D2D6D4]">
              <li>
                <a
                  href={SOURCIFY_POCKET_ROUTER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-white"
                >
                  <span>Sourcify · PocketRouter</span>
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
                  <span>Sourcify · BalanceProofDesk</span>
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

      {/* Giant editorial Ushy wordmark bleeding softly across the bottom */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none overflow-hidden px-4 pt-4 text-center"
      >
        <span
          className="block font-semibold tracking-[-0.06em] text-white/[0.06]"
          style={{
            fontSize: 'clamp(6rem, 25vw, 22rem)',
            lineHeight: 0.78,
            transform: 'translateY(14%)',
          }}
        >
          Ushy
        </span>
      </div>
    </footer>
  );
}
