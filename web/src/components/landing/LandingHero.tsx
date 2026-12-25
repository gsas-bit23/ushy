'use client';

import { ArrowRight, Eye } from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { LivePulseDot } from '@/components/LivePulseDot';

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

export function LandingHero() {
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });

  const mediaY = useTransform(scrollYProgress, [0, 1], ['0%', '10%']);
  const dimOpacity = useTransform(scrollYProgress, [0, 1], [0, 0.48]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (prefersReducedMotion) {
      video.pause();
      return;
    }
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked by browser policy; poster frame stays visible.
      });
    }
  }, [prefersReducedMotion]);

  return (
    <section
      ref={heroRef}
      id="landing-hero"
      className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-[#09090B] text-white"
    >
      {/* Full-bleed real-media hero film layer */}
      <motion.div
        aria-hidden="true"
        initial={prefersReducedMotion ? false : { scale: 1.06 }}
        animate={{ scale: 1 }}
        transition={{ duration: 1.8, ease: EXPO_OUT }}
        style={prefersReducedMotion ? undefined : { y: mediaY }}
        className="pointer-events-none absolute inset-0 z-0 will-change-transform"
      >
        {prefersReducedMotion ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/media/hero-film.webp"
            alt=""
            className="h-full w-full object-cover object-[70%_center] lg:object-[60%_center]"
          />
        ) : (
          <video
            ref={videoRef}
            poster="/media/hero-film.webp"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            className="h-full w-full object-cover object-[70%_center] lg:object-[60%_center]"
          >
            <source src="/media/hero-film.webm" type="video/webm" />
            <source src="/media/hero-film.mp4" type="video/mp4" />
          </video>
        )}
      </motion.div>

      {/* Editorial dark scrim: calm negative space on left, monolith unobstructed on right */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#09090B]/92 via-[#09090B]/62 to-[#09090B]/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-[#09090B] via-transparent to-[#09090B]/45"
      />

      {/* Scroll-driven dim overlay */}
      <motion.div
        aria-hidden="true"
        style={prefersReducedMotion ? { opacity: 0 } : { opacity: dimOpacity }}
        className="pointer-events-none absolute inset-0 z-[2] bg-[#09090B]"
      />

      {/* Main left-aligned editorial typography */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1240px] flex-1 items-center px-4 pb-12 pt-28 sm:px-8 sm:pt-32">
        <div className="max-w-[600px]">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EXPO_OUT }}
            className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white/85 backdrop-blur-md"
          >
            <LivePulseDot tone="bright" label="Live on BSC Testnet" />
          </motion.div>

          <h1
            className="mt-7 font-semibold tracking-[-0.045em] text-white"
            style={{
              fontSize: 'clamp(2.9rem, 6.4vw, 5.5rem)',
              lineHeight: 0.97,
            }}
          >
            {HEADLINE_LINES.map((line, lineIdx) => (
              <span key={lineIdx} className="block">
                {line.map((word, wordIdx) => {
                  const index = lineIdx * 2 + wordIdx;
                  return (
                    <span
                      key={word}
                      className="mr-[0.22em] inline-block overflow-hidden pb-[0.06em] align-bottom last:mr-0"
                    >
                      <motion.span
                        className="inline-block"
                        initial={prefersReducedMotion ? false : { y: '115%', opacity: 0 }}
                        animate={{ y: '0%', opacity: 1 }}
                        transition={{
                          duration: 0.92,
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
            transition={{ duration: 0.82, delay: 0.36, ease: EXPO_OUT }}
            className="mt-6 max-w-[460px] text-base leading-relaxed text-white/75 sm:text-lg sm:leading-relaxed"
          >
            Keep your balance to yourself, send quietly, and prove only what you choose.
          </motion.p>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.82, delay: 0.46, ease: EXPO_OUT }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
              <Link
                href="/pocket"
                className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-semibold tracking-[-0.01em] text-[#09090B] shadow-[0_12px_32px_-10px_rgba(255,255,255,0.3)] transition-colors hover:bg-[#F4F4F5] sm:text-[15px]"
              >
                <span>Open Pocket</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
              </Link>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={PILL_SPRING}>
              <Link
                href="/leak-check"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.07] px-7 py-3.5 text-sm font-medium text-white backdrop-blur-md transition-colors hover:border-white/35 hover:bg-white/[0.13] sm:text-[15px]"
              >
                <Eye className="h-4 w-4 text-[#10B981]" />
                <span>See what stays hidden</span>
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
