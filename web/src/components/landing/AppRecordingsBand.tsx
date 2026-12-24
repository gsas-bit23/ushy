'use client';

import { ArrowRight, Eye, Send, Wallet } from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

type RecordingId = 'pocket' | 'send' | 'leak-check';

interface RecordingTab {
  id: RecordingId;
  label: string;
  shortLabel: string;
  title: string;
  description: string;
  bullets: readonly string[];
  href: string;
  ctaLabel: string;
  mediaBase: string;
  icon: typeof Wallet;
}

const RECORDING_TABS: readonly RecordingTab[] = [
  {
    id: 'pocket',
    label: 'Pocket & Shield',
    shortLabel: 'Pocket',
    title: 'Hold everyday USDC out of sight.',
    description:
      'Wrap public USDC 1:1 into your encrypted cUSDC pocket. Balances stay hidden on block explorers, decryptable only by your connected wallet — and unwrap back anytime.',
    bullets: [
      'Local client-side balance decryption via Zama FHE',
      '1:1 wrap and unwrap between USDC and cUSDC',
      'No custodial accounts or server-side keys',
    ],
    href: '/pocket',
    ctaLabel: 'Open Pocket',
    mediaBase: '/media/app-pocket',
    icon: Wallet,
  },
  {
    id: 'send',
    label: 'Private & Decoy Send',
    shortLabel: 'Send',
    title: 'Send quietly, or blend into a crowd.',
    description:
      'Transfer encrypted amounts directly to a recipient, fan out across 3 identical legs with two $0 decoys in one transaction, or generate a bearer claim link with the key kept in the URL fragment.',
    bullets: [
      'Direct private send with zero plaintext amounts in logs',
      '3-way uniform decoy batching in a single transaction',
      'Open claim links reclaimable by you if they expire',
    ],
    href: '/send',
    ctaLabel: 'Try Private Send',
    mediaBase: '/media/app-send',
    icon: Send,
  },
  {
    id: 'leak-check',
    label: 'On-Chain Leak Check',
    shortLabel: 'Leak Check',
    title: 'Inspect every log that lands on-chain.',
    description:
      'Compare standard public ERC-20 events against Ushy’s compiled contract ABIs, audit exact BSC Testnet gas receipts, or paste any live chain 97 transaction hash to decode its logs directly from RPC.',
    bullets: [
      'Side-by-side ABI event schema comparison',
      'Live chain 97 RPC transaction receipt decoder',
      'Honest checklist of metadata that still stays public',
    ],
    href: '/leak-check',
    ctaLabel: 'Open Leak Check',
    mediaBase: '/media/app-leak-check',
    icon: Eye,
  },
];

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.78,
};

