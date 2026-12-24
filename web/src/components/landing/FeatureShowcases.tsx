'use client';

import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileSearch,
  Github,
  Link2,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  type Variants,
} from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SealingEnvelope } from '@/components/SealingEnvelope';
import { PROOF_RUNGS } from '@/lib/config';
import {
  GITHUB_REPO_URL,
  SOURCIFY_POCKET_ROUTER_URL,
  SOURCIFY_PROOF_DESK_URL,
  type LandingBenchmarkSummary,
} from './benchmarkData';

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

function useSectionReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const inView = useInView(ref, { once: true, amount: 'some' });
  const prefersReducedMotion = useReducedMotion();
  const [scrolledPast, setScrolledPast] = useState(false);

  useEffect(() => {
    if (inView || scrolledPast) return;
    const check = () => {
      const el = ref.current;
      if (el && el.getBoundingClientRect().bottom <= 0) setScrolledPast(true);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [inView, scrolledPast]);

  return { ref, show: inView || scrolledPast || Boolean(prefersReducedMotion) };
}

/* -------------------------------------------------------------------------- */
/* Visual 1: Private Pocket & Shielding                                       */
/* -------------------------------------------------------------------------- */
function PocketVisual() {
  const [sealed, setSealed] = useState(true);
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="rounded-[28px] border border-border-soft bg-white p-6 shadow-[0_24px_64px_-32px_rgba(10,11,13,0.16)] sm:p-8">
      <div className="flex items-center justify-between gap-2 pb-5">
        <span className="text-xs font-semibold tracking-tight text-ink">Wallet overview</span>
        <span className="rounded-full bg-canvas px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
          Interactive illustration
        </span>
      </div>

      <div className="space-y-4">
        {/* Public Wallet */}
        <div className="rounded-2xl border border-border-soft bg-canvas p-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-muted">Public Wallet (USDC)</span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              Visible on BscScan
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums sm:text-3xl">
            $2,400.00
          </p>
        </div>

        {/* Private Pocket */}
        <div className="relative overflow-hidden rounded-2xl border border-sage/30 bg-sage-soft/60 p-5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-sage-dark">
              <Lock className="h-3.5 w-3.5" />
              <span>Private Pocket (cUSDC)</span>
            </span>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={PILL_SPRING}
              onClick={() => setSealed((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-obsidian px-3 py-1 text-[11px] font-medium text-white transition-colors hover:bg-ink/85"
            >
              {sealed ? (
                <>
                  <Eye className="h-3 w-3" />
                  <span>Preview reveal</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" />
                  <span>Seal again</span>
                </>
              )}
            </motion.button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="relative overflow-hidden rounded-xl bg-white px-4 py-2 shadow-2xs">
              <AnimatePresence>
                {sealed && !prefersReducedMotion && (
                  <motion.div
                    key="pocket-sweep"
                    initial={{ x: '-110%' }}
                    animate={{ x: '220%' }}
                    transition={{ duration: 0.65, ease: EXPO_OUT }}
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#10B981]/35 to-transparent"
                  />
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait" initial={false}>
                {sealed ? (
                  <motion.span
                    key="p-sealed"
                    initial={{ opacity: 0, filter: 'blur(4px)', y: 4 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(4px)', y: -4 }}
                    transition={{ duration: 0.25, ease: EXPO_OUT }}
                    className="block font-mono text-2xl font-semibold tracking-[0.2em] text-sage-dark sm:text-3xl"
                  >
                    •••••
                  </motion.span>
                ) : (
                  <motion.span
                    key="p-open"
                    initial={{ opacity: 0, filter: 'blur(4px)', y: 4 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(4px)', y: -4 }}
                    transition={{ duration: 0.25, ease: EXPO_OUT }}
                    className="block font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums sm:text-3xl"
                  >
                    $1,200.00
                  </motion.span>
                )}
              </AnimatePresence>
            </div>

            <div className="text-right">
              <p className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">On-chain handle</p>
              <p className="mt-0.5 font-mono text-xs text-sage-dark">0x583d…0500</p>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-sage-dark/85">
            1:1 wrap &amp; unwrap anytime. Only your wallet can decrypt your private balance.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Visual 2: Decoy Send & Open Claim Links                                    */
/* -------------------------------------------------------------------------- */
const MINI_DECOY_PATHS = [
  'M 36 58 C 102 58, 126 18, 240 18',
  'M 36 58 C 108 58, 134 58, 240 58',
  'M 36 58 C 102 58, 126 98, 240 98',
] as const;

function DecoyAndLinkVisual() {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef, { amount: 'some' });
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      ref={containerRef}
      className="space-y-4 rounded-[28px] border border-border-soft bg-canvas p-5 shadow-[0_24px_64px_-32px_rgba(10,11,13,0.12)] sm:p-7"
    >
      {/* Top Card: 3-leg fan-out */}
      <div className="rounded-2xl border border-border-soft bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-ink">Decoy Send · 3 identical legs</span>
          <span className="rounded-full bg-sage-soft px-2.5 py-0.5 font-mono text-[10px] font-semibold text-sage-dark">
            1 real + 2× $0
          </span>
        </div>

        <div className="mt-3 flex items-center justify-center">
          <svg
            viewBox="0 0 320 116"
            className="h-[116px] w-full max-w-[330px] overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            {MINI_DECOY_PATHS.map((d, i) => (
              <path
                key={`mbase-${i}`}
                d={d}
                stroke="#D4D8D4"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            ))}
            {MINI_DECOY_PATHS.map((d, i) => (
              <motion.path
                key={`mpulse-${i}`}
                d={d}
                stroke="#10B981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="30 240"
                initial={
                  prefersReducedMotion || !inView
                    ? { strokeDashoffset: 110, opacity: 0.85 }
                    : { strokeDashoffset: 270, opacity: 0 }
                }
                animate={
                  prefersReducedMotion || !inView
                    ? { strokeDashoffset: 110, opacity: 0.85 }
                    : { strokeDashoffset: [270, 0], opacity: [0, 1, 1, 0] }
                }
                transition={
                  prefersReducedMotion || !inView
                    ? undefined
                    : {
                        duration: 2.8,
                        ease: 'easeInOut',
                        repeat: Infinity,
                        repeatDelay: 0.55,
                        times: [0, 0.14, 0.84, 1],
                      }
                }
              />
            ))}
            <circle cx="36" cy="58" r="14" fill="#0A0B0D" />
            <circle cx="36" cy="58" r="4" fill="#10B981" />

            {[18, 58, 98].map((cy, idx) => (
              <g key={cy}>
                <circle cx="240" cy={cy} r="6.5" fill="#E8F7F1" stroke="#0F8F67" strokeWidth="1.5" />
                <text
                  x="254"
                  y={cy + 3.5}
                  fill="#5C635F"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  Leg #{idx + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Bottom Card: Open Claim Link */}
      <div className="rounded-2xl border border-border-soft bg-white p-5">
        <div className="flex items-center justify-between gap-2 pb-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Link2 className="h-3.5 w-3.5 text-sage" />
            <span>Open Claim Link</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
            Illustration
          </span>
        </div>

        <SealingEnvelope
          mode="seal"
          label="Sealed in your browser"
          sublabel="Only the link holder can claim — reclaimable by you if it expires."
        />

        <div className="mt-3.5 overflow-hidden rounded-xl border border-border-soft bg-canvas px-3.5 py-2.5 font-mono text-[11px] text-ink-muted">
          <span>ushy.app/claim</span>
          <span className="font-semibold text-sage-dark">#type=open&amp;id=4&amp;k=0x9a3f…</span>
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          The <code className="font-mono text-ink">#fragment</code> key stays strictly in the browser and never hits a
          server.
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Visual 3: Interactive Zero-Leak Balance Proof Picker                       */
/* -------------------------------------------------------------------------- */
const ILLUSTRATIVE_HIDDEN_BALANCE = 1_800n * 1_000_000n; // $1,800 illustrative pocket

function BalanceProofVisual({ data }: { data: LandingBenchmarkSummary }) {
  const [selectedRung, setSelectedRung] = useState(3); // $1,000
  const rung = PROOF_RUNGS[selectedRung];
  const passes = ILLUSTRATIVE_HIDDEN_BALANCE >= rung.amount;

  return (
    <div className="rounded-[28px] border border-border-soft bg-white p-6 shadow-[0_24px_64px_-32px_rgba(10,11,13,0.16)] sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-ink">Pick any threshold rung</span>
          <p className="text-[11px] text-ink-muted">Illustrative hidden balance · click chips to test</p>
        </div>
        <span className="rounded-full bg-canvas px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
          Interactive illustration
        </span>
      </div>

      {/* 7-rung threshold chips with layoutId */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {PROOF_RUNGS.map((item) => {
          const active = item.index === selectedRung;
          return (
            <button
              key={item.index}
              type="button"
              onClick={() => setSelectedRung(item.index)}
              className={`relative rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-obsidian text-white'
                  : 'border-border-soft bg-canvas text-ink hover:border-ink/30'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="landing-proof-rung-pill"
                  transition={PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-obsidian"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 tabular-nums">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Yes/No Answer Card */}
      <div className="mt-5 rounded-2xl border border-border-soft bg-canvas p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Verifier decrypts
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-ink">
              Covers ≥ {rung.label}?
            </p>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {passes ? (
              <motion.span
                key="v-yes"
                initial={{ opacity: 0, scale: 0.9, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -4 }}
                transition={PILL_SPRING}
                className="inline-flex items-center gap-1.5 rounded-full bg-sage-soft px-4 py-2 text-sm font-semibold text-sage-dark ring-1 ring-sage/25"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Yes</span>
              </motion.span>
            ) : (
              <motion.span
                key="v-no"
                initial={{ opacity: 0, scale: 0.9, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -4 }}
                transition={PILL_SPRING}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-4 py-2 text-sm font-semibold text-amber-ink ring-1 ring-amber-ink/20"
              >
                <XCircle className="h-4 w-4" />
                <span>No</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        {/* Measured gas parity proof */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3.5 text-xs">
          <span className="text-ink-muted">Live BSC Testnet gas (true vs false)</span>
          <span className="font-mono font-semibold text-sage-dark tabular-nums">
            {data.sameRungColdTrueGas.toLocaleString('en-US')} vs{' '}
            {data.sameRungColdFalseGas.toLocaleString('en-US')} gas (Δ {data.sameRungDeltaGas})
          </span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Visual 4: Dark Honest Exposure Audit Band                                  */
/* -------------------------------------------------------------------------- */
function HonestAuditBand({ data }: { data: LandingBenchmarkSummary }) {
  const reveal = useSectionReveal<HTMLDivElement>();
  const maxGas = Math.max(...data.auditBars.map((b) => b.gasUsed), 1);

  const listVariants: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.06 } },
  };

  const barVariants = (ratio: number): Variants => ({
    hidden: { scaleX: 0 },
    show: {
      scaleX: ratio,
      transition: { duration: 0.78, ease: EXPO_OUT },
    },
  });

  return (
    <section className="bg-obsidian py-24 text-[#F5F6F4] sm:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Copy */}
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#10B981]">
              Honest Exposure Audit
            </p>
            <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-[#F5F6F4] sm:text-5xl">
              Real gas costs. Zero fake privacy scores.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#9BA1A6]">
              Encrypted computation costs more gas than a plain ERC-20 transfer — we show the exact chain 97 receipts
              side by side, along with which transactions leak plaintext amounts in public logs.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                <Link
                  href="/leak-check"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#F5F6F4] px-6 py-3 text-sm font-semibold text-obsidian transition-colors hover:bg-white"
                >
                  <FileSearch className="h-4 w-4" />
                  <span>Open Leak Check</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>
              <a
                href="/benchmarks/latest-bsc-testnet.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-5 py-3 text-xs font-medium text-[#D2D6D4] transition-colors hover:border-white/30 hover:text-white"
              >
                <span>Benchmark JSON</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Live Benchmark Bars Card */}
          <div className="lg:col-span-7">
            <div className="rounded-[28px] border border-white/12 bg-[#121417] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <p className="text-sm font-semibold text-[#F5F6F4]">
                    Measured on BSC Testnet (chain 97)
                  </p>
                  <p className="mt-0.5 text-xs text-[#9BA1A6]">
                    Exact gas used from mined receipts · proportional bars
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-[#9BA1A6]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
                    <span>Leaks amount</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#10B981]" />
                    <span>0 leaks</span>
                  </span>
                </div>
              </div>

              {/* Single parent trigger so every bar fills reliably together */}
              <motion.div
                ref={reveal.ref}
                variants={listVariants}
                initial="hidden"
                animate={reveal.show ? 'show' : 'hidden'}
                className="mt-6 space-y-4"
              >
                {data.auditBars.map((bar) => {
                  const ratio = Math.max(bar.gasUsed / maxGas, 0.03);
                  return (
                    <div key={bar.id} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#F5F6F4]">{bar.label}</span>
                          {bar.plaintextAmountLeaked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              LEAKS AMOUNT
                            </span>
                          ) : bar.tag ? (
                            <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 font-mono text-[10px] font-medium text-[#6EE7B7]">
                              {bar.tag}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-mono text-xs text-[#C7CDC9] tabular-nums">
                          {bar.gasUsed.toLocaleString('en-US')} gas
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <motion.div
                          variants={barVariants(ratio)}
                          className={`h-full w-full origin-left rounded-full ${
                            bar.plaintextAmountLeaked ? 'bg-amber-400' : 'bg-[#10B981]'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Visual 5: Accountant Access Scoped Delegation                              */
/* -------------------------------------------------------------------------- */
function AccountantVisual() {
  const [delegated, setDelegated] = useState(true);

  return (
    <div className="rounded-[28px] border border-border-soft bg-canvas p-6 shadow-[0_24px_64px_-32px_rgba(10,11,13,0.12)] sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-obsidian text-xs font-mono text-white">
            CPA
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">Accountant Delegation</p>
            <p className="font-mono text-[11px] text-ink-muted">0x84dE…19c2</p>
          </div>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={PILL_SPRING}
          onClick={() => setDelegated((d) => !d)}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            delegated
              ? 'border border-border-soft bg-white text-ink hover:bg-surface-muted'
              : 'bg-obsidian text-white hover:bg-ink/85'
          }`}
        >
          {delegated ? 'Preview revoke' : 'Re-grant 24h'}
        </motion.button>
      </div>

      <div className="space-y-3">
        {/* Receipts compartment */}
        <motion.div
          layout
          transition={PILL_SPRING}
          className={`rounded-2xl border p-4 transition-colors ${
            delegated
              ? 'border-sage/30 bg-white'
              : 'border-border-soft bg-white/70 opacity-75'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">Payment Receipts (PocketRouter)</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                delegated
                  ? 'bg-sage-soft text-sage-dark'
                  : 'bg-surface-muted text-ink-muted'
              }`}
            >
              <Clock className="h-3 w-3" />
              <span>{delegated ? 'Readable · 23h 59m left' : 'Revoked immediately'}</span>
            </span>
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            {delegated
              ? 'Can decrypt transfer receipt amounts for bookkeeping until expiry.'
              : 'Decryption permission revoked on-chain — zero lingering access.'}
          </p>
        </motion.div>

        {/* Main pocket balance compartment — ALWAYS LOCKED */}
        <div className="rounded-2xl border border-border-soft bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">Main Private Pocket Balance</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-obsidian px-2.5 py-0.5 text-[11px] font-medium text-[#F5F6F4]">
              <Lock className="h-3 w-3 text-[#10B981]" />
              <span>Locked</span>
            </span>
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            Never included in delegation scope. Accountants cannot see your savings or move funds.
          </p>
        </div>
      </div>

      <p className="mt-4 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
        Interactive illustration · Scoped strictly to PocketRouter
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main FeatureShowcases Export                                               */
/* -------------------------------------------------------------------------- */
export function FeatureShowcases({ data }: { data: LandingBenchmarkSummary }) {
  return (
    <div>
      {/* Band 1: Private Pocket & Shielding (#F3F4F2) */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.75, ease: EXPO_OUT }}
              className="lg:col-span-5"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
                Private Pocket
              </p>
              <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-ink sm:text-5xl">
                Hold everyday USDC out of sight.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-ink-muted">
                Move public USDC into your encrypted Private Pocket in one flow. Your balance stays hidden on block
                explorers, decryptable only by your connected wallet — and unshields 1:1 back to public USDC anytime.
              </p>
              <div className="mt-8">
                <motion.div
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.97 }}
                  transition={PILL_SPRING}
                  className="inline-block"
                >
                  <Link
                    href="/pocket"
                    className="group inline-flex items-center gap-2 rounded-full bg-obsidian px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85"
                  >
                    <span>Open your Pocket</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </Link>
                </motion.div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.85, delay: 0.08, ease: EXPO_OUT }}
              className="lg:col-span-7"
            >
              <PocketVisual />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Band 2: Decoy Send & Open Claim Links (#FFFFFF) */}
      <section className="bg-white py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.85, ease: EXPO_OUT }}
              className="order-2 lg:order-1 lg:col-span-7"
            >
              <DecoyAndLinkVisual />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.75, delay: 0.08, ease: EXPO_OUT }}
              className="order-1 lg:order-2 lg:col-span-5"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
                Decoy Send &amp; Claim Links
              </p>
              <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-ink sm:text-5xl">
                Pay cleanly. Even in a crowd.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-ink-muted">
                Blend a real payment alongside two encrypted $0 decoys in a single transaction so onlookers see three
                identical transfers — or drop a private claim link in a chat where the claiming key lives strictly in
                the <code className="font-mono text-ink">#fragment</code>.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                  <Link
                    href="/send"
                    className="group inline-flex items-center gap-2 rounded-full bg-obsidian px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85"
                  >
                    <span>Send quietly</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </Link>
                </motion.div>
                <Link
                  href="/claim"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-soft px-5 py-3 text-sm font-medium text-ink transition-colors hover:bg-canvas"
                >
                  <span>Claim a link</span>
                </Link>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Band 3: Zero-Leak Balance Proofs (#F3F4F2) */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.75, ease: EXPO_OUT }}
              className="lg:col-span-5"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
                Zero-Leak Balance Proofs
              </p>
              <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-ink sm:text-5xl">
                Prove you can cover rent. Keep the rest private.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-ink-muted">
                Choose one of seven fixed thresholds ($100 to $10,000) and send a landlord or counterparty an
                encrypted Yes/No answer. True and false proofs consume the exact same gas — 460,752 vs 460,752 — so
                nobody reading BscScan can infer the outcome.
              </p>
              <div className="mt-8">
                <motion.div
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.97 }}
                  transition={PILL_SPRING}
                  className="inline-block"
                >
                  <Link
                    href="/prove"
                    className="group inline-flex items-center gap-2 rounded-full bg-obsidian px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                    <span>Create a Balance Proof</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </Link>
                </motion.div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.85, delay: 0.08, ease: EXPO_OUT }}
              className="lg:col-span-7"
            >
              <BalanceProofVisual data={data} />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Band 4: Honest Exposure Audit (Obsidian Dark Band) */}
      <HonestAuditBand data={data} />

      {/* Band 5: Accountant Access (#FFFFFF) */}
      <section className="bg-white py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.85, ease: EXPO_OUT }}
              className="order-2 lg:order-1 lg:col-span-7"
            >
              <AccountantVisual />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.75, delay: 0.08, ease: EXPO_OUT }}
              className="order-1 lg:order-2 lg:col-span-5"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
                Expiring Accountant View
              </p>
              <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-ink sm:text-5xl">
                Share receipts for tax season. Lock everything else.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-ink-muted">
                Grant an accountant read-only access to your payment receipts for 1 hour, 24 hours, 7 days, or 30 days.
                Access expires automatically, can be revoked with one click, and never exposes your main pocket
                balance.
              </p>
              <div className="mt-8">
                <motion.div
                  whileHover={{ y: -1.5 }}
                  whileTap={{ scale: 0.97 }}
                  transition={PILL_SPRING}
                  className="inline-block"
                >
                  <Link
                    href="/prove"
                    className="group inline-flex items-center gap-2 rounded-full bg-obsidian px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85"
                  >
                    <span>Manage Accountant Access</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </Link>
                </motion.div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Band 6: Built Honestly for BSC Testnet (#F3F4F2) */}
      <section className="bg-canvas py-24 sm:py-32">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.75, ease: EXPO_OUT }}
            className="mx-auto max-w-3xl text-center"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
              Honesty by Design
            </p>
            <h2 className="mt-4 text-4xl font-semibold tracking-[-0.035em] leading-[1.04] text-ink sm:text-5xl">
              Built honestly for BSC Testnet.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">
              Privacy software earns trust by naming its limits clearly. Here is exactly what Ushy encrypts — and
              what remains public on BNB Smart Chain.
            </p>
          </motion.div>

          <div className="mt-14 grid gap-6 lg:grid-cols-2">
            {/* Private */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.75, ease: EXPO_OUT }}
              className="rounded-[28px] border border-sage/25 bg-white p-7 sm:p-9"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-sage-dark">
                <Lock className="h-3.5 w-3.5" />
                <span>Encrypted on-chain</span>
              </span>
              <ul className="mt-6 space-y-4 text-sm text-ink">
                {[
                  'Your private pocket cUSDC balance.',
                  'Private send amounts and decoy leg amounts (real vs $0).',
                  'Claim link amounts and client-side #fragment claiming keys.',
                  'Balance proof yes/no answers (identical gas for true and false).',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </motion.div>

            {/* Public */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.75, delay: 0.08, ease: EXPO_OUT }}
              className="rounded-[28px] border border-border-soft bg-white p-7 sm:p-9"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-3 py-1 text-xs font-semibold text-amber-ink">
                <Eye className="h-3.5 w-3.5" />
                <span>Still public on BscScan</span>
              </span>
              <ul className="mt-6 space-y-4 text-sm text-ink-muted">
                {[
                  'Wallet addresses (sender, recipient, decoy addresses, verifier, accountant).',
                  'Transaction timing and block numbers.',
                  'Amounts when shielding (wrapping) or unshielding (unwrapping) between USDC and cUSDC.',
                  'Which threshold rung ($100–$10,000) was tested in a balance proof.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink" />
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>

          {/* Open Verification Links */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs font-medium">
            <a
              href={SOURCIFY_POCKET_ROUTER_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-white px-4 py-2.5 text-ink transition-colors hover:border-ink/25"
            >
              <span>Sourcify · PocketRouter</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
            <a
              href={SOURCIFY_PROOF_DESK_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-white px-4 py-2.5 text-ink transition-colors hover:border-ink/25"
            >
              <span>Sourcify · BalanceProofDesk</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-white px-4 py-2.5 text-ink transition-colors hover:border-ink/25"
            >
              <Github className="h-3.5 w-3.5" />
              <span>Source on GitHub</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-white px-4 py-2.5 text-ink transition-colors hover:border-ink/25"
            >
              <BookOpen className="h-3.5 w-3.5 text-sage" />
              <span>Plain-English Guide</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
