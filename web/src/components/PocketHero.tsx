'use client';

import { ArrowRight, Eye, Lock, Send, ShieldCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { LivePulseDot } from './LivePulseDot';

const HERO_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.075,
      delayChildren: 0.02,
    },
  },
};

const HERO_ITEM = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring' as const,
      stiffness: 360,
      damping: 30,
      mass: 0.8,
    },
  },
};

const BUTTON_SPRING = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 28,
};

const DECOY_PATHS = [
  'M 42 66 C 110 66, 134 22, 266 22',
  'M 42 66 C 114 66, 140 66, 266 66',
  'M 42 66 C 110 66, 134 110, 266 110',
] as const;

const DECOY_ENDPOINTS = [
  { cy: 22, label: 'Wallet A' },
  { cy: 66, label: 'Wallet B' },
  { cy: 110, label: 'Wallet C' },
] as const;

export function PocketHero() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section className="overflow-hidden rounded-3xl border border-border-soft bg-surface p-5 shadow-xs sm:p-7">
      <motion.div
        variants={HERO_CONTAINER}
        initial="hidden"
        animate="visible"
        className="space-y-6"
      >
        {/* Top copy & CTAs */}
        <div className="space-y-4">
          <motion.div variants={HERO_ITEM} className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-sage/20 bg-sage-soft/80 px-3 py-1 text-[11px] font-medium text-sage-dark">
              <LivePulseDot label="Live on BSC Testnet" />
            </span>
          </motion.div>

          <motion.div variants={HERO_ITEM} className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Quiet balances, your pace
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
              Keep everyday USDC in a private pocket so balances and transfers stay hidden from public block explorers,
              blend payments with decoys, or prove you can cover a deposit without exposing your wallet.
            </p>
          </motion.div>

          <motion.div variants={HERO_ITEM} className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={BUTTON_SPRING}>
              <Link
                href="/send"
                className="inline-flex items-center gap-2 rounded-full bg-sage px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-sage-dark sm:text-sm"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send quietly</span>
                <ArrowRight className="h-3.5 w-3.5 opacity-80" />
              </Link>
            </motion.div>

            <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={BUTTON_SPRING}>
              <Link
                href="/prove"
                className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-sage/40 hover:text-sage-dark sm:text-sm"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-sage" />
                <span>Prove balance</span>
              </Link>
            </motion.div>

            <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={BUTTON_SPRING}>
              <Link
                href="/leak-check"
                className="inline-flex items-center gap-1.5 rounded-full border border-transparent px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink sm:text-sm"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Leak Check</span>
              </Link>
            </motion.div>
          </motion.div>
        </div>

        {/* Motion Graphic Container */}
        <motion.div
          variants={HERO_ITEM}
          className="rounded-2xl border border-border-soft/90 bg-canvas p-4 sm:p-5"
        >
          <div className="grid gap-4 md:grid-cols-2">
            {/* Visual A: Public transfer ($1,200) vs Ushy sealed transfer */}
            <div className="flex flex-col justify-between rounded-2xl border border-border-soft bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Public transfer vs Ushy</span>
                <span className="text-[11px] text-ink-muted">Amount privacy</span>
              </div>

              <div className="mt-4 space-y-4">
                {/* Public lane */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-ink-muted">Standard transfer</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-medium text-amber-ink">
                      <Eye className="h-2.5 w-2.5" />
                      <span>Broadcasts $1,200</span>
                    </span>
                  </div>

                  <div className="relative flex h-11 items-center rounded-xl border border-amber-ink/15 bg-amber-soft/35 px-3 overflow-hidden">
                    {/* Track SVG */}
                    <svg
                      viewBox="0 0 260 32"
                      className="h-8 w-full overflow-visible"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle cx="8" cy="16" r="4" fill="#d4b47c" />
                      <line
                        x1="14"
                        y1="16"
                        x2="246"
                        y2="16"
                        stroke="#c7a86f"
                        strokeOpacity="0.45"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                      />
                      <circle cx="252" cy="16" r="4" fill="#d4b47c" />
                    </svg>

                    {/* Visible travelling $1,200 tag + gentle broadcast ring */}
                    <motion.div
                      className="pointer-events-none absolute left-6 flex items-center justify-center"
                      initial={prefersReducedMotion ? { x: 76, opacity: 1 } : { x: 0, opacity: 0 }}
                      animate={
                        prefersReducedMotion
                          ? { x: 76, opacity: 1 }
                          : {
                              x: [0, 148],
                              opacity: [0, 1, 1, 1, 0],
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? undefined
                          : {
                              duration: 4.8,
                              ease: 'easeInOut',
                              repeat: Infinity,
                              repeatDelay: 0.6,
                              times: [0, 0.14, 0.5, 0.86, 1],
                            }
                      }
                    >
                      {!prefersReducedMotion && (
                        <motion.span
                          className="absolute inset-0 rounded-full border border-amber-ink/35"
                          animate={{ scale: [1, 1.55], opacity: [0.55, 0] }}
                          transition={{
                            duration: 2.2,
                            ease: 'easeOut',
                            repeat: Infinity,
                          }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative rounded-full border border-amber-ink/30 bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-ink shadow-xs">
                        $1,200
                      </span>
                    </motion.div>
                  </div>
                </div>

                {/* Ushy sealed lane */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-sage-dark">Ushy Private Pocket</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-medium text-sage-dark">
                      <Lock className="h-2.5 w-2.5" />
                      <span>Sealed in transit</span>
                    </span>
                  </div>

                  <div className="relative flex h-11 items-center rounded-xl border border-sage/25 bg-sage-soft/45 px-3 overflow-hidden">
                    <svg
                      viewBox="0 0 260 32"
                      className="h-8 w-full overflow-visible"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle cx="8" cy="16" r="4" fill="#3d6356" />
                      <motion.line
                        x1="14"
                        y1="16"
                        x2="246"
                        y2="16"
                        stroke="#3d6356"
                        strokeOpacity="0.45"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                        animate={prefersReducedMotion ? undefined : { strokeDashoffset: [16, 0] }}
                        transition={
                          prefersReducedMotion
                            ? undefined
                            : { duration: 1.8, ease: 'linear', repeat: Infinity }
                        }
                      />
                      <circle cx="252" cy="16" r="4" fill="#3d6356" />
                    </svg>

                    {/* Plaintext $1,200 enters from left and disappears behind the veil */}
                    {!prefersReducedMotion && (
                      <motion.div
                        className="pointer-events-none absolute left-5"
                        initial={{ x: 0, opacity: 0, scale: 0.95 }}
                        animate={{
                          x: [0, 56],
                          opacity: [0, 0.9, 0],
                          scale: [0.95, 1, 0.9],
                        }}
                        transition={{
                          duration: 4.8,
                          ease: 'easeInOut',
                          repeat: Infinity,
                          repeatDelay: 0.6,
                          times: [0, 0.22, 0.36],
                        }}
                      >
                        <span className="rounded-full border border-border-soft bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                          $1,200
                        </span>
                      </motion.div>
                    )}

                    {/* Moving translucent sage shield/veil sealing the amount */}
                    <motion.div
                      className="pointer-events-none absolute left-14 flex items-center gap-1.5 rounded-full border border-sage/40 bg-sage-soft/85 px-2.5 py-1 shadow-xs backdrop-blur-[2px]"
                      initial={prefersReducedMotion ? { x: 44, opacity: 1 } : { x: 0, opacity: 0 }}
                      animate={
                        prefersReducedMotion
                          ? { x: 44, opacity: 1 }
                          : {
                              x: [0, 108],
                              opacity: [0, 1, 1, 1, 0],
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? undefined
                          : {
                              duration: 4.8,
                              ease: 'easeInOut',
                              repeat: Infinity,
                              repeatDelay: 0.6,
                              times: [0.16, 0.32, 0.6, 0.88, 1],
                            }
                      }
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3.5 w-3.5 shrink-0"
                        fill="none"
                        aria-hidden="true"
                      >
                        <motion.path
                          d="M8 1.75L3 3.75V7.6C3 10.75 5.1 13.3 8 14.25C10.9 13.3 13 10.75 13 7.6V3.75L8 1.75Z"
                          fill="#3d6356"
                          fillOpacity="0.16"
                          stroke="#3d6356"
                          strokeWidth="1.35"
                          strokeLinejoin="round"
                          initial={prefersReducedMotion ? false : { pathLength: 0.2 }}
                          animate={
                            prefersReducedMotion
                              ? { pathLength: 1 }
                              : { pathLength: [0.25, 1, 1] }
                          }
                          transition={
                            prefersReducedMotion
                              ? undefined
                              : {
                                  duration: 4.8,
                                  ease: 'easeInOut',
                                  repeat: Infinity,
                                  repeatDelay: 0.6,
                                  times: [0.16, 0.45, 1],
                                }
                          }
                        />
                        <circle cx="8" cy="8" r="1.4" fill="#3d6356" />
                      </svg>
                      <span className="font-mono text-[10px] font-medium tracking-widest text-sage-dark">
                        ••••••
                      </span>
                    </motion.div>
                  </div>
                </div>
              </div>
            </div>

            {/* Visual B: 3-Way Decoy Send (3 completely identical animated paths) */}
            <div className="flex flex-col justify-between rounded-2xl border border-border-soft bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Decoy Send</span>
                <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-medium text-sage-dark">
                  3 identical paths
                </span>
              </div>

              <div className="mt-2 flex items-center justify-center">
                <svg
                  viewBox="0 0 320 132"
                  className="h-[132px] w-full max-w-[330px] overflow-visible"
                  fill="none"
                  role="img"
                  aria-label="Illustration of one private payment splitting along three identical animated paths"
                >
                  {/* Base identical guide paths */}
                  {DECOY_PATHS.map((d, idx) => (
                    <path
                      key={`base-${idx}`}
                      d={d}
                      stroke="#3d6356"
                      strokeOpacity="0.22"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  ))}

                  {/* Identical travelling sealed pulse on all 3 paths */}
                  {DECOY_PATHS.map((d, idx) => (
                    <motion.path
                      key={`pulse-${idx}`}
                      d={d}
                      stroke="#3d6356"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeDasharray="28 240"
                      initial={prefersReducedMotion ? { strokeDashoffset: 110, opacity: 0.7 } : { strokeDashoffset: 268, opacity: 0 }}
                      animate={
                        prefersReducedMotion
                          ? { strokeDashoffset: 110, opacity: 0.7 }
                          : {
                              strokeDashoffset: [268, 0],
                              opacity: [0, 0.95, 0.95, 0],
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? undefined
                          : {
                              duration: 3.2,
                              ease: 'easeInOut',
                              repeat: Infinity,
                              repeatDelay: 0.7,
                              times: [0, 0.12, 0.85, 1],
                            }
                      }
                    />
                  ))}

                  {/* Origin node (Your Pocket) */}
                  <g>
                    {!prefersReducedMotion && (
                      <motion.circle
                        cx="42"
                        cy="66"
                        r="16"
                        stroke="#3d6356"
                        strokeOpacity="0.3"
                        strokeWidth="1.2"
                        animate={{ scale: [0.95, 1.25, 0.95], opacity: [0.45, 0, 0.45] }}
                        transition={{ duration: 3.9, ease: 'easeInOut', repeat: Infinity }}
                        style={{ transformOrigin: '42px 66px' }}
                      />
                    )}
                    <circle cx="42" cy="66" r="14" fill="#eaf1ee" stroke="#3d6356" strokeWidth="1.5" />
                    {/* Small lock icon inside origin */}
                    <path
                      d="M39.5 65.5V64a2.5 2.5 0 0 1 5 0v1.5"
                      stroke="#2f4f44"
                      strokeWidth="1.35"
                      strokeLinecap="round"
                    />
                    <rect x="38.2" y="65.5" width="7.6" height="5.4" rx="1.4" fill="#2f4f44" />
                    <text
                      x="42"
                      y="92"
                      textAnchor="middle"
                      fill="#5a615d"
                      fontSize="9.5"
                      fontFamily="ui-sans-serif, system-ui, sans-serif"
                    >
                      Pocket
                    </text>
                  </g>

                  {/* 3 identical destination nodes */}
                  {DECOY_ENDPOINTS.map(({ cy, label }) => (
                    <g key={label}>
                      {!prefersReducedMotion && (
                        <motion.circle
                          cx="266"
                          cy={cy}
                          r="9"
                          stroke="#3d6356"
                          strokeWidth="1.25"
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: [0.85, 1.45, 0.85], opacity: [0, 0.45, 0] }}
                          transition={{
                            duration: 3.2,
                            delay: 2.35,
                            repeatDelay: 0.7,
                            ease: 'easeOut',
                            repeat: Infinity,
                          }}
                          style={{ transformOrigin: `266px ${cy}px` }}
                        />
                      )}
                      <circle cx="266" cy={cy} r="7.5" fill="#eaf1ee" stroke="#3d6356" strokeWidth="1.4" />
                      <circle cx="266" cy={cy} r="2.5" fill="#3d6356" />
                      <text
                        x="280"
                        y={cy + 3.5}
                        fill="#5a615d"
                        fontSize="9.5"
                        fontFamily="ui-sans-serif, system-ui, sans-serif"
                      >
                        {label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>

              <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                Every leg carries an identical encrypted shape — onlookers cannot tell which path holds the amount.
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-soft/70 pt-2.5 text-[11px] text-ink-muted">
            <span className="font-medium uppercase tracking-wider text-ink-muted/85">Illustration</span>
            <span>Amounts stay encrypted · Wallet addresses and timing remain public</span>
          </div>
        </motion.div>
      </motion.div>
    </section>
  );
}
