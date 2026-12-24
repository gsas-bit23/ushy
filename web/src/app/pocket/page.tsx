'use client';

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useAccount, useReadContract } from 'wagmi';
import { LivePulseDot } from '@/components/LivePulseDot';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { CUSDC_ABI, ERC20_ABI } from '@/lib/abis';
import {
  BNB_FAUCET_URL,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  CUSDC_MOCK_ADDRESS,
  USDC_MOCK_ADDRESS,
} from '@/lib/config';
import { formatUsd, friendlyError, parseUsdInput, shortHandle } from '@/lib/format';
import { isEncryptedValueZero } from '@/lib/zama';

type ShieldMode = 'shield' | 'unshield';

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 30,
};

export default function PocketPage() {
  const { address, chainId, isConnected } = useAccount();
  const { sdk } = useUshySdk();
  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;

  const [revealedBalance, setRevealedBalance] = useState<bigint | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  const [mode, setMode] = useState<ShieldMode>('shield');
  const [amountInput, setAmountInput] = useState('');
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data: publicBalance,
    refetch: refetchPublic,
    isFetching: loadingPublic,
  } = useReadContract({
    address: USDC_MOCK_ADDRESS,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const {
    data: privateHandle,
    refetch: refetchPrivateHandle,
    isFetching: loadingPrivateHandle,
  } = useReadContract({
    address: CUSDC_MOCK_ADDRESS,
    abi: CUSDC_ABI,
    functionName: 'confidentialBalanceOf',
    args: address ? [address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(address) },
  });

  const handleRefresh = useCallback(async () => {
    setRevealedBalance(null);
    await Promise.all([refetchPublic(), refetchPrivateHandle()]);
  }, [refetchPublic, refetchPrivateHandle]);

  const handleRevealBalance = useCallback(async () => {
    if (!address || !sdk) return;
    setRevealError(null);
    setRevealing(true);
    try {
      if (privateHandle && isEncryptedValueZero(privateHandle)) {
        setRevealedBalance(0n);
      } else {
        const wrapped = sdk.createWrappedToken(CUSDC_MOCK_ADDRESS);
        const clear = await wrapped.balanceOf(address);
        setRevealedBalance(clear);
      }
    } catch (err) {
      setRevealError(friendlyError(err));
    } finally {
      setRevealing(false);
    }
  }, [address, sdk, privateHandle]);

  const handleShieldOrUnshield = useCallback(async () => {
    setActionError(null);
    setTxHash(null);

    const parsed = parseUsdInput(amountInput);
    if (!parsed) {
      setActionError('Enter a valid amount greater than $0.00.');
      return;
    }
    if (!sdk || !onBscTestnet) {
      setActionError('Connect your wallet on BSC Testnet to continue.');
      return;
    }

    try {
      const wrapped = sdk.createWrappedToken(CUSDC_MOCK_ADDRESS);
      if (mode === 'shield') {
        setBusyStep('Approving and shielding into your private pocket…');
        const res = await wrapped.shield(parsed, {
          onApprovalSubmitted: () => setBusyStep('Approval sent — confirming wrap…'),
          onShieldSubmitted: () => setBusyStep('Shield submitted — waiting for confirmation…'),
        });
        setTxHash(res.txHash);
      } else {
        setBusyStep('Encrypting unshield request…');
        const res = await wrapped.unshield(parsed, {
          onUnwrapSubmitted: () => setBusyStep('Unshield requested — preparing finalization…'),
          onFinalizing: () => setBusyStep('Finalizing withdrawal to your public wallet…'),
          onFinalizeSubmitted: () => setBusyStep('Confirming public deposit…'),
        });
        setTxHash(res.txHash);
      }
      setAmountInput('');
      setRevealedBalance(null);
      await Promise.all([refetchPublic(), refetchPrivateHandle()]);
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [amountInput, sdk, onBscTestnet, mode, refetchPublic, refetchPrivateHandle]);

  return (
    <div className="space-y-7">
      {/* Workspace Header */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">Your Pocket</p>
            <span className="inline-flex items-center rounded-full border border-border-soft bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              <LivePulseDot tone="bright" label="BSC Testnet" />
            </span>
          </div>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
            Wallet &amp; Private Balances
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Shield public USDC into your encrypted pocket, decrypt your private balance locally, or unwrap 1:1 back to
            your public wallet anytime.
          </p>
        </div>

        {isConnected && (
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            onClick={handleRefresh}
            disabled={loadingPublic || loadingPrivateHandle}
            className="inline-flex items-center gap-1.5 self-start rounded-full border border-border-soft bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink/25 sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPublic || loadingPrivateHandle ? 'animate-spin' : ''}`} />
            <span>Refresh balances</span>
          </motion.button>
        )}
      </section>

      {!isConnected && (
        <StatusBanner tone="info" title="Connect a browser wallet to view your balances">
          Ushy works on BNB Smart Chain Testnet (chain 97). Click <strong>Connect Wallet</strong> above to get
          started — no sign-up or email required.
        </StatusBanner>
      )}

      {isConnected && !onBscTestnet && (
        <StatusBanner tone="honest" title="Switch to BSC Testnet">
          Your wallet is connected to another network. Tap <strong>Switch to BSC Testnet</strong> in the header to
          use Ushy safely with test tokens.
        </StatusBanner>
      )}

      {/* Balances */}
      <section className="grid gap-5 sm:grid-cols-2">
        <div className="ushy-card-interactive rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Public Wallet</span>
            <span className="rounded-full bg-canvas px-3 py-1 text-[11px] font-medium text-ink-muted">
              Visible on BscScan
            </span>
          </div>
          <p className="mt-5 font-mono text-3xl font-semibold tracking-[-0.03em] text-ink tabular-nums sm:text-4xl">
            {isConnected && typeof publicBalance === 'bigint' ? formatUsd(publicBalance) : '—'}
          </p>
          <p className="mt-2 text-xs text-ink-muted">USDCMock · Standard public ERC-20 balance</p>
        </div>

        <div className="ushy-card-interactive rounded-[28px] border border-sage/30 bg-surface p-6 shadow-2xs sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-sage-dark">
              <Lock className="h-3.5 w-3.5 text-sage" />
              <span>Private Pocket</span>
            </span>
            <span className="rounded-full bg-sage-soft px-3 py-1 text-[11px] font-semibold text-sage-dark">
              Hidden amounts
            </span>
          </div>

          <div className="mt-5 flex items-baseline justify-between gap-3">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={revealedBalance !== null ? 'revealed' : 'hidden'}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22 }}
                className="font-mono text-3xl font-semibold tracking-[-0.03em] text-ink tabular-nums sm:text-4xl"
              >
                {revealedBalance !== null ? formatUsd(revealedBalance) : isConnected ? '••••••' : '—'}
              </motion.p>
            </AnimatePresence>
            {isConnected && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={TACTILE_SPRING}
                onClick={revealedBalance !== null ? () => setRevealedBalance(null) : handleRevealBalance}
                disabled={revealing || !onBscTestnet || !sdk}
                className="inline-flex items-center gap-1.5 rounded-full bg-sage-soft px-3.5 py-1.5 text-xs font-semibold text-sage-dark transition-colors hover:bg-sage/20 disabled:opacity-50"
              >
                {revealedBalance !== null ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>{revealing ? 'Decrypting…' : 'Tap to reveal'}</span>
                  </>
                )}
              </motion.button>
            )}
          </div>

          <p className="mt-2.5 truncate font-mono text-[11px] text-ink-muted">
            {privateHandle
              ? isEncryptedValueZero(privateHandle)
                ? 'Empty pocket (no encrypted balance yet)'
                : `Encrypted handle: ${shortHandle(privateHandle)}`
              : 'cUSDCMock · Encrypted confidential balance'}
          </p>

          {revealError && <p className="mt-2 text-xs text-red-700">{revealError}</p>}
        </div>
      </section>

      {/* Shield / Unshield panel */}
      <section className="rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              Move between Public &amp; Private
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Convert 1:1 between public USDCMock and private cUSDCMock anytime.
            </p>
          </div>
          <div className="inline-grid grid-cols-2 rounded-full bg-surface-muted p-1">
            <button
              type="button"
              onClick={() => {
                setMode('shield');
                setActionError(null);
              }}
              className={`relative inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                mode === 'shield' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {mode === 'shield' && (
                <motion.span
                  layoutId="pocket-shield-mode-pill"
                  transition={TACTILE_SPRING}
                  className="absolute inset-0 rounded-full bg-surface shadow-xs"
                  aria-hidden="true"
                />
              )}
              <ArrowDownToLine className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Shield (Wrap)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('unshield');
                setActionError(null);
              }}
              className={`relative inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                mode === 'unshield' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {mode === 'unshield' && (
                <motion.span
                  layoutId="pocket-shield-mode-pill"
                  transition={TACTILE_SPRING}
                  className="absolute inset-0 rounded-full bg-surface shadow-xs"
                  aria-hidden="true"
                />
              )}
              <ArrowUpFromLine className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Unshield (Unwrap)</span>
            </button>
          </div>
        </div>

        <div className="mt-5">
          <StatusBanner tone="honest">
            Heads up: wrapping and unwrapping amounts are visible on BscScan. Once inside your private pocket,
            transfers stay hidden.
          </StatusBanner>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
              $
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="100.00"
              aria-label="Amount in USDC"
              className="w-full rounded-2xl border border-border-soft bg-canvas py-3.5 pl-8 pr-28 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-ink-muted">
              {mode === 'shield' ? 'USDC → cUSDC' : 'cUSDC → USDC'}
            </span>
          </div>

          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={TACTILE_SPRING}
            onClick={handleShieldOrUnshield}
            disabled={!onBscTestnet || !sdk || Boolean(busyStep)}
            className="rounded-full bg-obsidian px-7 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyStep ? 'Working…' : mode === 'shield' ? 'Shield into Pocket' : 'Unshield to Wallet'}
          </motion.button>
        </div>

        {busyStep && <p className="mt-3 text-xs font-medium text-sage-dark">{busyStep}</p>}

        {actionError && (
          <div className="mt-4">
            <StatusBanner tone="error">{actionError}</StatusBanner>
          </div>
        )}

        {txHash && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={TACTILE_SPRING}
            className="mt-4"
          >
            <StatusBanner
              tone="success"
              title={mode === 'shield' ? 'Shielded into your pocket' : 'Unshielded to public wallet'}
            >
              <a
                href={`${BSCSCAN_TESTNET_URL}/tx/${txHash}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline"
              >
                <span>View transaction on BscScan</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </StatusBanner>
          </motion.div>
        )}
      </section>

      {/* Quick actions & Testnet faucet */}
      <section className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/send"
          className="ushy-card-interactive group flex flex-col justify-between rounded-[24px] border border-border-soft bg-surface p-6"
        >
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
              <Send className="h-4.5 w-4.5" />
            </div>
            <h3 className="mt-4 text-base font-semibold tracking-tight text-ink group-hover:text-sage-dark">
              Send quietly
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Direct private transfers, 3-way decoy sends, or shareable bearer claim links.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-ink">
            <span>Open Send</span>
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </Link>

        <Link
          href="/prove"
          className="ushy-card-interactive group flex flex-col justify-between rounded-[24px] border border-border-soft bg-surface p-6"
        >
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <h3 className="mt-4 text-base font-semibold tracking-tight text-ink group-hover:text-sage-dark">
              Prove &ldquo;I can cover $X&rdquo;
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Give a landlord a yes/no check or share expiring receipts with your accountant.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-ink">
            <span>Open Prove</span>
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </Link>

        <div className="ushy-card-interactive flex flex-col justify-between rounded-[24px] border border-border-soft bg-surface-muted/70 p-6">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-surface text-ink">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <h3 className="mt-4 text-base font-semibold tracking-tight text-ink">Need test gas?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Grab free BSC Testnet tBNB from the official BNB Chain faucet before trying transactions.
            </p>
          </div>
          <a
            href={BNB_FAUCET_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sage-dark underline"
          >
            <span>Open BSC Testnet Faucet</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </section>
    </div>
  );
}