export function AppRecordingsBand() {
  const prefersReducedMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<RecordingId>('pocket');
  const [inViewport, setInViewport] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const phoneStageRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<RecordingId, HTMLVideoElement | null>>({
    pocket: null,
    send: null,
    'leak-check': null,
  });

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'center center'],
  });
  const phoneRiseY = useTransform(scrollYProgress, [0, 1], [36, 0]);

  useEffect(() => {
    const el = phoneStageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setInViewport(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    for (const tab of RECORDING_TABS) {
      const video = videoRefs.current[tab.id];
      if (!video) continue;
      const shouldPlay = inViewport && !prefersReducedMotion && tab.id === activeId;
      if (shouldPlay) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay blocked; poster stays visible
          });
        }
      } else {
        video.pause();
      }
    }
  }, [activeId, inViewport, prefersReducedMotion]);

  const currentTab = RECORDING_TABS.find((t) => t.id === activeId) ?? RECORDING_TABS[0];

  return (
    <section
      ref={sectionRef}
      className="border-b border-border-soft bg-[#FAFAFA] py-24 sm:py-32"
    >
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        {/* Top section heading & mode selector */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">
              Live Product Capture
            </p>
            <h2 className="mt-3.5 text-3xl font-semibold tracking-[-0.04em] leading-[1.04] text-[#09090B] sm:text-5xl">
              See it work. Real app, <span className="whitespace-nowrap">60&nbsp;fps.</span>
            </h2>
          </div>

          {/* 3-mode interactive tab switcher with spring pill */}
          <div
            role="tablist"
            aria-label="App recording views"
            className="inline-flex w-full max-w-full flex-wrap gap-1 rounded-2xl border border-border-soft bg-white p-1.5 shadow-2xs sm:w-auto sm:rounded-full"
          >
            {RECORDING_TABS.map(({ id, label, shortLabel, icon: Icon }) => {
              const active = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveId(id)}
                  className={`relative inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors sm:flex-initial sm:rounded-full sm:px-4 sm:text-[13px] ${
                    active ? 'text-white' : 'text-ink-muted hover:text-[#09090B]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="app-recording-tab-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-xl bg-[#09090B] sm:rounded-full"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                  <span className="relative z-10 hidden sm:inline">{label}</span>
                  <span className="relative z-10 sm:hidden">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main showcase split: Chamfered titanium phone + Editorial copy */}
        <div className="mt-14 grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Centerpiece dark chamfered titanium phone frame */}
          <div ref={phoneStageRef} className="flex justify-center lg:col-span-6">
            <motion.div
              style={prefersReducedMotion ? undefined : { y: phoneRiseY }}
              className="relative w-full max-w-[300px] sm:max-w-[332px] will-change-transform"
            >
              {/* Soft architectural studio shadow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-6 -bottom-8 top-10 rounded-[56px] bg-[radial-gradient(ellipse_at_center,rgba(9,9,11,0.22),transparent_70%)] blur-2xl"
              />

              {/* Subtle hardware side buttons */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-[3px] top-[18%] h-10 w-[3px] rounded-l-sm bg-gradient-to-b from-[#3F4248] via-[#26282C] to-[#17181B]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-[3px] top-[28%] h-12 w-[3px] rounded-l-sm bg-gradient-to-b from-[#3F4248] via-[#26282C] to-[#17181B]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-[3px] top-[23%] h-16 w-[3px] rounded-r-sm bg-gradient-to-b from-[#3F4248] via-[#26282C] to-[#17181B]"
              />

              {/* Outer chamfered titanium shell */}
              <div className="relative rounded-[48px] bg-gradient-to-b from-[#34373D] via-[#1C1D21] to-[#101114] p-[2.5px] shadow-[0_34px_70px_-24px_rgba(9,9,11,0.45),0_12px_28px_-14px_rgba(9,9,11,0.3)]">
                {/* Inner bezel */}
                <div className="relative rounded-[45.5px] bg-[#0B0C0E] p-[9px] ring-1 ring-inset ring-white/[0.08]">
                  {/* Top metallic specular rim */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
                  />

                  {/* Screen viewport (exact 390 / 844 aspect ratio) */}
                  <div className="relative aspect-[390/844] w-full overflow-hidden rounded-[37px] bg-[#F3F4F2] ring-1 ring-black/40">
                    {RECORDING_TABS.map((tab) => {
                      const isActive = tab.id === activeId;
                      return (
                        <div
                          key={tab.id}
                          aria-hidden={!isActive}
                          className={`absolute inset-0 transition-opacity duration-300 ${
                            isActive ? 'z-10 opacity-100' : 'z-0 pointer-events-none opacity-0'
                          }`}
                        >
                          {prefersReducedMotion ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={`${tab.mediaBase}.webp`}
                              alt={`${tab.label} screen recording`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <video
                              ref={(node) => {
                                videoRefs.current[tab.id] = node;
                              }}
                              poster={`${tab.mediaBase}.webp`}
                              muted
                              loop
                              playsInline
                              preload={isActive ? 'auto' : 'metadata'}
                              aria-label={`${tab.label} screen recording`}
                              className="h-full w-full object-cover"
                            >
                              <source src={`${tab.mediaBase}.webm`} type="video/webm" />
                              <source src={`${tab.mediaBase}.mp4`} type="video/mp4" />
                            </video>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Right editorial description & route CTA */}
          <div className="lg:col-span-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={currentTab.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.32, ease: EXPO_OUT }}
                className="space-y-6"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-white px-3.5 py-1.5 text-xs font-medium text-[#09090B]">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  <span>{currentTab.label}</span>
                  <span className="text-ink-muted">·</span>
                  <span className="font-mono text-[11px] text-ink-muted">60 fps capture</span>
                </div>

                <h3 className="text-3xl font-semibold tracking-[-0.035em] leading-[1.08] text-[#09090B] sm:text-4xl">
                  {currentTab.title}
                </h3>

                <p className="max-w-lg text-base leading-relaxed text-ink-muted">
                  {currentTab.description}
                </p>

                <ul className="space-y-3 border-t border-border-soft pt-6 text-sm text-[#09090B]">
                  {currentTab.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                      />
                      <span className="leading-relaxed">{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <motion.div whileHover={{ y: -1.5 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
                    <Link
                      href={currentTab.href}
                      className="group inline-flex items-center gap-2 rounded-full bg-[#09090B] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#1F2227]"
                    >
                      <span>{currentTab.ctaLabel}</span>
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                    </Link>
                  </motion.div>

                  <Link
                    href="/docs"
                    className="inline-flex items-center rounded-full border border-border-soft bg-white px-5 py-3.5 text-sm font-medium text-[#09090B] transition-colors hover:border-[#09090B]/25 hover:bg-surface-muted"
                  >
                    Read the Guide
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
