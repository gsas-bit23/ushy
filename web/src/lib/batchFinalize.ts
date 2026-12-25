import type { ClearValue, ZamaSDK } from '@zama-fhe/sdk';
import type { Address, Hex, PublicClient } from 'viem';
import { FIXED_EXIT_BATCHER_ABI } from './abis';
import { BATCH_EXIT_BUCKETS } from './config';

export const BATCH_STATE = {
  Open: 0,
  Executing: 1,
  Finalized: 2,
  Cancelled: 3,
} as const;

export type BatchStateCode = (typeof BATCH_STATE)[keyof typeof BATCH_STATE];

export const BATCH_HISTORY_SCAN_LIMIT = 50;

const MAX_UINT64 = (1n << 64n) - 1n;
const ZERO_BYTES32_RE = /^0x0{64}$/i;

export class BatchAlreadyFinalizedError extends Error {
  readonly bucketId: number;
  readonly batchId: bigint;

  constructor(bucketId: number, batchId: bigint) {
    super('This batch was already paid out by someone else.');
    this.name = 'BatchAlreadyFinalizedError';
    this.bucketId = bucketId;
    this.batchId = batchId;
  }
}

export class BatchNotExecutingError extends Error {
  readonly bucketId: number;
  readonly batchId: bigint;
  readonly state: number;

  constructor(bucketId: number, batchId: bigint, state: number) {
    super('This batch is not waiting for payout right now.');
    this.name = 'BatchNotExecutingError';
    this.bucketId = bucketId;
    this.batchId = batchId;
    this.state = state;
  }
}

export class BatchDecryptionError extends Error {
  constructor(message = 'The privacy network is slow right now. Try finishing again in a minute.') {
    super(message);
    this.name = 'BatchDecryptionError';
  }
}

export interface BatchFinalizePrepared {
  args: readonly [
    bucketId: number,
    batchId: bigint,
    cleartextTotal: bigint,
    unwrapDecryptionProof: Hex,
    slotValids: readonly boolean[],
    validityDecryptionProof: Hex,
  ];
  bucketId: number;
  batchId: bigint;
  denomination: bigint;
  cleartextTotal: bigint;
  unwrapDecryptionProof: Hex;
  slotValids: boolean[];
  validityDecryptionProof: Hex;
  paidExitRecipients: Address[];
  totalSlots: number;
  validCount: number;
}

export interface PrepareBatchFinalizeParams {
  publicClient: PublicClient;
  sdk: ZamaSDK;
  batcherAddress: Address;
  bucketId: number;
  batchId: bigint;
}

export interface ScannedBatchItem {
  bucketId: number;
  bucketLabel: string;
  denomLabel: string;
  batchId: bigint;
  state: BatchStateCode;
  denomination: bigint;
  deadline: bigint;
  executedAt: bigint;
  participantCount: number;
  unwrapRequestId: Hex;
  finalizedValidCount: number;
}

export interface ReclaimableBatchItem {
  bucketId: number;
  bucketLabel: string;
  denomLabel: string;
  batchId: bigint;
  exitRecipient: Address;
}

export interface BatchScanResult {
  executing: ScannedBatchItem[];
  finalized: ScannedBatchItem[];
  reclaimable: ReclaimableBatchItem[];
}

function lookupClearValue(
  clearValues: Readonly<Record<Hex, ClearValue>>,
  handle: Hex,
): ClearValue {
  if (Object.prototype.hasOwnProperty.call(clearValues, handle)) {
    return clearValues[handle];
  }
  const target = handle.toLowerCase();
  for (const [key, value] of Object.entries(clearValues)) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

export function parseClearBool(value: ClearValue): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value !== 0n;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new BatchDecryptionError();
    }
    return value !== 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    try {
      return BigInt(trimmed) !== 0n;
    } catch {
      throw new BatchDecryptionError();
    }
  }
  throw new BatchDecryptionError();
}

export function parseClearUint64(value: ClearValue): bigint {
  let parsed: bigint;
  if (typeof value === 'bigint') {
    parsed = value;
  } else if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) {
      throw new BatchDecryptionError();
    }
    parsed = BigInt(value);
  } else if (typeof value === 'string') {
    try {
      parsed = BigInt(value.trim());
    } catch {
      throw new BatchDecryptionError();
    }
  } else {
    throw new BatchDecryptionError();
  }

  if (parsed < 0n || parsed > MAX_UINT64) {
    throw new BatchDecryptionError();
  }
  return parsed;
}

