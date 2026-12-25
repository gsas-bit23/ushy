'use client';

import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Layers,
  RefreshCw,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { isAddress, type Address } from 'viem';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { TechnicalDetails } from '@/components/TechnicalDetails';
import { CUSDC_ABI, FIXED_EXIT_BATCHER_ABI } from '@/lib/abis';
import {
  BATCH_EXIT_BUCKETS,
  BATCH_EXIT_MIN_DEADLINE_PARTICIPANTS,
  BATCH_EXIT_THRESHOLD,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  CUSDC_MOCK_ADDRESS,
  FIXED_EXIT_BATCHER_ADDRESS,
  OPERATOR_FOREVER,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';
import { encryptUint64Batch } from '@/lib/zama';

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 30,
};

function formatDeadline(deadlineSec: bigint): string {
  if (deadlineSec === 0n) return 'Starts on first join';
  const nowSec = Math.floor(Date.now() / 1000);
  const diff = Number(deadlineSec) - nowSec;
  if (diff <= 0) return 'Window ended';
  const mins = Math.ceil(diff / 60);
  if (mins < 60) return `${mins} min left`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m left` : `${hrs}h left`;
}

export default function BatchExitPage() {
  const { address, chainId, isConnected } = useAccount();
  const { sdk } = useUshySdk();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const batcherAddress = FIXED_EXIT_BATCHER_ADDRESS;
  const isLive = Boolean(batcherAddress);
  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;

  const [selectedBucketId, setSelectedBucketId] = useState<number>(1); // Default $100
  const [exitAddressInput, setExitAddressInput] = useState('');
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const selectedBucket = useMemo(
    () => BATCH_EXIT_BUCKETS.find((b) => b.id === selectedBucketId) ?? BATCH_EXIT_BUCKETS[1],
    [selectedBucketId],
  );

  // Live on-chain reads — strictly disabled when batcherAddress is not configured.
  const {
    data: currentSummary,
    refetch: refetchSummary,
    isFetching: loadingSummary,
  } = useReadContract({
    address: batcherAddress ?? undefined,
    abi: FIXED_EXIT_BATCHER_ABI,
    functionName: 'getCurrentBatchSummary',
    args: [selectedBucket.id],
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: isLive },
  });

  const currentBatchId = currentSummary ? currentSummary[0] : 0n;
  const participantCount = currentSummary ? Number(currentSummary[4]) : null;
  const batchDeadline = currentSummary ? currentSummary[3] : 0n;
  const canExecuteNow = currentSummary ? currentSummary[5] : false;
  const canCancelNow = currentSummary ? currentSummary[6] : false;

  const { data: userSlot, refetch: refetchSlot } = useReadContract({
    address: batcherAddress ?? undefined,
    abi: FIXED_EXIT_BATCHER_ABI,
    functionName: 'getSlotFor',
    args: address ? [selectedBucket.id, currentBatchId, address] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: isLive && Boolean(address) && Boolean(currentSummary) },
  });

  const userInCurrentBatch = Boolean(userSlot && userSlot[0]);
  const userSlotExitRecipient = userSlot && userSlot[0] ? userSlot[1] : null;

  const { data: isOperator, refetch: refetchOperator } = useReadContract({
    address: CUSDC_MOCK_ADDRESS,
    abi: CUSDC_ABI,
    functionName: 'isOperator',
    args: address && batcherAddress ? [address, batcherAddress] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: isLive && Boolean(address) },
  });

  const resolvedExitRecipient: Address | null = useMemo(() => {
    const trimmed = exitAddressInput.trim();
    if (!trimmed) return address ?? null;
    return isAddress(trimmed) ? trimmed : null;
  }, [exitAddressInput, address]);

  const exitAddressInvalid =
    exitAddressInput.trim().length > 0 && !isAddress(exitAddressInput.trim());

  const handleRefresh = useCallback(async () => {
    if (!isLive) return;
    await Promise.all([refetchSummary(), refetchSlot(), refetchOperator()]);
  }, [isLive, refetchSummary, refetchSlot, refetchOperator]);

  const handleApproveOperator = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setBusyStep('Confirm approval in your wallet…');
    try {
      const hash = await writeContractAsync({
        address: CUSDC_MOCK_ADDRESS,
        abi: CUSDC_ABI,
        functionName: 'setOperator',
        args: [batcherAddress, OPERATOR_FOREVER],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      await refetchOperator();
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, writeContractAsync, publicClient, refetchOperator]);

  const handleJoin = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet || !address || !sdk) return;
    setActionError(null);
    setTxHash(null);

    if (!resolvedExitRecipient) {
      setActionError('Enter a valid exit wallet address or leave it blank to use your connected wallet.');
      return;
    }

    setBusyStep('Encrypting deposit…');
    try {
      const { encryptedValues, inputProof } = await encryptUint64Batch(sdk, {
        amounts: [selectedBucket.amount],
        contractAddress: batcherAddress,
        userAddress: address,
      });

      setBusyStep('Confirm in your wallet…');
      const hash = await writeContractAsync({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'join',
        args: [selectedBucket.id, resolvedExitRecipient, encryptedValues[0], inputProof],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        setBusyStep('Confirming on BSC Testnet…');
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      await Promise.all([refetchSummary(), refetchSlot()]);
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [
    batcherAddress,
    onBscTestnet,
    address,
    sdk,
    resolvedExitRecipient,
    selectedBucket,
    writeContractAsync,
    publicClient,
    refetchSummary,
    refetchSlot,
  ]);

  const handleLeave = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setBusyStep('Leaving batch…');
    try {
      const hash = await writeContractAsync({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'leave',
        args: [selectedBucket.id],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      await Promise.all([refetchSummary(), refetchSlot()]);
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refetchSummary, refetchSlot]);

  const handleExecute = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setBusyStep('Starting batch exit…');
    try {
      const hash = await writeContractAsync({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'execute',
        args: [selectedBucket.id],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      await Promise.all([refetchSummary(), refetchSlot()]);
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refetchSummary, refetchSlot]);

  const handleCancelExpired = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setBusyStep('Cancelling expired batch…');
    try {
      const hash = await writeContractAsync({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'cancelExpiredBatch',
        args: [selectedBucket.id],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      await Promise.all([refetchSummary(), refetchSlot()]);
    } catch (err) {
      setActionError(friendlyError(err));
    } finally {
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refetchSummary, refetchSlot]);

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {/* Back link */}
      <div>
        <Link
          href="/pocket"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to account</span>
        </Link>
      </div>

      {/* Header */}
      <section className="flex items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
              Batch exit
            </h1>
            {!isLive && (
              <span className="rounded-full border border-amber-ink/20 bg-amber-soft px-2.5 py-0.5 text-[11px] font-semibold text-amber-ink">
                Preview
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            Everyone in a batch withdraws the same amount, so amounts can&apos;t be matched. Your exit is only hidden in a crowd if other people join too.
          </p>
        </div>

        {isLive && (
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            onClick={handleRefresh}
            disabled={loadingSummary}
            aria-label="Refresh batch counts"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-soft bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-ink/25 hover:text-ink"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </motion.button>
        )}
      </section>

      {/* Honest preview banner when contract is not deployed/configured */}
      {!isLive && (
        <StatusBanner tone="honest" title="Preview — batch exits aren't live on testnet yet">
          Actions are disabled until the batch exit contract is deployed to BSC Testnet. You can preview the fixed amounts and how batches work below.
        </StatusBanner>
      )}

      {isLive && !onBscTestnet && (
        <StatusBanner tone="honest" title="Connect on BSC Testnet">
          Connect your wallet on BSC Testnet to join, leave, or start a batch exit.
        </StatusBanner>
      )}

      {/* Main Batch Card */}
      <section className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
        {/* Bucket Selector */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Layers className="h-3.5 w-3.5 text-sage" />
              <span>Choose a fixed exit size</span>
            </span>
            <span className="text-xs text-ink-muted">cUSDC &rarr; USDC</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {BATCH_EXIT_BUCKETS.map((bucket) => {
              const active = bucket.id === selectedBucket.id;
              return (
                <button
                  key={bucket.id}
                  type="button"
                  onClick={() => {
                    setSelectedBucketId(bucket.id);
                    setActionError(null);
                    setTxHash(null);
                  }}
                  className={`relative rounded-2xl border px-3 py-3.5 text-left transition-colors ${
                    active
                      ? 'border-sage bg-sage-soft/75 text-ink'
                      : 'border-border-soft bg-canvas text-ink-muted hover:border-ink/25 hover:text-ink'
                  }`}
                >
                  <p className="font-mono text-lg font-semibold tracking-[-0.025em] text-ink tabular-nums sm:text-xl">
                    {bucket.label}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                    {bucket.denomLabel}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Batch Status Strip */}
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border-soft bg-canvas p-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Users className="h-3.5 w-3.5 text-sage" />
              <span>People in batch</span>
            </span>
            <p className="mt-1 font-mono text-base font-semibold text-ink tabular-nums">
              {isLive
                ? participantCount !== null
                  ? `${participantCount} / ${BATCH_EXIT_THRESHOLD}`
                  : 'Loading…'
                : 'Not live yet'}
            </p>
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-sage" />
              <span>Batch window</span>
            </span>
            <p className="mt-1 font-mono text-base font-semibold text-ink tabular-nums">
              {isLive ? formatDeadline(batchDeadline) : '1 hour'}
            </p>
          </div>
        </div>

        {/* Optional Exit Address */}
        <label className="block">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">Exit wallet address</span>
            <span className="text-[11px] text-ink-muted">Optional</span>
          </div>
          <input
            type="text"
            value={exitAddressInput}
            onChange={(e) => setExitAddressInput(e.target.value)}
            disabled={!isLive}
            placeholder={
              address
                ? `${shortAddress(address)} (your connected wallet)`
                : '0x… (defaults to your connected wallet)'
            }
            aria-label="Optional exit wallet address"
            className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
          />
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            Leave blank to receive {selectedBucket.label} USDC in your connected wallet, or enter a fresh address.
          </p>
          {exitAddressInvalid && (
            <p className="mt-1 text-xs text-red-700">Enter a valid 0x wallet address.</p>
          )}
        </label>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          {!isLive ? (
            <button
              type="button"
              disabled
              className="w-full cursor-not-allowed rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white opacity-45"
            >
              Join {selectedBucket.label} batch (not live yet)
            </button>
          ) : userInCurrentBatch ? (
            <div className="space-y-2.5">
              <StatusBanner tone="success" title={`You're in batch #${currentBatchId.toString()}`}>
                Exit address:{' '}
                <span className="font-mono text-xs">
                  {userSlotExitRecipient ? shortAddress(userSlotExitRecipient) : '—'}
                </span>
                . You can leave anytime before the batch starts.
              </StatusBanner>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                transition={TACTILE_SPRING}
                onClick={handleLeave}
                disabled={!onBscTestnet || Boolean(busyStep)}
                className="w-full rounded-full border border-border-soft bg-canvas py-3 text-sm font-semibold text-ink transition-colors hover:border-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyStep ? busyStep : `Leave batch and return ${selectedBucket.denomLabel}`}
              </motion.button>
            </div>
          ) : !isOperator && onBscTestnet ? (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleApproveOperator}
              disabled={!onBscTestnet || Boolean(busyStep)}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyStep ? busyStep : 'Approve batcher (one-time)'}
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleJoin}
              disabled={!onBscTestnet || !sdk || exitAddressInvalid || Boolean(busyStep)}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyStep ? busyStep : `Join ${selectedBucket.label} batch`}
            </motion.button>
          )}

          {isLive && canExecuteNow && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleExecute}
              disabled={!onBscTestnet || Boolean(busyStep)}
              className="w-full rounded-full bg-sage py-3 text-sm font-semibold text-white transition-colors hover:bg-sage-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              Start batch exit now
            </motion.button>
          )}

          {isLive && canCancelNow && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleCancelExpired}
              disabled={!onBscTestnet || Boolean(busyStep)}
              className="w-full rounded-full border border-border-soft bg-canvas py-3 text-sm font-semibold text-ink transition-colors hover:border-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel expired solo batch
            </motion.button>
          )}
        </div>

        {busyStep && <p className="text-center text-xs font-medium text-sage-dark">{busyStep}</p>}

        {actionError && <StatusBanner tone="error">{actionError}</StatusBanner>}

        {txHash && (
          <StatusBanner tone="success" title="Transaction confirmed">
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
        )}

        {/* Plain-English rules & honest limits */}
        <div className="space-y-2 border-t border-border-soft pt-5 text-xs leading-relaxed text-ink-muted">
          <p>
            <strong className="font-semibold text-ink">How it runs:</strong> A batch starts as soon as{' '}
            {BATCH_EXIT_THRESHOLD} people join, or after 1 hour if at least{' '}
            {BATCH_EXIT_MIN_DEADLINE_PARTICIPANTS} people joined. If you&apos;re still alone after 1 hour, you can reclaim your private cUSDC.
          </p>
          <p>
            <strong className="font-semibold text-ink">What stays public:</strong> Joining addresses, exit addresses, and the fixed {selectedBucket.label} payout are visible on-chain. Using a fresh exit address helps separate your entry and exit only when other real people are in the same batch.
          </p>
        </div>

        {/* Technical details */}
        <TechnicalDetails
          rows={[
            { label: 'Buckets', value: '$10 / $100 / $500 cUSDC' },
            { label: 'Start rule', value: '4 joins, or 1h with 2+ joins' },
            { label: 'Leave anytime', value: 'Yes, before batch starts' },
            {
              label: 'Batcher contract',
              value: batcherAddress ? shortAddress(batcherAddress, 8, 6) : 'Not deployed on testnet yet',
              mono: Boolean(batcherAddress),
            },
          ]}
        />
      </section>
    </div>
  );
}
