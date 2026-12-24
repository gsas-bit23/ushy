import type { CSSProperties } from 'react';

export type UshyLogoVariant = 'light' | 'dark';

interface UshyLogoProps {
  /** Rendered width/height in px. Defaults to 32. */
  size?: number;
  /** Surface the logo sits on: 'light' (solid tile) or 'dark' (tile gets a subtle rim). */
  variant?: UshyLogoVariant;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

/**
 * Ushy brand mark: an obsidian squircle holding a tucked pocket shaped like a
 * shy "U", closed by an inward-curved flap, with an emerald privacy dot kept
 * inside the pocket. Pure vector paths (no text).
 */
export function UshyLogo({ size = 32, variant = 'light', className, style, title }: UshyLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect width="64" height="64" rx="16" fill="#0A0B0D" />
      {variant === 'dark' ? (
        <rect x="1" y="1" width="62" height="62" rx="15" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="2" />
      ) : null}
      {/* Inward-curved flap / visor closing the pocket */}
      <path
        d="M14 17C20 17 25.5 22 32 22C38.5 22 44 17 50 17V22.5C44 22.5 38.5 27.5 32 27.5C25.5 27.5 20 22.5 14 22.5Z"
        fill="#F5F6F4"
      />
      {/* Pocket body shaped like a tucked "U" */}
      <path
        fillRule="evenodd"
        d="M17.5 28.5H46.5V36.5C46.5 44.8 40.1 51 32 51C23.9 51 17.5 44.8 17.5 36.5Z M23.5 33.5V36.3C23.5 41.3 27.2 45 32 45C36.8 45 40.5 41.3 40.5 36.3V33.5Z"
        fill="#F5F6F4"
      />
      {/* Emerald privacy dot kept inside the pocket */}
      <circle cx="32" cy="36.5" r="3.6" fill="#10B981" />
    </svg>
  );
}
