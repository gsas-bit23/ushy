'use client';

import { motion, useReducedMotion } from 'motion/react';

interface SealingEnvelopeProps {
  mode: 'seal' | 'reveal';
  label?: string;
  sublabel?: string;
}

/**
 * Calm, geometric SVG motion showing a private envelope sealing with a lock
 * (when a claim link is created) or gently opening/verifying (when loaded or claimed).
 */
export function SealingEnvelope({ mode, label, sublabel }: SealingEnvelopeProps) {
  const prefersReducedMotion = useReducedMotion();
  const isSeal = mode === 'seal';

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sage/25 bg-surface shadow-xs">
        <svg
          viewBox="0 0 48 48"
          className="h-9 w-9 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Envelope body */}
          <motion.rect
            x="7"
            y="14"
            width="34"
            height="23"
            rx="4"
            fill="#eaf1ee"
            stroke="#3d6356"
            strokeWidth="1.6"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Inner letter peek (slides down on seal, lifts subtly on reveal) */}
          <motion.rect
            x="12"
            y="12"
            width="24"
            height="14"
            rx="2.5"
            fill="#fdfcfa"
            stroke="#3d6356"
            strokeOpacity="0.35"
            strokeWidth="1.2"
            initial={
              prefersReducedMotion
                ? false
                : { y: isSeal ? -5 : 4, opacity: isSeal ? 0.95 : 0.4 }
            }
            animate={{
              y: isSeal ? 3 : -3,
              opacity: isSeal ? 0.65 : 1,
            }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Envelope bottom fold lines */}
          <path
            d="M8.5 35.5L20 25.5M39.5 35.5L28 25.5"
            stroke="#3d6356"
            strokeOpacity="0.28"
            strokeWidth="1.3"
            strokeLinecap="round"
          />

          {/* Top envelope flap */}
          <motion.path
            d={isSeal ? 'M8 15.5L24 27.5L40 15.5' : 'M8 15.5L24 8.5L40 15.5'}
            stroke="#3d6356"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={isSeal ? '#eaf1ee' : '#fdfcfa'}
            fillOpacity={isSeal ? 0.9 : 0.7}
            initial={prefersReducedMotion ? false : { pathLength: 0.2, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Center sage seal / lock badge */}
          <motion.g
            initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 26,
              delay: 0.25,
            }}
            style={{ transformOrigin: '24px 27px' }}
          >
            <circle cx="24" cy="27" r="6.5" fill="#3d6356" />
            {isSeal ? (
              <>
                {/* Closed lock shackle + body */}
                <path
                  d="M22.2 26.2V25a1.8 1.8 0 0 1 3.6 0v1.2"
                  stroke="#fdfcfa"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
                <rect x="21.2" y="26.2" width="5.6" height="4" rx="1" fill="#fdfcfa" />
              </>
            ) : (
              /* Crisp checkmark for verified/revealed link */
              <motion.path
                d="M21.2 27.1l1.9 1.9 3.8-4"
                stroke="#fdfcfa"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={prefersReducedMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.4, delay: 0.35, ease: 'easeOut' }}
              />
            )}
          </motion.g>
        </svg>
      </div>

      {(label || sublabel) && (
        <div className="min-w-0">
          {label && <p className="text-xs font-semibold text-sage-dark">{label}</p>}
          {sublabel && <p className="mt-0.5 text-xs text-ink-muted">{sublabel}</p>}
        </div>
      )}
    </div>
  );
}
