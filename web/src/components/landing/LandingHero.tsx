'use client';

import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Lock,
  Send,
  ShieldCheck,
  Shuffle,
  XCircle,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LivePulseDot } from '@/components/LivePulseDot';

type ShowcaseTab = 'private' | 'decoy' | 'proof';

const TABS: Array<{ id: ShowcaseTab; label: string; icon: typeof Send }> = [
  { id: 'private', label: 'Private Send', icon: Send },
  { id: 'decoy', label: 'Decoy Send', icon: Shuffle },
  { id: 'proof', label: 'Balance Proof', icon: ShieldCheck },
];

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.78,
};

const HEADLINE_LINES = [
  ['Money', 'that'],
  ['stays', 'quiet.'],
] as const;

const DECOY_PATHS = [
  'M 64 96 C 160 96, 200 32, 344 32',
  'M 64 96 C 168 96, 210 96, 344 96',
  'M 64 96 C 160 96, 200 160, 344 160',
] as const;

const DECOY_NODES = [
  { cy: 32, addr: '0x57aE…0F6F', shape: '0x67b2…0500' },
  { cy: 96, addr: '0x91cB…42a1', shape: '0x3a91…0500' },
  { cy: 160, addr: '0x3eF0…8b19', shape: '0x9d04…0500' },
] as const;

