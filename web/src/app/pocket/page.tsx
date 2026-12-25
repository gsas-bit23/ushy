'use client';

import {
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useAccount, useReadContract } from 'wagmi';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { TechnicalDetails } from '@/components/TechnicalDetails';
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
        setBusyStep('Confirm in your wallet…');
        const res = await wrapped.shield(parsed, {
          onApprovalSubmitted: () => setBusyStep('Confirming deposit…'),
          onShieldSubmitted: () => setBusyStep('Adding money…'),
        });
        setTxHash(res.txHash);
      } else {
        setBusyStep('Preparing withdrawal…');
        const res = await wrapped.unshield(parsed, {
          onUnwrapSubmitted: () => setBusyStep('Withdrawing…'),
          onFinalizing: () => setBusyStep('Finishing withdrawal…'),
          onFinalizeSubmitted: () => setBusyStep('Confirming deposit…'),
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
    <div className="mx-auto max-w-xl space-y-6">
      {/* Header */}
      <section className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
            Your account
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Nobody else can see your balance or activity.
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
            aria-label="Refresh balances"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-ink/25 hover:text-ink"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPublic || loadingPrivateHandle ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </motion.button>
        )}
      </section>

      {/* Disconnected bank sign-in card */}
      {!isConnected ? (
        <section className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-7 text-center shadow-2xs sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
            <Lock className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-semibold tracking-[-0.025em] text-ink">
              Sign in with your wallet
            </h2>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-ink-muted">
              Select <strong>Connect Wallet</strong> in the top right to view your private balance and move money.
            </p>
          </div>
          <TechnicalDetails
            className="text-left"
            rows={[
              { label: 'Network', value: 'BSC Testnet (Chain 97)' },
              {
                label: 'Test gas',
                value: (
                  <a
                    href={BNB_FAUCET_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-sage-dark underline"
                  >
                    <span>BSC Testnet Faucet</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ),
              },
            ]}
          />
        </section>
      ) : (
        <>
          {!onBscTestnet && (
            <StatusBanner tone="honest" title="Switch to BSC Testnet">
              Tap <strong>Switch to BSC Testnet</strong> in the header to use your account.
            </StatusBanner>
          )}

          {/* Main Account Card */}
          <section className="space-y-7 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
            {/* Private balance */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <Lock className="h-3.5 w-3.5 text-sage" />
                  <span>Private balance</span>
                </span>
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
                      <span>{revealing ? 'Unlocking…' : 'Show'}</span>
                    </>
                  )}
                </motion.button>
              </div>

              <div className="mt-3">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.p
                    key={revealedBalance !== null ? 'revealed' : 'hidden'}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="font-mono text-4xl font-semibold tracking-[-0.035em] text-ink tabular-nums sm:text-[42px]"
                  >
                    {revealedBalance !== null ? formatUsd(revealedBalance) : '••••••'}
                  </motion.p>
                </AnimatePresence>
              </div>

              {revealError && <p className="mt-2 text-xs text-red-700">{revealError}</p>}
            </div>

            {/* Available balance */}
            <div className="flex items-center justify-between gap-4 border-t border-border-soft pt-5">
              <div>
                <p className="text-sm font-medium text-ink">Available balance</p>
                <p className="text-xs text-ink-muted">Ready to add</p>
              </div>
              <p className="font-mono text-lg font-semibold tracking-[-0.02em] text-ink tabular-nums">
                {typeof publicBalance === 'bigint' ? formatUsd(publicBalance) : '—'}
              </p>
            </div>

            {/* Add money / Withdraw */}
            <div className="space-y-4 border-t border-border-soft pt-6">
              <div className="grid grid-cols-2 rounded-full bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('shield');
                    setActionError(null);
                  }}
                  className={`relative rounded-full py-2.5 text-sm font-semibold transition-colors ${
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
                  <span className="relative z-10">Add money</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('unshield');
                    setActionError(null);
                  }}
                  className={`relative rounded-full py-2.5 text-sm font-semibold transition-colors ${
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
                  <span className="relative z-10">Withdraw</span>
                </button>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Amount</span>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-ink-muted">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    aria-label="Amount in dollars"
                    className="w-full rounded-2xl border border-border-soft bg-canvas py-3.5 pl-8 pr-16 font-mono text-base text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-ink-muted">
                    USDC
                  </span>
                </div>
              </label>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                transition={TACTILE_SPRING}
                onClick={handleShieldOrUnshield}
                disabled={!onBscTestnet || !sdk || Boolean(busyStep)}
                className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyStep
                  ? mode === 'shield'
                    ? 'Adding money…'
                    : 'Withdrawing…'
                  : mode === 'shield'
                    ? 'Add money'
                    : 'Withdraw'}
              </motion.button>

              {busyStep && <p className="text-center text-xs font-medium text-sage-dark">{busyStep}</p>}

              <p className="text-xs leading-relaxed text-ink-muted">
                Adding and withdrawing amounts are public. Once inside your private balance, transfers stay hidden.
              </p>

              {actionError && <StatusBanner tone="error">{actionError}</StatusBanner>}

              {txHash && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={TACTILE_SPRING}
                >
                  <StatusBanner
                    tone="success"
                    title={mode === 'shield' ? 'Money added' : 'Withdrawal complete'}
                  >
                    <a
                      href={`${BSCSCAN_TESTNET_URL}/tx/${txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline"
                    >
                      <span>View on BscScan</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </StatusBanner>
                </motion.div>
              )}
            </div>

            {/* Collapsed technical details */}
            <TechnicalDetails
              rows={[
                { label: 'Network', value: 'BSC Testnet (Chain 97)' },
                { label: 'Available token', value: 'USDCMock (ERC-20)' },
                { label: 'Private token', value: 'cUSDCMock (1:1 wrapped)' },
                {
                  label: 'Encrypted handle',
                  value: privateHandle
                    ? isEncryptedValueZero(privateHandle)
                      ? 'Empty (0x0)'
                      : shortHandle(privateHandle)
                    : 'Not loaded',
                  mono: true,
                },
                {
                  label: 'Test gas',
                  value: (
                    <a
                      href={BNB_FAUCET_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sage-dark underline"
                    >
                      <span>BSC Testnet Faucet</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ),
                },
              ]}
            />
          </section>

          {/* Quiet next actions */}
          <section className="grid grid-cols-2 gap-3">
            <Link
              href="/send"
              className="group flex items-center justify-between rounded-2xl border border-border-soft bg-surface px-5 py-4 text-sm font-semibold text-ink transition-colors hover:border-ink/25"
            >
              <span>Send money</span>
              <ArrowRight className="h-4 w-4 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </Link>
            <Link
              href="/prove"
              className="group flex items-center justify-between rounded-2xl border border-border-soft bg-surface px-5 py-4 text-sm font-semibold text-ink transition-colors hover:border-ink/25"
            >
              <span>Prove balance</span>
              <ArrowRight className="h-4 w-4 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </Link>
          </section>
        </>
      )}

      {/* Batch exit card */}
      <section>
        <Link
          href="/batch"
          className="group flex items-center justify-between gap-4 rounded-[24px] border border-border-soft bg-surface p-5 shadow-2xs transition-colors hover:border-sage/40"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">Batch exit</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                Withdraw a fixed $10, $100, or $500 alongside other people instead of exiting alone.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-sage-dark" />
        </Link>
      </section>
    </div>
  );
}
