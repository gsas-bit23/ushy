'use client';

import { BookOpen, Eye, Send, ShieldCheck, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { WalletButton } from './WalletButton';

const PRIMARY_TABS = [
  { href: '/', label: 'Pocket', icon: Wallet },
  { href: '/send', label: 'Send', icon: Send },
  { href: '/prove', label: 'Prove', icon: ShieldCheck },
] as const;

const SECONDARY_LINKS = [
  { href: '/leak-check', label: 'Leak Check', icon: Eye },
  { href: '/docs', label: 'Guide', icon: BookOpen },
] as const;

function isTabActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/send') return pathname.startsWith('/send') || pathname.startsWith('/claim');
  return pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-border-soft bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sage text-sm font-semibold tracking-tight text-white">
                u
              </span>
              <div className="leading-tight">
                <span className="block text-base font-semibold tracking-tight text-ink">Ushy</span>
                <span className="hidden text-[11px] text-ink-muted sm:block">quiet money on BNB</span>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
              {PRIMARY_TABS.map(({ href, label }) => {
                const active = isTabActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? 'bg-sage-soft text-sage-dark'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1 sm:flex">
              {SECONDARY_LINKS.map(({ href, label, icon: Icon }) => {
                const active = pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-surface-muted text-ink'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
            <WalletButton />
          </div>
        </div>

        {/* Mobile secondary strip for Leak Check + Guide */}
        <div className="flex items-center justify-center gap-3 border-t border-border-soft/70 px-4 py-1.5 sm:hidden">
          {SECONDARY_LINKS.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
                  active ? 'bg-surface-muted text-ink' : 'text-ink-muted'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-28 pt-6 sm:px-6 sm:pb-16 sm:pt-8">{children}</main>

      {/* Mobile bottom 3-tab bar */}
      <nav
        aria-label="Mobile tabs"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border-soft bg-surface/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 py-2">
          {PRIMARY_TABS.map(({ href, label, icon: Icon }) => {
            const active = isTabActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex flex-col items-center gap-1 rounded-2xl py-1.5 text-xs font-medium transition ${
                  active ? 'bg-sage-soft text-sage-dark' : 'text-ink-muted'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
