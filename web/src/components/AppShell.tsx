'use client';

import { ArrowUpRight, BookOpen, Eye, Menu, Send, ShieldCheck, Wallet, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { LivePulseDot } from './LivePulseDot';
import { PageTransition } from './PageTransition';
import { WalletButton } from './WalletButton';

const NAV_LINKS = [
  { href: '/pocket', label: 'Pocket', icon: Wallet },
  { href: '/send', label: 'Send', icon: Send },
  { href: '/prove', label: 'Prove', icon: ShieldCheck },
  { href: '/leak-check', label: 'Leak Check', icon: Eye },
  { href: '/docs', label: 'Guide', icon: BookOpen },
] as const;

const MOBILE_BOTTOM_TABS = [
  { href: '/pocket', label: 'Pocket', icon: Wallet },
  { href: '/send', label: 'Send', icon: Send },
  { href: '/prove', label: 'Prove', icon: ShieldCheck },
  { href: '/leak-check', label: 'Leak Check', icon: Eye },
] as const;

const NAV_PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 34,
  mass: 0.72,
};

function isLinkActive(pathname: string, href: string): boolean {
  if (href === '/pocket') return pathname === '/pocket';
  if (href === '/send') return pathname.startsWith('/send') || pathname.startsWith('/claim');
  return pathname.startsWith(href);
}

