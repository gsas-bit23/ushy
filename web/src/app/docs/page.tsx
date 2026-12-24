'use client';

import { BookOpen, Eye, Gift, Lock, Send, ShieldCheck, UserCheck } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';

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

const CARD_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 30,
};

export default function GuidePage() {
  return (
    <div className="space-y-8">
      <section>
        <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-sage">
          <BookOpen className="h-3.5 w-3.5" />
          <span>Plain-English Guide</span>
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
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
            initial={{ opacity: 0, y: 12 }}
            whileInView={{
              opacity: 1,
              y: 0,
              transition: { ...CARD_SPRING, delay: Math.min(idx * 0.05, 0.2) },
            }}
            viewport={{ once: true, amount: 0.15 }}
            whileHover={{ y: -2, transition: CARD_SPRING }}
            className="rounded-3xl border border-border-soft bg-surface p-6 shadow-xs"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                <Icon className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <h2 className="text-base font-semibold text-ink">{title}</h2>
                <p className="text-sm leading-relaxed text-ink-muted">{body}</p>
                <p className="rounded-2xl bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
                  <strong className="text-ink">Good to know:</strong> {note}
                </p>
              </div>
            </div>
          </motion.article>
        ))}
      </section>

      <motion.section
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={CARD_SPRING}
        className="rounded-3xl border border-amber-ink/15 bg-amber-soft/60 p-6"
      >
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-amber-ink" />
          <h2 className="text-base font-semibold text-ink">What stays public (our honesty promise)</h2>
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
        <motion.div
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.97 }}
          transition={CARD_SPRING}
          className="mt-4 inline-block"
        >
          <Link
            href="/leak-check"
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-4 py-2 text-xs font-medium text-ink shadow-xs transition-colors hover:bg-canvas"
          >
            <span>See live proof in Leak Check</span>
          </Link>
        </motion.div>
      </motion.section>
    </div>
  );
}