/**
 * Reads an executing batch's summary and slots on-chain, requests Zama KMS public
 * decryption proofs for both the unwrap total and the ordered slot validity flags,
 * and returns contract arguments for `FixedExitBatcher.finalize` plus the list of
 * exit recipients that will be paid.
 */
export async function prepareBatchFinalize(
  params: PrepareBatchFinalizeParams,
): Promise<BatchFinalizePrepared> {
  const { publicClient, sdk, batcherAddress, bucketId, batchId } = params;

  const [summary, slots] = await Promise.all([
    publicClient.readContract({
      address: batcherAddress,
      abi: FIXED_EXIT_BATCHER_ABI,
      functionName: 'getBatchSummary',
      args: [bucketId, batchId],
    }),
    publicClient.readContract({
      address: batcherAddress,
      abi: FIXED_EXIT_BATCHER_ABI,
      functionName: 'getBatchSlots',
      args: [bucketId, batchId],
    }),
  ]);

  const [stateRaw, denomination, , , , unwrapRequestId] = summary;
  const state = Number(stateRaw);

  if (state === BATCH_STATE.Finalized) {
    throw new BatchAlreadyFinalizedError(bucketId, batchId);
  }
  if (state !== BATCH_STATE.Executing) {
    throw new BatchNotExecutingError(bucketId, batchId, state);
  }

  const [, exitRecipients, validHandles] = slots;
  if (
    ZERO_BYTES32_RE.test(unwrapRequestId) ||
    validHandles.length === 0 ||
    validHandles.length !== exitRecipients.length
  ) {
    throw new BatchNotExecutingError(bucketId, batchId, state);
  }

  let unwrapDec;
  let validityDec;
  try {
    [unwrapDec, validityDec] = await Promise.all([
      sdk.decryption.decryptPublicValues([unwrapRequestId]),
      sdk.decryption.decryptPublicValues([...validHandles]),
    ]);
  } catch {
    throw new BatchDecryptionError();
  }

  const cleartextTotal = parseClearUint64(
    lookupClearValue(unwrapDec.clearValues, unwrapRequestId),
  );
  const unwrapDecryptionProof = unwrapDec.decryptionProof;

  const slotValids = validHandles.map((handle) =>
    parseClearBool(lookupClearValue(validityDec.clearValues, handle)),
  );
  const validityDecryptionProof = validityDec.decryptionProof;

  const paidExitRecipients: Address[] = [];
  for (let i = 0; i < slotValids.length; i++) {
    if (slotValids[i]) {
      paidExitRecipients.push(exitRecipients[i]);
    }
  }

  const validCount = paidExitRecipients.length;
  const expectedTotal = BigInt(validCount) * denomination;
  if (cleartextTotal !== expectedTotal) {
    throw new BatchDecryptionError();
  }

  return {
    args: [
      bucketId,
      batchId,
      cleartextTotal,
      unwrapDecryptionProof,
      slotValids,
      validityDecryptionProof,
    ] as const,
    bucketId,
    batchId,
    denomination,
    cleartextTotal,
    unwrapDecryptionProof,
    slotValids,
    validityDecryptionProof,
    paidExitRecipients,
    totalSlots: validHandles.length,
    validCount,
  };
}

function getBucketMeta(bucketId: number) {
  return (
    BATCH_EXIT_BUCKETS.find((b) => b.id === bucketId) ?? {
      id: bucketId,
      label: `Bucket #${bucketId}`,
      denomLabel: 'cUSDC',
      amount: 0n,
    }
  );
}

type BatchSummaryTuple = readonly [
  state: number,
  denomination: bigint,
  deadline: bigint,
  executedAt: bigint,
  participantCount: bigint,
  unwrapRequestId: Hex,
  finalizedValidCount: bigint,
];

type SlotTuple = readonly [
  inBatch: boolean,
  exitRecipient: Address,
  acceptedHandle: Hex,
  validHandle: Hex,
  reclaimed: boolean,
];

async function readBatchSummaries(
  publicClient: PublicClient,
  batcherAddress: Address,
  targets: Array<{ bucketId: number; batchId: bigint }>,
): Promise<Array<BatchSummaryTuple | null>> {
  if (targets.length === 0) return [];

  try {
    const results = await publicClient.multicall({
      allowFailure: true,
      contracts: targets.map(({ bucketId, batchId }) => ({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'getBatchSummary' as const,
        args: [bucketId, batchId] as const,
      })),
    });

    return results.map((res) =>
      res.status === 'success' ? (res.result as BatchSummaryTuple) : null,
    );
  } catch {
    return Promise.all(
      targets.map(async ({ bucketId, batchId }) => {
        try {
          const result = await publicClient.readContract({
            address: batcherAddress,
            abi: FIXED_EXIT_BATCHER_ABI,
            functionName: 'getBatchSummary',
            args: [bucketId, batchId],
          });
          return result as BatchSummaryTuple;
        } catch {
          return null;
        }
      }),
    );
  }
}