function PrivateSendShowcase({ active }: { active: boolean }) {
  const prefersReducedMotion = useReducedMotion();
  const [sealed, setSealed] = useState(true);

  useEffect(() => {
    if (!active || prefersReducedMotion) {
      setSealed(true);
      return;
    }
    // Start visible for a beat, then sweep-seal into cipher dots, repeating calmly
    setSealed(false);
    const initialTimer = setTimeout(() => setSealed(true), 1200);
    const interval = setInterval(() => {
      setSealed((prev) => !prev);
    }, 3400);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [active, prefersReducedMotion]);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Left: Public ERC-20 baseline */}
      <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#9BA1A6]">Standard ERC-20 transfer</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/20 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            <Eye className="h-3 w-3" />
            <span>Public on BscScan</span>
          </span>
        </div>

        <div className="my-7 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-[#9BA1A6]">Transfer value</span>
            <span className="font-mono text-2xl font-semibold tracking-tight text-amber-200 tabular-nums sm:text-3xl">
              $1,200.00
            </span>
          </div>
          <div className="rounded-xl border border-amber-400/15 bg-black/30 px-3.5 py-2.5 font-mono text-[11px] text-amber-200/85">
            Transfer(from, to, <span className="font-semibold text-amber-300 underline decoration-amber-400/50">1200000000</span>)
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-[#8A918E]">
          <span>Plaintext amount in logs</span>
          <span className="font-mono font-semibold text-amber-300">EXPOSED</span>
        </div>
      </div>

      {/* Right: Ushy Private Pocket */}
      <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#10B981]/30 bg-[#10B981]/[0.05] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E6F7F0]">
            <Lock className="h-3.5 w-3.5 text-[#10B981]" />
            <span>Ushy Private Pocket</span>
          </span>
          <button
            type="button"
            onClick={() => setSealed((s) => !s)}
            className="rounded-full border border-[#10B981]/30 bg-[#10B981]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#6EE7B7] transition-colors hover:bg-[#10B981]/25"
          >
            {sealed ? 'Preview unsealed' : 'Seal amount'}
          </button>
        </div>

        <div className="my-7 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#9BA1A6]">Transfer value</span>
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black/45 px-4 py-1.5">
              {/* Emerald cipher sweep bar */}
              <AnimatePresence>
                {sealed && !prefersReducedMotion && (
                  <motion.div
                    key="cipher-sweep"
                    initial={{ x: '-110%' }}
                    animate={{ x: '210%' }}
                    transition={{ duration: 0.72, ease: EXPO_OUT }}
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#10B981]/50 to-transparent"
                  />
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait" initial={false}>
                {sealed ? (
                  <motion.span
                    key="masked"
                    initial={{ opacity: 0, filter: 'blur(4px)', y: 4 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(4px)', y: -4 }}
                    transition={{ duration: 0.3, ease: EXPO_OUT }}
                    className="inline-flex items-center gap-2 font-mono text-2xl font-semibold tracking-[0.18em] text-[#6EE7B7] sm:text-3xl"
                  >
                    •••••
                  </motion.span>
                ) : (
                  <motion.span
                    key="plain"
                    initial={{ opacity: 0, filter: 'blur(4px)', y: 4 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(4px)', y: -4 }}
                    transition={{ duration: 0.3, ease: EXPO_OUT }}
                    className="font-mono text-2xl font-semibold tracking-tight text-[#F5F6F4] tabular-nums sm:text-3xl"
                  >
                    $1,200.00
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="rounded-xl border border-[#10B981]/20 bg-black/35 px-3.5 py-2.5 font-mono text-[11px] text-[#A7F3D0]/85">
            ConfidentialTransfer(from, to, <span className="text-[#10B981]">0xb507…0500</span>)
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] pt-3 text-[11px] text-[#9BA1A6]">
          <span>Plaintext amount in logs</span>
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#10B981]">
            <Lock className="h-3 w-3" />
            HIDDEN
          </span>
        </div>
      </div>
    </div>
  );
}

function DecoySendShowcase({ active }: { active: boolean }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-[#F5F6F4]">3-way uniform fan-out in one transaction</p>
          <p className="mt-0.5 text-xs text-[#9BA1A6]">
            One real payment + two encrypted $0 decoys travel along three identical on-chain shapes.
          </p>
        </div>
        <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/12 px-3 py-1 font-mono text-[11px] font-medium text-[#6EE7B7]">
          3 identical legs · 0 leaks
        </span>
      </div>

      <div className="mt-4 flex items-center justify-center">
        <svg
          viewBox="0 0 540 192"
          className="h-[192px] w-full max-w-[540px] overflow-visible"
          fill="none"
          role="img"
          aria-label="Animated diagram showing one private pocket fanning out along three identical encrypted legs"
        >
          {/* Base paths */}
          {DECOY_PATHS.map((d, i) => (
            <path
              key={`hero-base-${i}`}
              d={d}
              stroke="#FFFFFF"
              strokeOpacity="0.14"
              strokeWidth="2"
              strokeLinecap="round"
            />
          ))}

          {/* Synchronized pulses on all 3 identical legs */}
          {DECOY_PATHS.map((d, i) => (
            <motion.path
              key={`hero-pulse-${i}`}
              d={d}
              stroke="#10B981"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray="44 320"
              initial={
                prefersReducedMotion || !active
                  ? { strokeDashoffset: 160, opacity: 0.85 }
                  : { strokeDashoffset: 364, opacity: 0 }
              }
              animate={
                prefersReducedMotion || !active
                  ? { strokeDashoffset: 160, opacity: 0.85 }
                  : { strokeDashoffset: [364, 0], opacity: [0, 1, 1, 0] }
              }
              transition={
                prefersReducedMotion || !active
                  ? undefined
                  : {
                      duration: 2.6,
                      ease: 'easeInOut',
                      repeat: Infinity,
                      repeatDelay: 0.55,
                      times: [0, 0.14, 0.84, 1],
                    }
              }
            />
          ))}

          {/* Origin Pocket Node */}
          <g>
            {!prefersReducedMotion && active && (
              <motion.circle
                cx="64"
                cy="96"
                r="26"
                stroke="#10B981"
                strokeOpacity="0.4"
                strokeWidth="1.2"
                animate={{ scale: [0.95, 1.35, 0.95], opacity: [0.5, 0, 0.5] }}
                transition={{ duration: 3.15, ease: 'easeInOut', repeat: Infinity }}
                style={{ transformOrigin: '64px 96px' }}
              />
            )}
            <circle cx="64" cy="96" r="22" fill="#121417" stroke="#10B981" strokeWidth="1.6" />
            <path
              d="M60 95V92.8a4 4 0 0 1 8 0V95"
              stroke="#6EE7B7"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <rect x="58" y="95" width="12" height="8.5" rx="2.2" fill="#10B981" />
            <text
              x="64"
              y="134"
              textAnchor="middle"
              fill="#9BA1A6"
              fontSize="11"
              fontFamily="var(--font-sans)"
            >
              Your Pocket
            </text>
          </g>

          {/* 3 identical destination cards */}
          {DECOY_NODES.map(({ cy, addr, shape }) => (
            <g key={addr}>
              {!prefersReducedMotion && active && (
                <motion.circle
                  cx="344"
                  cy={cy}
                  r="10"
                  stroke="#10B981"
                  strokeWidth="1.3"
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: [0.85, 1.6, 0.85], opacity: [0, 0.55, 0] }}
                  transition={{
                    duration: 2.6,
                    delay: 1.9,
                    repeatDelay: 0.55,
                    ease: 'easeOut',
                    repeat: Infinity,
                  }}
                  style={{ transformOrigin: `344px ${cy}px` }}
                />
              )}
              <circle cx="344" cy={cy} r="7.5" fill="#121417" stroke="#10B981" strokeWidth="1.5" />
              <circle cx="344" cy={cy} r="2.6" fill="#10B981" />

              <rect
                x="362"
                y={cy - 18}
                width="166"
                height="36"
                rx="10"
                fill="#16191E"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="1"
              />
              <text
                x="374"
                y={cy - 2}
                fill="#F5F6F4"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {addr}
              </text>
              <text
                x="374"
                y={cy + 11}
                fill="#6EE7B7"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
              >
                handle {shape}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

function BalanceProofShowcase() {
  const [outcome, setOutcome] = useState<'yes' | 'no'>('yes');

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Left: Threshold & Answer Morph */}
      <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#9BA1A6]">Threshold check</span>
          <div className="inline-flex rounded-full border border-white/10 bg-black/40 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setOutcome('yes')}
              className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                outcome === 'yes' ? 'bg-[#10B981] text-obsidian' : 'text-[#9BA1A6] hover:text-white'
              }`}
            >
              Yes example
            </button>
            <button
              type="button"
              onClick={() => setOutcome('no')}
              className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                outcome === 'no' ? 'bg-amber-300 text-obsidian' : 'text-[#9BA1A6] hover:text-white'
              }`}
            >
              No example
            </button>
          </div>
        </div>

        <div className="my-6 flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/35 p-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#9BA1A6]">Question</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#F5F6F4] sm:text-2xl">
              Balance ≥ $1,000
            </p>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {outcome === 'yes' ? (
              <motion.div
                key="proof-yes"
                initial={{ opacity: 0, scale: 0.88, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88, y: -6 }}
                transition={PILL_SPRING}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#10B981]/15 px-4 py-2 text-sm font-semibold text-[#6EE7B7]"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Yes</span>
              </motion.div>
            ) : (
              <motion.div
                key="proof-no"
                initial={{ opacity: 0, scale: 0.88, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88, y: -6 }}
                transition={PILL_SPRING}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-4 py-2 text-sm font-semibold text-amber-200"
              >
                <XCircle className="h-4 w-4" />
                <span>No</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="text-xs leading-relaxed text-[#9BA1A6]">
          Only the chosen verifier can decrypt the encrypted Yes/No result. Exact wallet balance is never exposed.
        </p>
      </div>

      {/* Right: Dead-equal measured gas parity */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#10B981]/25 bg-[#10B981]/[0.045] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#E6F7F0]">On-chain gas parity (BSC Testnet)</span>
          <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#6EE7B7]">
            Difference: 0 gas
          </span>
        </div>

        <div className="my-6 space-y-4">
          {[
            { label: 'Controlled TRUE (rung 3, $1,000)', gas: '460,752 gas', active: outcome === 'yes' },
            { label: 'Controlled FALSE (rung 3, $1,000)', gas: '460,752 gas', active: outcome === 'no' },
          ].map((row) => (
            <div key={row.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={row.active ? 'font-medium text-white' : 'text-[#9BA1A6]'}>{row.label}</span>
                <span className="font-mono font-semibold text-[#6EE7B7] tabular-nums">{row.gas}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.75, ease: EXPO_OUT }}
                  className={`h-full w-full origin-left rounded-full transition-opacity ${
                    row.active ? 'bg-[#10B981]' : 'bg-[#10B981]/55'
                  }`}
                />
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-[#9BA1A6]">
          Identical gas, 8 logs, 1,280 log bytes, and 68 calldata bytes — public explorers cannot tell true from false.
        </p>
      </div>
    </div>
  );
}

export function LandingHero() {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('private');
  const [paused, setPaused] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const frameInView = useInView(stageRef, { amount: 'some' });

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start end', 'center center'],
  });

  const rotateX = useTransform(scrollYProgress, [0, 1], [10, 0]);
  const frameScale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);
  const frameY = useTransform(scrollYProgress, [0, 1], [24, 0]);

  // Auto-advance showcase tabs calmly unless hovered/clicked or offscreen
  useEffect(() => {
    if (paused || !frameInView || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setActiveTab((prev) => {
        const idx = TABS.findIndex((t) => t.id === prev);
        return TABS[(idx + 1) % TABS.length].id;
      });
    }, 6500);
    return () => clearInterval(timer);
  }, [paused, frameInView, prefersReducedMotion]);

  return (
    <section
      id="landing-hero"
      className="relative overflow-hidden bg-obsidian pb-20 pt-28 text-[#F5F6F4] sm:pb-28 sm:pt-36"
    >
      {/* Subtle architectural matte lighting — calm, non-neon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(16,185,129,0.12),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:72px_72px] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_15%,#000_25%,transparent_85%)]"
      />

      <div className="relative mx-auto max-w-[1240px] px-4 sm:px-8">
        {/* Eyebrow + Giant editorial headline */}
        <div className="mx-auto max-w-4xl text-center">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EXPO_OUT }}
            className="inline-flex items-center rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-[#D2D6D4]"
          >
            <LivePulseDot tone="bright" label="Private money on BNB Smart Chain · BSC Testnet" />
          </motion.div>

          <h1
            className="mt-7 font-semibold tracking-[-0.04em] text-[#F5F6F4]"
            style={{
              fontSize: 'clamp(3rem, 7.6vw, 6.25rem)',
              lineHeight: 0.98,
            }}
          >
            {HEADLINE_LINES.map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                {line.map((word, wordIdx) => {
                  const index = lineIdx * 2 + wordIdx;
                  return (
                    <span key={word} className="inline-block overflow-hidden align-bottom pb-[0.06em] mr-[0.22em] last:mr-0">
                      <motion.span
                        className="inline-block"
                        initial={prefersReducedMotion ? false : { y: '115%', opacity: 0 }}
                        animate={{ y: '0%', opacity: 1 }}
                        transition={{
                          duration: 0.95,
                          delay: 0.08 + index * 0.075,
                          ease: EXPO_OUT,
                        }}
                      >
                        {word}
                      </motion.span>
                    </span>
                  );
                })}
              </span>
            ))}
          </h1>

          <motion.p
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.38, ease: EXPO_OUT }}
            className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#9BA1A6] sm:text-lg sm:leading-relaxed"
          >
            Keep everyday USDC in an encrypted pocket, blend payments with decoys, share bearer claim links, and
            prove you can cover a deposit without exposing your balance.
          </motion.p>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.48, ease: EXPO_OUT }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
          >
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
              <Link
                href="/pocket"
                className="group inline-flex items-center gap-2 rounded-full bg-[#F5F6F4] px-7 py-3.5 text-sm font-semibold tracking-[-0.01em] text-obsidian transition-colors hover:bg-white sm:text-[15px]"
              >
                <span>Open Pocket</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
              </Link>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
              <Link
                href="/leak-check"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-7 py-3.5 text-sm font-medium text-[#F5F6F4] transition-colors hover:border-white/25 hover:bg-white/[0.1] sm:text-[15px]"
              >
                <Eye className="h-4 w-4 text-[#10B981]" />
                <span>Inspect Leak Check</span>
              </Link>
            </motion.div>
          </motion.div>
        </div>

        {/* Scroll-linked 3D Perspective Interactive Product Showcase Frame */}
        <div
          ref={stageRef}
          className="mx-auto mt-14 max-w-[1040px] sm:mt-16"
          style={{ perspective: '1200px' }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <motion.div
            style={
              prefersReducedMotion
                ? undefined
                : {
                    rotateX,
                    scale: frameScale,
                    y: frameY,
                    transformStyle: 'preserve-3d',
                  }
            }
            initial={prefersReducedMotion ? false : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.95, delay: 0.56, ease: EXPO_OUT }}
            className="overflow-hidden rounded-[28px] border border-white/12 bg-[#111316] shadow-[0_40px_110px_-24px_rgba(0,0,0,0.9)]"
          >
            {/* App Window Chrome */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#15181C] px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                <span className="ml-2 rounded-full border border-white/[0.08] bg-black/35 px-3 py-0.5 font-mono text-[11px] text-[#9BA1A6]">
                  ushy.app
                </span>
              </div>

              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#9BA1A6]">
                Interactive illustration
              </span>
            </div>

            {/* Interactive Showcase Body */}
            <div className="p-4 sm:p-7">
              {/* Tab Bar with layoutId pill */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Product showcase modes"
                  className="inline-flex flex-wrap gap-1 rounded-full border border-white/10 bg-black/40 p-1"
                >
                  {TABS.map(({ id, label, icon: Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setActiveTab(id);
                          setPaused(true);
                        }}
                        className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors sm:px-4 sm:text-[13px] ${
                          active ? 'text-obsidian' : 'text-[#9BA1A6] hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="hero-showcase-tab"
                            transition={PILL_SPRING}
                            className="absolute inset-0 rounded-full bg-[#F5F6F4]"
                            aria-hidden="true"
                          />
                        )}
                        <Icon className="relative z-10 h-3.5 w-3.5" />
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="hidden text-xs text-[#8A918E] sm:inline">
                  {paused ? 'Paused · click any mode' : 'Auto-cycling · hover to pause'}
                </span>
              </div>

              {/* Animated Panel Content */}
              <div className="mt-5 min-h-[250px]">
                <AnimatePresence mode="wait" initial={false}>
                  {activeTab === 'private' && (
                    <motion.div
                      key="tab-private"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: EXPO_OUT }}
                    >
                      <PrivateSendShowcase active={frameInView && activeTab === 'private'} />
                    </motion.div>
                  )}
                  {activeTab === 'decoy' && (
                    <motion.div
                      key="tab-decoy"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: EXPO_OUT }}
                    >
                      <DecoySendShowcase active={frameInView && activeTab === 'decoy'} />
                    </motion.div>
                  )}
                  {activeTab === 'proof' && (
                    <motion.div
                      key="tab-proof"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: EXPO_OUT }}
                    >
                      <BalanceProofShowcase />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
