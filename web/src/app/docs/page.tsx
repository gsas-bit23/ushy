'use client';

import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Eye,
  FileJson,
  Gift,
  Github,
  Lock,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GasComparisonChart } from '@/components/GasComparisonChart';
import {
  GITHUB_REPO_URL,
  parseLandingBenchmark,
  SOURCIFY_POCKET_ROUTER_URL,
  SOURCIFY_PROOF_DESK_URL,
  VERIFIED_FALLBACK_BENCHMARK,
  type LandingBenchmarkSummary,
} from '@/components/landing/benchmarkData';

const GUIDE_SECTIONS = [
  {
    icon: Lock,
    title: 'Your Private Pocket',
    body: 'Think of Ushy like carrying cash in a zipped pocket instead of a clear plastic bag. When you move regular USDC into your Private Pocket (called shielding), your balance is encrypted so only your wallet can read it. When you want regular public USDC back, you can unshield anytime.',
    note: 'Moving money in (wrapping) or out (unwrapping) shows that amount publicly. Everything you send while inside your pocket keeps the amount hidden.',
  },
  {
    icon: Send,
    title: 'Private Sends & Decoy Sends',
    body: 'A Private Send delivers encrypted USDC straight to another wallet — only you and the recipient can decrypt the amount. Want extra cover? A Decoy Send bundles your real payment with two $0 transfers to two other addresses in one step, so onlookers cannot tell which of the three actually received money.',
    note: 'Wallet addresses and timestamps are still visible on the network, and decoy recipients can see that their own transfer was $0.',
  },
  {
    icon: Gift,
    title: 'Claim Links (Share in a Chat)',
    body: 'Need to pay someone without asking for their wallet address first? Create an Open Claim Link and send it over DM or QR code. The claiming key lives strictly in the # part of the link, which your browser never sends to any web server. If you already know their address and want extra lock-down, choose a Recipient-Bound Link instead.',
    note: 'If nobody claims your link before it expires, only you can reclaim the full amount back into your pocket.',
  },
  {
    icon: ShieldCheck,
    title: 'Balance Proofs (“I can cover $X”)',
    body: 'Sometimes a landlord, seller, or organizer just wants to know you can cover a payment — without seeing your entire savings. Pick one of seven simple thresholds ($100 up to $10,000) and enter their wallet address. They receive a private yes or no answer, never your exact balance.',
    note: 'The threshold you pick and the verifier address are visible on the network. To stop anyone from guessing your exact balance through repeated checks, proofs are gently rate-limited.',
  },
  {
    icon: UserCheck,
    title: 'Expiring Accountant View',
    body: 'Tax season or bookkeeping? You can grant an accountant temporary, read-only access to your Ushy payment receipts for 1 hour, 24 hours, 7 days, or 30 days. Access expires automatically — and you can revoke it with one tap at any moment.',
    note: 'Accountant access covers only your Ushy payment receipts. They can never view your main private pocket balance and can never move your funds.',
  },
] as const;