async function readUserSlots(
  publicClient: PublicClient,
  batcherAddress: Address,
  userAddress: Address,
  targets: Array<{ bucketId: number; batchId: bigint }>,
): Promise<Array<SlotTuple | null>> {
  if (targets.length === 0) return [];

  try {
    const results = await publicClient.multicall({
      allowFailure: true,
      contracts: targets.map(({ bucketId, batchId }) => ({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'getSlotFor' as const,
        args: [bucketId, batchId, userAddress] as const,
      })),
    });

    return results.map((res) =>
      res.status === 'success' ? (res.result as SlotTuple) : null,
    );
  } catch {
    return Promise.all(
      targets.map(async ({ bucketId, batchId }) => {
        try {
          const result = await publicClient.readContract({
            address: batcherAddress,
            abi: FIXED_EXIT_BATCHER_ABI,
            functionName: 'getSlotFor',
            args: [bucketId, batchId, userAddress],
          });
          return result as SlotTuple;
        } catch {
          return null;
        }
      }),
    );
  }
}

/**
 * Scans all three buckets (`0..2`) across `max(0, currentBatchId - maxLookback) .. currentBatchId`
 * (inclusive) to find:
 * - batches in `Executing` state waiting to finish payout
 * - batches in `Finalized` state (recently paid out)
 * - `Cancelled` batches where `userAddress` has an unreclaimed slot
 */
export async function scanBatchesAcrossBuckets(params: {
  publicClient: PublicClient;
  batcherAddress: Address;
  userAddress?: Address | null;
  maxLookback?: number;
}): Promise<BatchScanResult> {
  const {
    publicClient,
    batcherAddress,
    userAddress,
    maxLookback = BATCH_HISTORY_SCAN_LIMIT,
  } = params;

  const bucketIds = BATCH_EXIT_BUCKETS.map((b) => b.id);
  const currentIds = await Promise.all(
    bucketIds.map((bucketId) =>
      publicClient.readContract({
        address: batcherAddress,
        abi: FIXED_EXIT_BATCHER_ABI,
        functionName: 'currentBatchId',
        args: [bucketId],
      }),
    ),
  );

  const lookback = BigInt(Math.max(0, maxLookback));
  const targets: Array<{ bucketId: number; batchId: bigint }> = [];

  for (let i = 0; i < bucketIds.length; i++) {
    const bucketId = bucketIds[i];
    const currentId = currentIds[i];
    const startId = currentId > lookback ? currentId - lookback : 0n;
    for (let id = startId; id <= currentId; id++) {
      targets.push({ bucketId, batchId: id });
    }
  }

  const summaries = await readBatchSummaries(publicClient, batcherAddress, targets);

  const executing: ScannedBatchItem[] = [];
  const finalized: ScannedBatchItem[] = [];
  const cancelledTargets: Array<{ bucketId: number; batchId: bigint }> = [];

  for (let i = 0; i < targets.length; i++) {
    const summary = summaries[i];
    if (!summary) continue;

    const { bucketId, batchId } = targets[i];
    const [
      stateRaw,
      denomination,
      deadline,
      executedAt,
      participantCount,
      unwrapRequestId,
      finalizedValidCount,
    ] = summary;
    const state = Number(stateRaw) as BatchStateCode;
    const meta = getBucketMeta(bucketId);

    const item: ScannedBatchItem = {
      bucketId,
      bucketLabel: meta.label,
      denomLabel: meta.denomLabel,
      batchId,
      state,
      denomination,
      deadline,
      executedAt,
      participantCount: Number(participantCount),
      unwrapRequestId,
      finalizedValidCount: Number(finalizedValidCount),
    };

    if (state === BATCH_STATE.Executing) {
      executing.push(item);
    } else if (state === BATCH_STATE.Finalized) {
      finalized.push(item);
    } else if (state === BATCH_STATE.Cancelled) {
      cancelledTargets.push({ bucketId, batchId });
    }
  }

  const byMostRecent = (a: ScannedBatchItem, b: ScannedBatchItem) => {
    if (b.executedAt !== a.executedAt) return b.executedAt > a.executedAt ? 1 : -1;
    if (b.batchId !== a.batchId) return b.batchId > a.batchId ? 1 : -1;
    return a.bucketId - b.bucketId;
  };

  executing.sort(byMostRecent);
  finalized.sort(byMostRecent);

  const reclaimable: ReclaimableBatchItem[] = [];
  if (userAddress && cancelledTargets.length > 0) {
    const slots = await readUserSlots(
      publicClient,
      batcherAddress,
      userAddress,
      cancelledTargets,
    );
    for (let i = 0; i < cancelledTargets.length; i++) {
      const slot = slots[i];
      if (!slot) continue;
      const [inBatch, exitRecipient, , , reclaimed] = slot;
      if (inBatch && !reclaimed) {
        const { bucketId, batchId } = cancelledTargets[i];
        const meta = getBucketMeta(bucketId);
        reclaimable.push({
          bucketId,
          bucketLabel: meta.label,
          denomLabel: meta.denomLabel,
          batchId,
          exitRecipient,
        });
      }
    }
    reclaimable.sort((a, b) => {
      if (b.batchId !== a.batchId) return b.batchId > a.batchId ? 1 : -1;
      return a.bucketId - b.bucketId;
    });
  }

  return { executing, finalized, reclaimable };
}

