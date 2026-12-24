'use client';

import { useId, type CSSProperties } from 'react';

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
 * Uses React useId() for its SVG mask so multiple instances on the same page
 * never collide on mask IDs.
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
  const maskId = useId();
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
      <mask id={maskId}>
        <rect width="64" height="64" fill="white" />
        <path d="M24 10 H30 L47 27 H54 V32 H45 L24 11 Z" fill="black" />
      </mask>
      <g fill={fill} mask={`url(#${maskId})`}>
        <path d="M10 10 H54 V40 A14 14 0 0 1 40 54 H24 A14 14 0 0 1 10 40 Z" />
      </g>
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
