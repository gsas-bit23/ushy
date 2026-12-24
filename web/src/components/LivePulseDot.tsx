'use client';

import { motion, useReducedMotion } from 'motion/react';

export function LivePulseDot({
  label,
  className = '',
  tone = 'emerald',
}: {
  label?: string;
  className?: string;
  tone?: 'emerald' | 'bright';
}) {
  const prefersReducedMotion = useReducedMotion();
  const dotColor = tone === 'bright' ? 'bg-[#10B981]' : 'bg-sage';
  const ringColor = tone === 'bright' ? 'bg-[#10B981]/50' : 'bg-sage/45';

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className="relative flex h-2.5 w-2.5 items-center justify-center" aria-hidden="true">
        {!prefersReducedMotion && (
          <motion.span
            className={`absolute inset-0 rounded-full ${ringColor}`}
            initial={{ scale: 0.9, opacity: 0.55 }}
            animate={{ scale: [0.9, 2.1, 0.9], opacity: [0.55, 0, 0.55] }}
            transition={{
              duration: 3,
              ease: 'easeInOut',
              repeat: Infinity,
            }}
          />
        )}
        <span className={`relative h-2 w-2 rounded-full ${dotColor}`} />
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}