function collectErrorText(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  const seen = new Set<unknown>();

  while (current && !seen.has(current)) {
    seen.add(current);
    if (current instanceof Error) {
      parts.push(current.name, current.message);
      const record = current as unknown as Record<string, unknown>;
      if (typeof record.shortMessage === 'string') parts.push(record.shortMessage);
      if (typeof record.details === 'string') parts.push(record.details);
      current = record.cause;
    } else if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (typeof record.message === 'string') parts.push(record.message);
      if (typeof record.shortMessage === 'string') parts.push(record.shortMessage);
      if (typeof record.reason === 'string') parts.push(record.reason);
      current = record.cause;
    } else {
      parts.push(String(current));
      break;
    }
  }

  return parts.join(' ');
}

/**
 * Plain-English error mapper for `/batch` that never leaks raw RPC or SDK errors.
 */
export function friendlyBatchError(
  err: unknown,
  context: 'general' | 'finalize' = 'general',
): string {
  if (err instanceof BatchAlreadyFinalizedError) {
    return 'This batch was already paid out by someone else.';
  }
  if (err instanceof BatchDecryptionError) {
    return 'The privacy network is slow right now. Try finishing again in a minute.';
  }
  if (err instanceof BatchNotExecutingError) {
    return 'This batch is not waiting for payout right now.';
  }

  const raw = collectErrorText(err);

  if (/user rejected|user denied|rejected the request|action_rejected/i.test(raw)) {
    return 'Cancelled in your wallet.';
  }
  if (/BatchNotExecuting/i.test(raw)) {
    return 'This batch was already paid out by someone else.';
  }
  if (/ERC7984UnauthorizedSpender/i.test(raw)) {
    return 'Please approve the batcher once before joining.';
  }
  if (/DuplicateJoiner/i.test(raw)) {
    return 'You already have a spot in this batch.';
  }
  if (/BatchNotReady/i.test(raw)) {
    return 'This batch does not have enough people to start yet.';
  }
  if (/BatchFull/i.test(raw)) {
    return 'This batch is full. Start it to open the next one.';
  }
  if (/BatchNotOpen/i.test(raw)) {
    return 'This batch has already moved on. Refresh to see the new open batch.';
  }
  if (/BatchCanExecute/i.test(raw)) {
    return 'This batch has enough people to start instead of cancelling.';
  }
  if (/BatchNotCancelled/i.test(raw)) {
    return 'This batch is not cancelled, so there is nothing to reclaim.';
  }
  if (/NotInBatch/i.test(raw)) {
    return 'Your wallet is not in this batch.';
  }
  if (/AlreadyReclaimed/i.test(raw)) {
    return 'You already reclaimed your deposit from this batch.';
  }
  if (/DeadlineNotReached/i.test(raw)) {
    return 'Wait until the 1-hour window ends before cancelling.';
  }
  if (/insufficient funds|exceeds the balance of the account/i.test(raw)) {
    return 'Not enough tBNB in your wallet to pay gas.';
  }
  if (
    context === 'finalize' ||
    /relayer|decryption|kms|timeout|timed out|abort|fetch failed|network/i.test(raw)
  ) {
    return context === 'finalize'
      ? 'The privacy network is slow right now. Try finishing again in a minute.'
      : 'The network is busy right now. Please try again in a moment.';
  }

  return 'Something went wrong. Please try again in a moment.';
}
