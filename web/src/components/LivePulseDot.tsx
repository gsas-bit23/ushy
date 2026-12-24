'use client';

import { motion, useReducedMotion } from 'motion/react';

export function LivePulseDot({
  label,
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className="relative flex h-2.5 w-2.5 items-center justify-center" aria-hidden="true">
        {!prefersReducedMotion && (
          <motion.span
            className="absolute inset-0 rounded-full bg-sage/45"
            initial={{ scale: 0.9, opacity: 0.55 }}
            animate={{ scale: [0.9, 2.05, 0.9], opacity: [0.55, 0, 0.55] }}
            transition={{
              duration: 3.4,
              ease: 'easeInOut',
              repeat: Infinity,
            }}
          />
        )}
        <span className="relative h-2 w-2 rounded-full bg-sage" />
      </span>
      {label && <span>{label}</span>}
    </span>
  );
}
