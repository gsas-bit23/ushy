'use client';

import type { CSSProperties } from 'react';

export type UshyLogoVariant = 'emerald' | 'mono-white' | 'mono-black';
export type UshyLogoSurface = 'dark' | 'light';

interface UshyLogoProps {
  /** Rendered width/height of the mark in px. Defaults to 28. */
  size?: number;
  /** Fill colorway for the flat Folded Pocket mark. Defaults to 'emerald'. */
  variant?: UshyLogoVariant;
  /** Surface color behind the lockup; controls wordmark ink when markOnly is false. */
  surface?: UshyLogoSurface;
  /** When true (default), renders only the flat Folded Pocket SVG mark. When false, renders mark + Geist SemiBold wordmark lockup. */
  markOnly?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

const MARK_FILL: Record<UshyLogoVariant, string> = {
  emerald: '#10B981',
  'mono-white': '#FFFFFF',
  'mono-black': '#09090B',
};

/**
 * Ushy Option A — Folded Pocket flat grid-built brand mark.
 * Drawn as two plain filled paths (pocket body + folded corner flap) separated
 * by the diagonal fold gap, with no SVG mask, so the fold stays visible even
 * when a browser force-dark mode recolors mask contents.
 */
export function UshyLogo({
  size = 28,
  variant = 'emerald',
  surface = 'dark',
  markOnly = true,
  className,
  style,
  title,
}: UshyLogoProps) {
  const fill = MARK_FILL[variant];
  const wordmarkColor = surface === 'dark' ? '#FFFFFF' : '#09090B';

  const mark = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={markOnly ? className : 'shrink-0'}
      style={markOnly ? style : undefined}
      role={markOnly && title ? 'img' : undefined}
      aria-label={markOnly ? title : undefined}
      aria-hidden={markOnly && title ? undefined : true}
    >
      {markOnly && title ? <title>{title}</title> : null}
      <path
        d="M10 10 H24 V11 L45 32 H54 V40 A14 14 0 0 1 40 54 H24 A14 14 0 0 1 10 40 Z"
        fill={fill}
      />
      <path d="M30 10 H54 V27 H47 Z" fill={fill} />
    </svg>
  );

  if (markOnly) {
    return mark;
  }

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none ${className ?? ''}`}
      style={style}
      aria-label={title}
    >
      {mark}
      <span
        className="font-sans font-semibold tracking-[-0.03em] leading-none transition-colors"
        style={{
          color: wordmarkColor,
          fontSize: Math.round(size * 0.64),
        }}
      >
        Ushy
      </span>
    </span>
  );
}