const EXPO_OUT = [0.16, 1, 0.3, 1] as const;

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export default function GuidePage() {
  const [benchmark, setBenchmark] = useState<LandingBenchmarkSummary>(VERIFIED_FALLBACK_BENCHMARK);

  useEffect(() => {
    let active = true;
    async function loadBenchmark() {
      try {
        const res = await fetch('/benchmarks/latest-bsc-testnet.json', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.metadata?.mode === 'bsc-testnet') {
          setBenchmark(parseLandingBenchmark(json));
        }
      } catch {
        // Keep exact verified fallback values from the live chain 97 benchmark
      }
    }
    void loadBenchmark();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    const id = hash.slice(1);
    const el = document.getElementById(id);
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const ratioRounded = Math.round(benchmark.sendPrivateGasRatioVsErc20);

  return (
    <div className="space-y-8">
      <section>
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-sage">
          <BookOpen className="h-3.5 w-3.5" />
          <span>Plain-English Guide</span>
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          How Ushy works — without the jargon
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Ushy (&ldquo;U + Shy&rdquo;) is a calm, private wallet layer on BNB Smart Chain. It hides how much you hold
          and how much you send, while staying honest about what public blockchains still show.
        </p>
      </section>

      <section className="space-y-4">
        {GUIDE_SECTIONS.map(({ icon: Icon, title, body, note }, idx) => (
          <motion.article
            key={title}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{
              opacity: 1,
              y: 0,
              transition: { duration: 0.6, delay: Math.min(idx * 0.05, 0.2), ease: EXPO_OUT },
            }}
            viewport={{ once: true, amount: 0.15 }}
            className="ushy-card-interactive rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-7"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                <Icon className="h-5 w-5" />
              </div>
              <div className="space-y-2.5">
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{title}</h2>
                <p className="text-sm leading-relaxed text-ink-muted">{body}</p>
                <p className="rounded-2xl border border-border-soft bg-canvas px-4 py-3 text-xs leading-relaxed text-ink-muted">
                  <strong className="font-semibold text-ink">Good to know:</strong> {note}
                </p>
              </div>
            </div>
          </motion.article>
        ))}
      </section>

      <motion.section
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.65, ease: EXPO_OUT }}
        className="rounded-[28px] border border-amber-ink/15 bg-amber-soft/75 p-6 sm:p-8"
      >
        <div className="flex items-center gap-2">
          <Eye className="h-4.5 w-4.5 text-amber-ink" />
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
            What stays public (our honesty promise)
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          No privacy tool is magic. Ushy hides your pocket balance and private transfer amounts, while these items
          remain visible on the public network:
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
          <li>Amounts when you move money into (wrap) or out of (unwrap) your private pocket.</li>
          <li>Wallet addresses and the time each transaction happens.</li>
          <li>Which dollar threshold you chose when creating a balance proof.</li>
          <li>When you grant or revoke an accountant&apos;s receipt access.</li>
          <li>Your internet IP address when your wallet talks to a public network provider.</li>
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }} transition={TACTILE_SPRING}>
            <Link
              href="/pocket"
              className="inline-flex items-center gap-1.5 rounded-full bg-obsidian px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-ink/85"
            >
              <span>Open your Pocket</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </motion.div>
          <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }} transition={TACTILE_SPRING}>
            <Link
              href="/leak-check"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-surface px-5 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas"
            >
              <span>See live proof in Leak Check</span>
            </Link>
          </motion.div>
        </div>
      </motion.section>

      <section
        id="benchmarks"
        className="scroll-mt-28 space-y-6 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-sage">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Benchmarks &amp; verification</span>
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">
              Measured on live BSC Testnet (chain 97)
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Every number below is measured directly from mined BSC Testnet transactions — recording real gas usage,
              submit-to-mined confirmation time, and checking all inputs and event logs for plaintext amount leaks.
            </p>
          </div>
          <a
            href="/benchmarks/latest-bsc-testnet.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
          >
            <FileJson className="h-3.5 w-3.5 text-sage" />
            <span>Raw Benchmark JSON</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
          </a>
        </div>

        {/* Four verified headline metrics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border-soft bg-canvas p-5">
            <p className="text-3xl font-semibold tracking-[-0.04em] text-ink tabular-nums sm:text-4xl">
              {benchmark.confidentialTxsWithPlaintextAmountLeak}
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">Plaintext amount leaks</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Verified across{' '}
              <span className="font-mono font-medium text-ink tabular-nums">
                {benchmark.totalBenchmarkTransactions}
              </span>{' '}
              live chain 97 transactions (inputs &amp; receipt logs).
            </p>
          </div>

          <div className="rounded-2xl border border-border-soft bg-canvas p-5">
            <p className="text-3xl font-semibold tracking-[-0.04em] text-ink tabular-nums sm:text-4xl">
              {benchmark.sameRungColdTrueGas.toLocaleString('en-US')}
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">Equal gas on true &amp; false proofs</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              <span className="font-mono font-semibold text-sage-dark tabular-nums">
                {benchmark.sameRungDeltaGas} gas delta
              </span>{' '}
              on controlled rung {benchmark.sameRungComparison.rung} (
              {benchmark.sameRungColdTrueGas.toLocaleString('en-US')} vs{' '}
              {benchmark.sameRungColdFalseGas.toLocaleString('en-US')}).
            </p>
          </div>

          <div className="rounded-2xl border border-border-soft bg-canvas p-5">
            <p className="text-3xl font-semibold tracking-[-0.04em] text-ink tabular-nums sm:text-4xl">
              {benchmark.sendPrivateGasUsed.toLocaleString('en-US')}
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">Private send gas</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              <span className="font-mono font-medium text-ink tabular-nums">{ratioRounded}×</span> public ERC-20
              baseline ({benchmark.baselineErc20GasUsed.toLocaleString('en-US')} gas) with zero amount exposure.
            </p>
          </div>

          <div className="rounded-2xl border border-border-soft bg-canvas p-5">
            <p className="text-3xl font-semibold tracking-[-0.04em] text-ink tabular-nums sm:text-4xl">
              ~{benchmark.medianConfirmSec.toFixed(1)}s
            </p>
            <p className="mt-2 text-sm font-semibold text-ink">Median BSC Testnet confirmation</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Measured submit-to-mined window of{' '}
              <span className="font-mono text-ink tabular-nums">{benchmark.confirmRangeLabel}</span> on chain 97.
            </p>
          </div>
        </div>

        {/* Live GasComparisonChart (13 measured operations + controlled same-rung pair) */}
        <GasComparisonChart
          rows={benchmark.gasChartRows}
          sameRungComparison={benchmark.sameRungComparison}
        />

        {/* Source attribution & contract verification links */}
        <div className="space-y-4 border-t border-border-soft pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
            <p>
              Every bar above is populated directly from{' '}
              <code className="font-mono text-ink">/benchmarks/latest-bsc-testnet.json</code>.
            </p>
            <a
              href="/benchmarks/latest-bsc-testnet.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-ink transition-colors hover:text-sage-dark"
            >
              <span>Read raw benchmark JSON</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="mr-1 font-medium text-ink-muted">Verify directly:</span>
            <a
              href={SOURCIFY_POCKET_ROUTER_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-sage" />
              <span>Sourcify · PocketRouter (exact_match)</span>
              <ArrowUpRight className="h-3 w-3 text-ink-muted" />
            </a>
            <a
              href={SOURCIFY_PROOF_DESK_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-sage" />
              <span>Sourcify · BalanceProofDesk (exact_match)</span>
              <ArrowUpRight className="h-3 w-3 text-ink-muted" />
            </a>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-canvas px-3.5 py-1.5 font-medium text-ink transition-colors hover:border-ink/25 hover:bg-surface-muted"
            >
              <Github className="h-3.5 w-3.5 text-ink" />
              <span>GitHub · gsas-bit23/ushy</span>
              <ArrowUpRight className="h-3 w-3 text-ink-muted" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
