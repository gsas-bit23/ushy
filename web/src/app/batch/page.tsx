'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  RefreshCw,
  RotateCcw,
  Send,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAddress, type Address, type Hex } from 'viem';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { TechnicalDetails } from '@/components/TechnicalDetails';
import { CUSDC_ABI, FIXED_EXIT_BATCHER_ABI } from '@/lib/abis';
import {
  BATCH_STATE,
  BatchAlreadyFinalizedError,
  BatchDecryptionError,
  friendlyBatchError,
  prepareBatchFinalize,
  scanBatchesAcrossBuckets,
  type ReclaimableBatchItem,
  type ScannedBatchItem,
} from '@/lib/batchFinalize';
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
import { shortAddress } from '@/lib/format';
import { encryptUint64Batch } from '@/lib/zama';

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 30,
};

interface FinalizeSuccessState {
  bucketId: number;
  bucketLabel: string;
  batchId: bigint;
  txHash: Hex;
  paidExitRecipients: Address[];
  totalSlots: number;
}

interface FinalizeNoticeState {
  tone: 'honest' | 'error' | 'info';
  message: string;
}

function formatDeadline(deadlineSec: bigint, nowSec: number): string {
  if (deadlineSec === 0n) return 'Starts on first join';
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
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txLabel, setTxLabel] = useState<string | null>(null);
  const [finalizeSuccess, setFinalizeSuccess] = useState<FinalizeSuccessState | null>(null);
  const [finalizeNotice, setFinalizeNotice] = useState<FinalizeNoticeState | null>(null);
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  const isBusy = Boolean(busyKey);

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

  // Scan all 3 buckets across recent batch IDs for executing, finalized, and reclaimable cancelled batches.
  const {
    data: batchScan,
    refetch: refetchScan,
    isFetching: loadingScan,
  } = useQuery({
    queryKey: ['batch-exit-scan', batcherAddress, address ?? 'anon'],
    enabled: isLive && Boolean(batcherAddress) && Boolean(publicClient),
    staleTime: 10_000,
    queryFn: async () => {
      if (!batcherAddress || !publicClient) {
        return { executing: [], finalized: [], reclaimable: [] };
      }
      return scanBatchesAcrossBuckets({
        publicClient,
        batcherAddress,
        userAddress: address ?? null,
      });
    },
  });

  const executingBatches = batchScan?.executing ?? [];
  const recentlyPaidBatches = useMemo(
    () => (batchScan?.finalized ?? []).slice(0, 5),
    [batchScan?.finalized],
  );
  const reclaimableBatches = batchScan?.reclaimable ?? [];

  // Keep the deadline countdown fresh while a batch timer is running.
  useEffect(() => {
    if (!isLive || batchDeadline === 0n) return;
    setNowSec(Math.floor(Date.now() / 1000));
    const timer = window.setInterval(() => {
      const nextNow = Math.floor(Date.now() / 1000);
      setNowSec(nextNow);
      if (nextNow >= Number(batchDeadline)) {
        void refetchSummary();
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isLive, batchDeadline, refetchSummary]);

  const resolvedExitRecipient: Address | null = useMemo(() => {
    const trimmed = exitAddressInput.trim();
    if (!trimmed) return address ?? null;
    return isAddress(trimmed) ? trimmed : null;
  }, [exitAddressInput, address]);

  const exitAddressInvalid =
    exitAddressInput.trim().length > 0 && !isAddress(exitAddressInput.trim());

  const refreshAll = useCallback(async () => {
    if (!isLive) return;
    await Promise.all([refetchSummary(), refetchSlot(), refetchOperator(), refetchScan()]);
  }, [isLive, refetchSummary, refetchSlot, refetchOperator, refetchScan]);

  const handleApproveOperator = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setTxLabel(null);
    setBusyKey('approve');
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
        setBusyStep('Confirming approval…');
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      setTxLabel('Batcher approved');
      await refreshAll();
    } catch (err) {
      setActionError(friendlyBatchError(err));
    } finally {
      setBusyKey(null);
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, writeContractAsync, publicClient, refreshAll]);

  const handleJoin = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet || !address || !sdk) return;
    setActionError(null);
    setTxHash(null);
    setTxLabel(null);

    if (!resolvedExitRecipient) {
      setActionError('Enter a valid exit wallet address or leave it blank to use your connected wallet.');
      return;
    }

    setBusyKey('join');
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
      setTxLabel(`Joined ${selectedBucket.label} batch`);
      await refreshAll();
    } catch (err) {
      setActionError(friendlyBatchError(err));
    } finally {
      setBusyKey(null);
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
    refreshAll,
  ]);

  const handleLeave = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setTxLabel(null);
    setBusyKey('leave');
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
        setBusyStep('Confirming on BSC Testnet…');
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      setTxLabel('Left batch and returned private cUSDC');
      await refreshAll();
    } catch (err) {
      setActionError(friendlyBatchError(err));
    } finally {
      setBusyKey(null);
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refreshAll]);

  const handleExecute = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setTxLabel(null);
    setBusyKey('execute');
    setBusyStep('Starting batch…');
    try {
      const hash = await writeContractAsync({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'execute',
        args: [selectedBucket.id],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      if (publicClient) {
        setBusyStep('Confirming on BSC Testnet…');
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      setTxLabel('Batch started — finish payout below');
      await refreshAll();
    } catch (err) {
      setActionError(friendlyBatchError(err));
    } finally {
      setBusyKey(null);
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refreshAll]);

  const handleCancelExpired = useCallback(async () => {
    if (!batcherAddress || !onBscTestnet) return;
    setActionError(null);
    setTxHash(null);
    setTxLabel(null);
    setBusyKey('cancel');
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
        setBusyStep('Confirming on BSC Testnet…');
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxHash(hash);
      setTxLabel('Expired batch cancelled');
      await refreshAll();
    } catch (err) {
      setActionError(friendlyBatchError(err));
    } finally {
      setBusyKey(null);
      setBusyStep(null);
    }
  }, [batcherAddress, onBscTestnet, selectedBucket.id, writeContractAsync, publicClient, refreshAll]);

  const handleReclaim = useCallback(
    async (bucketId: number, batchId: bigint, label: string) => {
      if (!batcherAddress || !onBscTestnet) return;
      setActionError(null);
      setTxHash(null);
      setTxLabel(null);
      const key = `reclaim:${bucketId}:${batchId.toString()}`;
      setBusyKey(key);
      setBusyStep('Reclaiming your deposit…');
      try {
        const hash = await writeContractAsync({
          address: batcherAddress,
          abi: FIXED_EXIT_BATCHER_ABI,
          functionName: 'reclaim',
          args: [bucketId, batchId],
          chainId: BSC_TESTNET_CHAIN_ID,
        });
        if (publicClient) {
          setBusyStep('Confirming reclaim…');
          await publicClient.waitForTransactionReceipt({ hash });
        }
        setTxHash(hash);
        setTxLabel(`Reclaimed ${label} from batch #${batchId.toString()}`);
        await refreshAll();
      } catch (err) {
        setActionError(friendlyBatchError(err));
      } finally {
        setBusyKey(null);
        setBusyStep(null);
      }
    },
    [batcherAddress, onBscTestnet, writeContractAsync, publicClient, refreshAll],
  );

  const handleFinalizeBatch = useCallback(
    async (batch: ScannedBatchItem) => {
      if (!batcherAddress || !publicClient) return;
      if (!sdk || !onBscTestnet) {
        setFinalizeNotice({
          tone: 'honest',
          message: 'Connect your wallet on BSC Testnet to finish a batch.',
        });
        return;
      }

      setFinalizeNotice(null);
      setFinalizeSuccess(null);
      const key = `finalize:${batch.bucketId}:${batch.batchId.toString()}`;
      setBusyKey(key);
      setBusyStep('Getting payout proof from privacy network…');

      try {
        const prepared = await prepareBatchFinalize({
          publicClient,
          sdk,
          batcherAddress,
          bucketId: batch.bucketId,
          batchId: batch.batchId,
        });

        setBusyStep('Confirm payout in your wallet…');
        const hash = await writeContractAsync({
          address: batcherAddress,
          abi: FIXED_EXIT_BATCHER_ABI,
          functionName: 'finalize',
          args: prepared.args,
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusyStep('Confirming payout on BSC Testnet…');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== 'success') {
          throw new Error('The payout transaction failed on BSC Testnet. Refresh and try again.');
        }

        setFinalizeSuccess({
          bucketId: batch.bucketId,
          bucketLabel: batch.bucketLabel,
          batchId: batch.batchId,
          txHash: hash,
          paidExitRecipients: prepared.paidExitRecipients,
          totalSlots: prepared.totalSlots,
        });
        await refreshAll();
      } catch (err) {
        if (err instanceof BatchAlreadyFinalizedError) {
          setFinalizeNotice({
            tone: 'honest',
            message: 'This batch was already paid out by someone else.',
          });
          await refreshAll();
          return;
        }
        if (err instanceof BatchDecryptionError) {
          setFinalizeNotice({
            tone: 'error',
            message: 'The privacy network is slow right now. Try finishing again in a minute.',
          });
          return;
        }

        // Check if someone else finalized the batch while we were signing/submitting.
        try {
          const latest = await publicClient.readContract({
            address: batcherAddress,
            abi: FIXED_EXIT_BATCHER_ABI,
            functionName: 'getBatchSummary',
            args: [batch.bucketId, batch.batchId],
          });
          if (Number(latest[0]) === BATCH_STATE.Finalized) {
            setFinalizeNotice({
              tone: 'honest',
              message: 'This batch was already paid out by someone else.',
            });
            await refreshAll();
            return;
          }
        } catch {
          // Ignore follow-up read failure and use plain error mapper below.
        }

        const msg = friendlyBatchError(err, 'finalize');
        const isAlreadyPaid = /already paid out/i.test(msg);
        const isCancelled = /Cancelled in your wallet/i.test(msg);
        setFinalizeNotice({
          tone: isAlreadyPaid ? 'honest' : isCancelled ? 'info' : 'error',
          message: msg,
        });
        if (isAlreadyPaid) {
          await refreshAll();
        }
      } finally {
        setBusyKey(null);
        setBusyStep(null);
      }
    },
    [batcherAddress, publicClient, sdk, onBscTestnet, writeContractAsync, refreshAll],
  );

  const isRefreshing = loadingSummary || loadingScan;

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
      <section className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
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
            Everyone in a batch withdraws the same amount, so amounts can&apos;t be matched. Hiding only works when other real people join the same batch.
          </p>
        </div>

        {isLive && (
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={TACTILE_SPRING}
            onClick={refreshAll}
            disabled={isRefreshing}
            aria-label="Refresh batches"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-soft bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-ink/25 hover:text-ink"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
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
          Connect your wallet on BSC Testnet to join, leave, start, or finish a batch exit.
        </StatusBanner>
      )}

      {/* Reclaimable cancelled batches for the connected user */}
      {isLive && reclaimableBatches.length > 0 && (
        <section className="space-y-3 rounded-[28px] border border-amber-ink/20 bg-amber-soft/50 p-5 shadow-2xs sm:p-6">
          <div className="flex items-start gap-2.5">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-ink">
                Reclaim from cancelled {reclaimableBatches.length === 1 ? 'batch' : 'batches'}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                These batches expired with too few people. Pull your private cUSDC back anytime.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {reclaimableBatches.map((item: ReclaimableBatchItem) => {
              const key = `reclaim:${item.bucketId}:${item.batchId.toString()}`;
              const reclaimingThis = busyKey === key;
              return (
                <div
                  key={key}
                  className="flex flex-col gap-3 rounded-2xl border border-amber-ink/15 bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                        {item.denomLabel}
                      </span>
                      <span className="rounded-full border border-border-soft bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                        Batch #{item.batchId.toString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Cancelled after 1-hour window
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    transition={TACTILE_SPRING}
                    onClick={() => handleReclaim(item.bucketId, item.batchId, item.denomLabel)}
                    disabled={!onBscTestnet || isBusy}
                    className="w-full shrink-0 rounded-full bg-obsidian px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    {reclaimingThis && busyStep ? busyStep : `Reclaim ${item.denomLabel}`}
                  </motion.button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Current Open Batch Card */}
      <section className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-8">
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
                    setTxLabel(null);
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

        {/* Current Open Batch Status Strip */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="font-medium text-ink">
              Current open batch{isLive ? ` #${currentBatchId.toString()}` : ''}
            </span>
            <span className="rounded-full border border-border-soft bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              {isLive ? 'Open' : 'Preview'}
            </span>
          </div>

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
                {isLive ? formatDeadline(batchDeadline, nowSec) : '1 hour'}
              </p>
            </div>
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
        <div className="space-y-3">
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
                disabled={!onBscTestnet || isBusy}
                className="w-full rounded-full border border-border-soft bg-canvas py-3 text-sm font-semibold text-ink transition-colors hover:border-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyKey === 'leave' && busyStep
                  ? busyStep
                  : `Leave batch and return ${selectedBucket.denomLabel}`}
              </motion.button>
            </div>
          ) : !isOperator && onBscTestnet ? (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleApproveOperator}
              disabled={!onBscTestnet || isBusy}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyKey === 'approve' && busyStep ? busyStep : 'Approve batcher (one-time)'}
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={TACTILE_SPRING}
              onClick={handleJoin}
              disabled={!onBscTestnet || !sdk || exitAddressInvalid || isBusy}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyKey === 'join' && busyStep ? busyStep : `Join ${selectedBucket.label} batch`}
            </motion.button>
          )}

          {/* Start batch button (enabled only when canExecuteNow) */}
          {isLive && (
            <div className="space-y-1.5">
              <motion.button
                type="button"
                whileHover={canExecuteNow && onBscTestnet && !isBusy ? { y: -1 } : undefined}
                whileTap={canExecuteNow && onBscTestnet && !isBusy ? { scale: 0.985 } : undefined}
                transition={TACTILE_SPRING}
                onClick={handleExecute}
                disabled={!canExecuteNow || !onBscTestnet || isBusy}
                className="w-full rounded-full bg-sage py-3 text-sm font-semibold text-white transition-colors hover:bg-sage-dark disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === 'execute' && busyStep ? busyStep : 'Start batch'}
              </motion.button>
              {!canExecuteNow && (
                <p className="text-center text-[11px] text-ink-muted">
                  Start batch unlocks at {BATCH_EXIT_THRESHOLD} joins, or after 1 hour with{' '}
                  {BATCH_EXIT_MIN_DEADLINE_PARTICIPANTS}+ joins.
                </p>
              )}
            </div>
          )}

          {/* Cancel expired batch button when canCancelNow */}
          {isLive && canCancelNow && (
            <div className="space-y-2">
              {userInCurrentBatch && (
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.985 }}
                  transition={TACTILE_SPRING}
                  onClick={() =>
                    handleReclaim(selectedBucket.id, currentBatchId, selectedBucket.denomLabel)
                  }
                  disabled={!onBscTestnet || isBusy}
                  className="w-full rounded-full bg-obsidian py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyKey === `reclaim:${selectedBucket.id}:${currentBatchId.toString()}` &&
                  busyStep
                    ? busyStep
                    : `Reclaim ${selectedBucket.denomLabel} from expired batch`}
                </motion.button>
              )}
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                transition={TACTILE_SPRING}
                onClick={handleCancelExpired}
                disabled={!onBscTestnet || isBusy}
                className="w-full rounded-full border border-border-soft bg-canvas py-3 text-sm font-semibold text-ink transition-colors hover:border-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyKey === 'cancel' && busyStep ? busyStep : 'Cancel expired batch'}
              </motion.button>
            </div>
          )}
        </div>

        {busyStep && !busyKey?.startsWith('finalize:') && (
          <p className="text-center text-xs font-medium text-sage-dark">{busyStep}</p>
        )}

        {actionError && <StatusBanner tone="error">{actionError}</StatusBanner>}

        {txHash && (
          <StatusBanner tone="success" title={txLabel ?? 'Transaction confirmed'}>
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
      </section>

      {/* Batches Waiting to Finish Payout */}
      <section className="space-y-4 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-8">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-lg font-semibold tracking-[-0.02em] text-ink">
              <Send className="h-4 w-4 text-sage" />
              <span>Batches waiting to finish payout</span>
            </h2>
            {isLive && executingBatches.length > 0 && (
              <span className="rounded-full bg-sage-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-sage-dark tabular-nums">
                {executingBatches.length}
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            After a batch starts, payout needs Zama&apos;s public decryption proof. Anyone can finish a waiting batch at any time, with no expiry.
          </p>
        </div>

        {isLive && !sdk && (
          <StatusBanner tone="honest">
            Connect your wallet on BSC Testnet to finish a batch.
          </StatusBanner>
        )}

        {finalizeNotice && (
          <StatusBanner tone={finalizeNotice.tone}>{finalizeNotice.message}</StatusBanner>
        )}

        {finalizeSuccess && (
          <StatusBanner
            tone="success"
            title={`Batch #${finalizeSuccess.batchId.toString()} paid out`}
          >
            <div className="space-y-2">
              <p className="text-xs">
                {finalizeSuccess.paidExitRecipients.length > 0
                  ? `Paid ${finalizeSuccess.bucketLabel} USDC each to ${finalizeSuccess.paidExitRecipients.length} valid exit ${
                      finalizeSuccess.paidExitRecipients.length === 1 ? 'address' : 'addresses'
                    }.`
                  : 'Finished with no valid deposits to pay out.'}{' '}
                <a
                  href={`${BSCSCAN_TESTNET_URL}/tx/${finalizeSuccess.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline"
                >
                  <span>View on BscScan</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>

              {finalizeSuccess.paidExitRecipients.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 pt-0.5">
                  {finalizeSuccess.paidExitRecipients.map((recipient, idx) => (
                    <li key={`${recipient}-${idx}`}>
                      <a
                        href={`${BSCSCAN_TESTNET_URL}/address/${recipient}`}
                        target="_blank"
                        rel="noreferrer"
                        title={recipient}
                        className="inline-flex items-center gap-1 rounded-full border border-sage/25 bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-sage-dark transition-colors hover:border-sage/40"
                      >
                        <span>{shortAddress(recipient, 6, 4)}</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </StatusBanner>
        )}

        {!isLive ? (
          <div className="rounded-2xl border border-border-soft bg-canvas p-4 text-xs leading-relaxed text-ink-muted">
            Once batch exits are live on BSC Testnet, any started batch across $10, $100, and $500 will appear here until someone finishes its payout.
          </div>
        ) : loadingScan && !batchScan ? (
          <div className="rounded-2xl border border-border-soft bg-canvas p-4 text-xs text-ink-muted">
            Checking started batches across $10, $100, and $500…
          </div>
        ) : executingBatches.length === 0 ? (
          <div className="rounded-2xl border border-border-soft bg-canvas p-4 text-xs leading-relaxed text-ink-muted">
            No batches are waiting for payout right now. Start a ready batch above and it will show up here.
          </div>
        ) : (
          <div className="space-y-3">
            {executingBatches.map((batch) => {
              const key = `finalize:${batch.bucketId}:${batch.batchId.toString()}`;
              const finishingThis = busyKey === key;
              return (
                <div
                  key={key}
                  className="flex flex-col gap-3 rounded-2xl border border-border-soft bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-semibold text-ink tabular-nums">
                        {batch.bucketLabel}
                      </span>
                      <span className="rounded-full border border-border-soft bg-surface px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                        Batch #{batch.batchId.toString()}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {batch.participantCount}{' '}
                      {batch.participantCount === 1 ? 'person' : 'people'} &middot; Waiting for
                      payout
                    </p>
                    {finishingThis && busyStep && (
                      <p className="text-xs font-medium text-sage-dark">{busyStep}</p>
                    )}
                  </div>

                  <motion.button
                    type="button"
                    whileHover={sdk && onBscTestnet && !isBusy ? { y: -1 } : undefined}
                    whileTap={sdk && onBscTestnet && !isBusy ? { scale: 0.98 } : undefined}
                    transition={TACTILE_SPRING}
                    onClick={() => handleFinalizeBatch(batch)}
                    disabled={!sdk || !onBscTestnet || isBusy}
                    className="w-full shrink-0 rounded-full bg-obsidian px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                  >
                    {finishingThis ? 'Finishing…' : 'Finish batch & pay out'}
                  </motion.button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently Paid Out (optional compact list) */}
      {isLive && recentlyPaidBatches.length > 0 && (
        <section className="space-y-3 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-6">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <CheckCircle2 className="h-4 w-4 text-sage" />
            <span>Recently paid out</span>
          </h2>
          <div className="divide-y divide-border-soft rounded-2xl border border-border-soft bg-canvas">
            {recentlyPaidBatches.map((batch) => (
              <div
                key={`finalized:${batch.bucketId}:${batch.batchId.toString()}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {batch.bucketLabel}
                  </span>
                  <span className="font-mono text-ink-muted">
                    Batch #{batch.batchId.toString()}
                  </span>
                </div>
                <span className="text-ink-muted tabular-nums">
                  {batch.finalizedValidCount} of {batch.participantCount} paid
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Honest Rules & Limits Card */}
      <section className="space-y-4 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-8">
        <div className="space-y-2.5 text-xs leading-relaxed text-ink-muted">
          <p>
            <strong className="font-semibold text-ink">How it runs:</strong> A batch can start at{' '}
            {BATCH_EXIT_THRESHOLD} joins, or after 1 hour with at least{' '}
            {BATCH_EXIT_MIN_DEADLINE_PARTICIPANTS} joins. If you&apos;re still alone after 1 hour, you can cancel and reclaim your private cUSDC.
          </p>
          <p>
            <strong className="font-semibold text-ink">After a batch starts:</strong> Payout needs Zama&apos;s public decryption proof. Anyone can click &ldquo;Finish batch &amp; pay out&rdquo; whenever the proof is ready, with no expiry.
          </p>
          <p>
            <strong className="font-semibold text-ink">What stays public &amp; real limits:</strong> Joining addresses, exit addresses, and the fixed payout amount are public on-chain. Hiding only works when other real people are in the same batch. Invalid or underfunded joins never get paid, but they can pad the join count and shrink the real crowd.
          </p>
        </div>

        <TechnicalDetails
          rows={[
            { label: 'Buckets', value: '$10 / $100 / $500 cUSDC' },
            { label: 'Start rule', value: '4 joins, or 1h with 2+ joins' },
            { label: 'Leave anytime', value: 'Yes, before batch starts' },
            { label: 'Finish payout', value: 'Anyone, via Zama public decryption (no expiry)' },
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