function UshyMark({ darkSurface }: { darkSurface: boolean }) {
  return (
    <motion.span
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.94 }}
      transition={NAV_PILL_SPRING}
      className={`relative flex h-8 w-8 items-center justify-center rounded-[11px] transition-colors duration-300 ${
        darkSurface
          ? 'bg-white/[0.08] ring-1 ring-white/15'
          : 'bg-obsidian ring-1 ring-black/10'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none">
        <path
          d="M10.5 10.5V17.25C10.5 20.4256 12.9624 23 16 23C19.0376 23 21.5 20.4256 21.5 17.25V10.5"
          stroke="#F5F6F4"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="22.5" cy="9.5" r="2.5" fill="#10B981" />
      </svg>
    </motion.span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === '/';

  const [pastHero, setPastHero] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isLanding) {
      setPastHero(true);
      return;
    }

    const updateHeaderState = () => {
      const heroEl = document.getElementById('landing-hero');
      if (heroEl) {
        const rect = heroEl.getBoundingClientRect();
        setPastHero(rect.bottom <= 72);
      } else {
        setPastHero(window.scrollY > 520);
      }
    };

    updateHeaderState();
    window.addEventListener('scroll', updateHeaderState, { passive: true });
    window.addEventListener('resize', updateHeaderState);
    return () => {
      window.removeEventListener('scroll', updateHeaderState);
      window.removeEventListener('resize', updateHeaderState);
    };
  }, [isLanding]);

  const darkHeader = isLanding && !pastHero;

  return (
    <div className={isLanding ? 'min-h-screen bg-white text-ink' : 'min-h-screen bg-canvas text-ink'}>
      {/* Subtle scroll progress rail on landing */}
      {isLanding && (
        <motion.div
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[#10B981]"
          style={{ scaleX: smoothProgress }}
          aria-hidden="true"
        />
      )}

      <header
        className={`fixed inset-x-0 top-0 z-40 transition-all duration-300 ushy-ease ${
          darkHeader
            ? 'border-b border-white/[0.06] bg-obsidian/45 text-[#F5F6F4] backdrop-blur-md'
            : 'border-b border-border-soft/90 bg-white/80 text-ink backdrop-blur-xl backdrop-saturate-[1.8]'
        }`}
      >
        <div
          className={`mx-auto flex h-16 items-center justify-between px-4 sm:px-6 ${
            isLanding ? 'max-w-[1240px]' : 'max-w-[1120px]'
          }`}
        >
          {/* Left: Brand mark + Nav */}
          <div className="flex items-center gap-7">
            <Link href="/" className="group flex items-center gap-2.5">
              <UshyMark darkSurface={darkHeader} />
              <span
                className={`text-[17px] font-semibold tracking-[-0.03em] transition-colors ${
                  darkHeader ? 'text-[#F5F6F4]' : 'text-ink'
                }`}
              >
                Ushy
              </span>
            </Link>

            <nav className="hidden items-center gap-0.5 md:flex" aria-label="Primary navigation">
              {NAV_LINKS.map(({ href, label }) => {
                const active = isLinkActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`relative rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors ${
                      darkHeader
                        ? active
                          ? 'text-white'
                          : 'text-white/70 hover:text-white'
                        : active
                          ? 'text-ink'
                          : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-desktop-pill"
                        transition={NAV_PILL_SPRING}
                        className={`absolute inset-0 rounded-full ${
                          darkHeader ? 'bg-white/12' : 'bg-surface-muted'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right side controls */}
          <div className="flex items-center gap-2.5">
            {isLanding ? (
              <>
                <span
                  className={`hidden items-center rounded-full px-3 py-1.5 text-xs font-medium transition-colors lg:inline-flex ${
                    darkHeader
                      ? 'border border-white/12 bg-white/[0.06] text-[#D7DBD8]'
                      : 'border border-border-soft bg-canvas text-ink-muted'
                  }`}
                >
                  <LivePulseDot tone="bright" label="Live on BSC Testnet" />
                </span>

                <motion.div
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  transition={NAV_PILL_SPRING}
                >
                  <Link
                    href="/pocket"
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold tracking-[-0.01em] transition-colors sm:px-5 sm:text-sm ${
                      darkHeader
                        ? 'bg-[#F5F6F4] text-obsidian hover:bg-white'
                        : 'bg-obsidian text-[#F5F6F4] hover:bg-ink/85'
                    }`}
                  >
                    <span>Launch App</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </motion.div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileMenuOpen}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors md:hidden ${
                    darkHeader
                      ? 'border border-white/12 bg-white/[0.06] text-white'
                      : 'border border-border-soft bg-canvas text-ink'
                  }`}
                >
                  {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/docs"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors md:hidden ${
                    pathname.startsWith('/docs')
                      ? 'border-ink/20 bg-surface-muted text-ink'
                      : 'border-border-soft bg-surface text-ink-muted hover:text-ink'
                  }`}
                  aria-label="Guide"
                  title="Guide"
                >
                  <BookOpen className="h-4 w-4" />
                </Link>
                <WalletButton />
              </>
            )}
          </div>
        </div>

        {/* Landing mobile dropdown nav */}
        <AnimatePresence>
          {isLanding && mobileMenuOpen && (
            <motion.nav
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Mobile navigation"
              className={`overflow-hidden border-t md:hidden ${
                darkHeader
                  ? 'border-white/10 bg-obsidian/95 text-[#F5F6F4] backdrop-blur-xl'
                  : 'border-border-soft bg-white/95 text-ink backdrop-blur-xl'
              }`}
            >
              <div className="space-y-1 px-4 py-3">
                {NAV_LINKS.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      darkHeader ? 'hover:bg-white/[0.08]' : 'hover:bg-canvas'
                    }`}
                  >
                    <Icon className="h-4 w-4 opacity-75" />
                    <span>{label}</span>
                  </Link>
                ))}
                <div className="pt-2">
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
                      darkHeader
                        ? 'border border-white/12 bg-white/[0.06] text-[#D7DBD8]'
                        : 'border border-border-soft bg-canvas text-ink-muted'
                    }`}
                  >
                    <LivePulseDot tone="bright" label="Live on BSC Testnet" />
                  </span>
                </div>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      {isLanding ? (
        <main className="w-full">{children}</main>
      ) : (
        <main className="mx-auto max-w-[1120px] px-4 pb-28 pt-24 sm:px-6 sm:pb-20 sm:pt-28">
          <PageTransition>{children}</PageTransition>
        </main>
      )}

      {/* Mobile bottom 4-tab bar for app workspace routes */}
      {!isLanding && (
        <nav
          aria-label="Mobile tabs"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border-soft bg-white/92 backdrop-blur-xl md:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-2">
            {MOBILE_BOTTOM_TABS.map(({ href, label, icon: Icon }) => {
              const active = isLinkActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-medium transition-colors ${
                    active ? 'text-ink' : 'text-ink-muted'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-mobile-bottom-pill"
                      transition={NAV_PILL_SPRING}
                      className="absolute inset-0 rounded-2xl bg-surface-muted"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className={`relative z-10 h-4.5 w-4.5 ${active ? 'text-sage' : ''}`} />
                  <span className="relative z-10">{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
