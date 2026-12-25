import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  defineChain,
  getAddress,
  http,
  isAddress,
  zeroAddress,
  type Address,
  type Hex,
  type LocalAccount,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { POCKET_ROUTER_ABI } from '../lib/abis';
import {
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  DEPLOYED_POCKET_ROUTER_ADDRESS,
} from '../lib/config';

export const MIN_LIVE_FEE_WEI = 200_000_000n; // 0.2 gwei legacy minimum for BSC Testnet
export const MIN_FEE_GWEI = '0.2';
export const GAS_CAP = 950_000n;
export const MAX_BODY_BYTES = 2048;
export const MAX_DEADLINE_AHEAD_SECONDS = 86_400n; // 1 day
export const DEFAULT_RECEIPT_TIMEOUT_MS = 40_000;
export const DEFAULT_STATUS_CACHE_TTL_MS = 15_000;

const DEFAULT_BSC_TESTNET_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
const PRIVATE_KEY_RE = /^(0x)?[0-9a-fA-F]{64}$/;
const DECIMAL_UINT_RE = /^\d+$/;
const SIGNATURE_HEX_RE = /^0x([0-9a-fA-F]{128}|[0-9a-fA-F]{130})$/;
const UINT256_MAX = (1n << 256n) - 1n;
const UINT64_MAX = (1n << 64n) - 1n;
const ALLOWED_BODY_KEYS = new Set(['openLinkId', 'recipient', 'deadline', 'signature', 'chainId']);

const KNOWN_ROUTER_ERRORS = [
  'UnknownLink',
  'LinkAlreadyClaimed',
  'LinkAlreadyReclaimed',
  'LinkExpired',
  'SignatureExpired',
  'InvalidSignature',
  'ZeroAddress',
] as const;

type KnownRouterError = (typeof KNOWN_ROUTER_ERRORS)[number];

const KNOWN_ROUTER_ERROR_RE = new RegExp(`\\b(${KNOWN_ROUTER_ERRORS.join('|')})\\b`);

const BSC_TESTNET_CHAIN = defineChain({
  id: BSC_TESTNET_CHAIN_ID,
  name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: {
    default: { http: [DEFAULT_BSC_TESTNET_RPC_URL] },
  },
});

export interface OpenClaimLinkRecord {
  sender: Address;
  claimSigner: Address;
  expiresAt: bigint;
  claimed: boolean;
  reclaimed: boolean;
}

export interface MinedReceiptLog {
  address: Address;
  data: Hex;
  topics: readonly Hex[];
}

export interface MinedReceiptResult {
  status: 'success' | 'reverted';
  logs: readonly MinedReceiptLog[];
}

export interface SubmitClaimTxParams {
  routerAddress: Address;
  openLinkId: bigint;
  recipient: Address;
  deadline: bigint;
  signature: Hex;
  gas: bigint;
  gasPrice: bigint;
  nonce: number;
  type: 'legacy';
}

export interface RelayChainClient {
  getBalance(address: Address): Promise<bigint>;
  getGasPrice(): Promise<bigint>;
  getBlockTimestamp(): Promise<bigint>;
  getTransactionCount(address: Address, blockTag: 'pending' | 'latest'): Promise<number>;
  getOpenClaimLink(routerAddress: Address, openLinkId: bigint): Promise<OpenClaimLinkRecord>;
  simulateClaimOpenLink(params: {
    routerAddress: Address;
    account: Address;
    openLinkId: bigint;
    recipient: Address;
    deadline: bigint;
    signature: Hex;
  }): Promise<{ receiptId?: bigint }>;
  estimateClaimOpenLinkGas(params: {
    routerAddress: Address;
    account: Address;
    openLinkId: bigint;
    recipient: Address;
    deadline: bigint;
    signature: Hex;
  }): Promise<bigint>;
  sendClaimOpenLinkTx(params: SubmitClaimTxParams): Promise<Hex>;
  waitForReceipt(txHash: Hex, timeoutMs: number): Promise<MinedReceiptResult>;
}

export interface RateLimitConfig {
  ipMax: number;
  ipWindowMs: number;
  linkMax: number;
  linkWindowMs: number;
  globalMax: number;
  globalWindowMs: number;
}

export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  ipMax: 5,
  ipWindowMs: 10 * 60_000,
  linkMax: 3,
  linkWindowMs: 10 * 60_000,
  globalMax: 30,
  globalWindowMs: 60_000,
};

export interface RelayHandlerDeps {
  relayerAddress: Address | null;
  routerAddress: Address;
  chainClient: RelayChainClient | null;
  now?: () => number;
  statusCacheTtlMs?: number;
  receiptTimeoutMs?: number;
  rateLimits?: Partial<RateLimitConfig>;
  explorerBaseUrl?: string;
}

export interface RelayHandlers {
  GET(request: Request): Promise<Response>;
  POST(request: Request): Promise<Response>;
}

export function parseRelayerPrivateKey(raw: string | undefined): LocalAccount | null {
  const trimmed = raw?.trim();
  if (!trimmed || !PRIVATE_KEY_RE.test(trimmed)) return null;
  const normalized = (trimmed.startsWith('0x') ? trimmed : `0x${trimmed}`) as Hex;
  // Reject all-zero key.
  if (/^0x0{64}$/.test(normalized)) return null;
  try {
    return privateKeyToAccount(normalized);
  } catch {
    return null;
  }
}

export function resolveServerRouterAddress(rawEnv: string | undefined): Address {
  const trimmed = rawEnv?.trim();
  if (trimmed && isAddress(trimmed)) {
    return getAddress(trimmed);
  }
  return DEPLOYED_POCKET_ROUTER_ADDRESS;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function normalizeHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim().toLowerCase();
  return first || null;
}

function safeHostFromUrl(urlStr: string): string | null {
  try {
    return new URL(urlStr).host.toLowerCase();
  } catch {
    return null;
  }
}

function checkSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')?.trim();
  const referer = request.headers.get('referer')?.trim();
  if (!origin && !referer) return true;

  const expectedHost =
    normalizeHost(request.headers.get('x-forwarded-host')) ??
    normalizeHost(request.headers.get('host')) ??
    safeHostFromUrl(request.url);

  if (!expectedHost) return false;

  if (origin) {
    const originHost = safeHostFromUrl(origin);
    return originHost !== null && originHost === expectedHost;
  }

  if (referer) {
    const refererHost = safeHostFromUrl(referer);
    return refererHost !== null && refererHost === expectedHost;
  }

  return true;
}

function extractClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function isJsonContentType(request: Request): boolean {
  const ct = request.headers.get('content-type');
  if (!ct) return false;
  const mediaType = ct.split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

async function readJsonBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; kind: 'too_large' | 'invalid_json' }
> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, kind: 'too_large' };
    }
  }

  let rawBytes: Uint8Array;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            return { ok: false, kind: 'too_large' };
          }
          chunks.push(value);
        }
      }
    } catch {
      return { ok: false, kind: 'invalid_json' };
    }
    rawBytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      rawBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    try {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > maxBytes) {
        return { ok: false, kind: 'too_large' };
      }
      rawBytes = new Uint8Array(buf);
    } catch {
      return { ok: false, kind: 'invalid_json' };
    }
  }

  if (rawBytes.byteLength === 0) {
    return { ok: false, kind: 'invalid_json' };
  }

  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, kind: 'invalid_json' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, kind: 'invalid_json' };
  }

  return { ok: true, data: parsed as Record<string, unknown> };
}

function parseNonNegativeBigInt(value: unknown): bigint | null {
  if (typeof value === 'string') {
    if (!DECIMAL_UINT_RE.test(value)) return null;
    try {
      return BigInt(value);
    } catch {
      return null;
    }
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) return null;
    return BigInt(value);
  }
  return null;
}

interface ValidatedClaimRequest {
  openLinkId: bigint;
  recipient: Address;
  deadline: bigint;
  signature: Hex;
}

function validateClaimBody(
  body: Record<string, unknown>,
  nowMs: number,
):
  | { ok: true; value: ValidatedClaimRequest }
  | { ok: false; status: number; code: string; error: string } {
  for (const key of Object.keys(body)) {
    if (!ALLOWED_BODY_KEYS.has(key)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_INPUT',
        error: 'Unexpected fields in claim request.',
      };
    }
  }

  if (body.chainId !== BSC_TESTNET_CHAIN_ID) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CHAIN_ID',
      error: 'Only BSC Testnet (chain 97) is supported.',
    };
  }

  const openLinkId = parseNonNegativeBigInt(body.openLinkId);
  if (openLinkId === null || openLinkId < 0n || openLinkId > UINT256_MAX) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      error: 'Invalid payment link ID.',
    };
  }

  if (typeof body.recipient !== 'string' || !isAddress(body.recipient, { strict: false })) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_RECIPIENT',
      error: 'Enter a valid receiving wallet address.',
    };
  }
  const recipient = getAddress(body.recipient);
  if (recipient === zeroAddress) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_RECIPIENT',
      error: 'Receiving address cannot be the zero address.',
    };
  }

  const deadline = parseNonNegativeBigInt(body.deadline);
  const nowSec = BigInt(Math.floor(nowMs / 1000));
  if (
    deadline === null ||
    deadline <= 0n ||
    deadline > UINT64_MAX ||
    deadline <= nowSec ||
    deadline > nowSec + MAX_DEADLINE_AHEAD_SECONDS
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DEADLINE',
      error: 'Claim approval expired or has an invalid deadline.',
    };
  }

  if (typeof body.signature !== 'string' || !SIGNATURE_HEX_RE.test(body.signature)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_SIGNATURE',
      error: 'Invalid claim signature.',
    };
  }

  return {
    ok: true,
    value: {
      openLinkId,
      recipient,
      deadline,
      signature: body.signature as Hex,
    },
  };
}

class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxKeys = 2000;

  check(key: string, max: number, windowMs: number, nowMs: number): { allowed: boolean; retryAfterSec: number } {
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key);
    const active = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (active.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, active);
    }

    if (active.length >= max) {
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, retryAfterSec };
    }

    return { allowed: true, retryAfterSec: 0 };
  }

  record(key: string, windowMs: number, nowMs: number): void {
    if (this.buckets.size >= this.maxKeys && !this.buckets.has(key)) {
      this.pruneStale(windowMs, nowMs);
    }
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key);
    const active = existing ? existing.filter((ts) => ts > cutoff) : [];
    active.push(nowMs);
    this.buckets.set(key, active);
  }

  private pruneStale(windowMs: number, nowMs: number): void {
    const cutoff = nowMs - windowMs;
    for (const [k, timestamps] of this.buckets) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.buckets.delete(k);
      } else {
        this.buckets.set(k, active);
      }
    }
  }
}

function extractRevertErrorName(err: unknown): KnownRouterError | null {
  let current: unknown = err;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
    const rec = current as Record<string, unknown>;
    const data = rec.data as Record<string, unknown> | undefined;
    const candidates = [
      typeof data?.errorName === 'string' ? data.errorName : null,
      typeof rec.errorName === 'string' ? rec.errorName : null,
      typeof rec.name === 'string' ? rec.name : null,
      typeof rec.shortMessage === 'string' ? rec.shortMessage : null,
      typeof rec.details === 'string' ? rec.details : null,
      typeof rec.message === 'string' ? rec.message : null,
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const match = KNOWN_ROUTER_ERROR_RE.exec(candidate);
      if (match) return match[1] as KnownRouterError;
    }
    current = rec.cause;
  }
  return null;
}

function isContractRevertError(err: unknown): boolean {
  if (extractRevertErrorName(err) !== null) return true;
  let current: unknown = err;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
    const rec = current as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name : '';
    if (name === 'ContractFunctionRevertedError' || name === 'ContractFunctionExecutionError') {
      return true;
    }
    const text = [rec.shortMessage, rec.details, rec.message]
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    if (/revert|execution reverted/i.test(text)) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

function isTimeoutError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
    const rec = current as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name : '';
    if (name === 'WaitForTransactionReceiptTimeoutError' || name === 'TimeoutError') {
      return true;
    }
    const msg = typeof rec.message === 'string' ? rec.message : '';
    if (/timed out|timeout/i.test(msg)) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

function mapKnownRouterError(errorName: KnownRouterError): { status: number; code: string; error: string } {
  switch (errorName) {
    case 'UnknownLink':
      return { status: 404, code: 'LINK_NOT_FOUND', error: 'This payment link could not be found.' };
    case 'LinkAlreadyClaimed':
      return { status: 409, code: 'LINK_ALREADY_CLAIMED', error: 'This payment link has already been claimed.' };
    case 'LinkAlreadyReclaimed':
      return { status: 409, code: 'LINK_RETURNED', error: 'This payment link was returned to the sender.' };
    case 'LinkExpired':
      return { status: 410, code: 'LINK_EXPIRED', error: 'This payment link has expired.' };
    case 'SignatureExpired':
      return { status: 400, code: 'CLAIM_REJECTED', error: 'Your claim approval expired. Please try again.' };
    case 'InvalidSignature':
      return { status: 400, code: 'CLAIM_REJECTED', error: 'This claim signature is not valid for this link.' };
    case 'ZeroAddress':
      return { status: 400, code: 'INVALID_RECIPIENT', error: 'Enter a valid receiving wallet address.' };
  }
}

function extractReceiptIdFromLogs(
  logs: readonly MinedReceiptLog[],
  routerAddress: Address,
): string | undefined {
  const routerLower = routerAddress.toLowerCase();
  for (const log of logs) {
    if (log.address.toLowerCase() !== routerLower) continue;
    if (log.topics.length === 0) continue;
    try {
      const decoded = decodeEventLog({
        abi: POCKET_ROUTER_ABI,
        eventName: 'OpenClaimLinkClaimed',
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === 'OpenClaimLinkClaimed' && decoded.args && 'receiptId' in decoded.args) {
        return (decoded.args.receiptId as bigint).toString();
      }
    } catch {
      // Ignore non-matching logs.
    }
  }
  return undefined;
}

export function computeGasLimit(estimatedGas: bigint): bigint | null {
  if (estimatedGas <= 0n || estimatedGas > GAS_CAP) {
    return null;
  }
  const buffered = (estimatedGas * 120n + 99n) / 100n;
  const capped = buffered > GAS_CAP ? GAS_CAP : buffered;
  return capped < estimatedGas ? estimatedGas : capped;
}

export function computeEffectiveGasPrice(networkGasPrice: bigint): bigint {
  return networkGasPrice > MIN_LIVE_FEE_WEI ? networkGasPrice : MIN_LIVE_FEE_WEI;
}

export function createRelayHandlers(deps: RelayHandlerDeps): RelayHandlers {
  const now = deps.now ?? (() => Date.now());
  const statusCacheTtlMs = deps.statusCacheTtlMs ?? DEFAULT_STATUS_CACHE_TTL_MS;
  const receiptTimeoutMs = deps.receiptTimeoutMs ?? DEFAULT_RECEIPT_TIMEOUT_MS;
  const explorerBaseUrl = (deps.explorerBaseUrl ?? BSCSCAN_TESTNET_URL).replace(/\/$/, '');
  const rateLimits: RateLimitConfig = { ...DEFAULT_RATE_LIMITS, ...deps.rateLimits };

  const ipLimiter = new SlidingWindowLimiter();
  const linkLimiter = new SlidingWindowLimiter();
  const globalLimiter = new SlidingWindowLimiter();

  let statusCache: { available: boolean; checkedAt: number } | null = null;
  const inFlightLinks = new Set<string>();
  let queueTail: Promise<void> = Promise.resolve();
  let nextTrackedNonce: number | null = null;

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(task, task);
    queueTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function GET(_request: Request): Promise<Response> {
    const base = {
      chainId: BSC_TESTNET_CHAIN_ID,
      minFeeGwei: MIN_FEE_GWEI,
      gasCap: GAS_CAP.toString(),
    };

    if (!deps.relayerAddress || !deps.chainClient) {
      return jsonResponse({ available: false, ...base }, 200);
    }

    const currentMs = now();
    if (statusCache && currentMs - statusCache.checkedAt < statusCacheTtlMs) {
      return jsonResponse(
        {
          available: statusCache.available,
          ...base,
          relayerAddress: deps.relayerAddress,
        },
        200,
      );
    }

    try {
      const [balance, networkGasPrice] = await Promise.all([
        deps.chainClient.getBalance(deps.relayerAddress),
        deps.chainClient.getGasPrice(),
      ]);
      const effectiveGasPrice = computeEffectiveGasPrice(networkGasPrice);
      const minRequiredBalance = GAS_CAP * effectiveGasPrice;
      const available = balance >= minRequiredBalance;
      statusCache = { available, checkedAt: currentMs };

      return jsonResponse(
        {
          available,
          ...base,
          relayerAddress: deps.relayerAddress,
        },
        200,
      );
    } catch {
      console.error('[claim-relay] status check failed');
      return jsonResponse(
        {
          available: false,
          ...base,
          relayerAddress: deps.relayerAddress,
        },
        200,
      );
    }
  }

  async function POST(request: Request): Promise<Response> {
    if (!deps.relayerAddress || !deps.chainClient) {
      return jsonResponse(
        {
          error: 'Free relay is not enabled on this deployment yet.',
          code: 'RELAY_DISABLED',
        },
        503,
      );
    }

    if (!checkSameOrigin(request)) {
      return jsonResponse(
        {
          error: 'Cross-origin requests are not allowed.',
          code: 'FORBIDDEN_ORIGIN',
        },
        403,
      );
    }

    if (!isJsonContentType(request)) {
      return jsonResponse(
        {
          error: 'Content-Type must be application/json.',
          code: 'INVALID_CONTENT_TYPE',
        },
        400,
      );
    }

    const parsedBody = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);
    if (!parsedBody.ok) {
      if (parsedBody.kind === 'too_large') {
        return jsonResponse(
          {
            error: 'Request payload is too large.',
            code: 'PAYLOAD_TOO_LARGE',
          },
          413,
        );
      }
      return jsonResponse(
        {
          error: 'Request body must be valid JSON.',
          code: 'INVALID_JSON',
        },
        400,
      );
    }

    const currentMs = now();
    const validation = validateClaimBody(parsedBody.data, currentMs);
    if (!validation.ok) {
      return jsonResponse(
        {
          error: validation.error,
          code: validation.code,
        },
        validation.status,
      );
    }

    const { openLinkId, recipient, deadline, signature } = validation.value;
    const clientIp = extractClientIp(request);
    const linkKey = openLinkId.toString();

    const globalCheck = globalLimiter.check('global', rateLimits.globalMax, rateLimits.globalWindowMs, currentMs);
    const ipCheck = ipLimiter.check(clientIp, rateLimits.ipMax, rateLimits.ipWindowMs, currentMs);
    const linkCheck = linkLimiter.check(linkKey, rateLimits.linkMax, rateLimits.linkWindowMs, currentMs);

    if (!globalCheck.allowed || !ipCheck.allowed || !linkCheck.allowed) {
      const retryAfterSec = Math.max(
        globalCheck.allowed ? 0 : globalCheck.retryAfterSec,
        ipCheck.allowed ? 0 : ipCheck.retryAfterSec,
        linkCheck.allowed ? 0 : linkCheck.retryAfterSec,
        1,
      );
      return jsonResponse(
        {
          error: 'Too many claim attempts. Please wait a moment and try again.',
          code: 'RATE_LIMITED',
          retryAfterSeconds: retryAfterSec,
        },
        429,
        { 'Retry-After': String(retryAfterSec) },
      );
    }

    // Count every well-formed attempt against the IP and global limits (spam protection),
    // but count a link only once its claim passes on-chain simulation, so strangers cannot
    // lock a link's free claim by sending junk signatures for its public ID.
    globalLimiter.record('global', rateLimits.globalWindowMs, currentMs);
    ipLimiter.record(clientIp, rateLimits.ipWindowMs, currentMs);

    if (inFlightLinks.has(linkKey)) {
      return jsonResponse(
        {
          error: 'This payment link is already being claimed. Please wait a moment.',
          code: 'CLAIM_IN_PROGRESS',
        },
        409,
      );
    }
    inFlightLinks.add(linkKey);
    try {
      return await processClaim({ openLinkId, recipient, deadline, signature, linkKey });
    } finally {
      inFlightLinks.delete(linkKey);
    }
  }

  async function processClaim(claim: ValidatedClaimRequest & { linkKey: string }): Promise<Response> {
    const { openLinkId, recipient, deadline, signature, linkKey } = claim;
    const currentMs = now();

    const chainClient = deps.chainClient!;
    const relayerAddress = deps.relayerAddress!;
    const routerAddress = deps.routerAddress;

    // 1. Pre-check open claim link state on-chain before spending gas.
    let linkState: OpenClaimLinkRecord;
    try {
      linkState = await chainClient.getOpenClaimLink(routerAddress, openLinkId);
    } catch (err) {
      const errName = extractRevertErrorName(err);
      if (errName) {
        const mapped = mapKnownRouterError(errName);
        return jsonResponse({ error: mapped.error, code: mapped.code }, mapped.status);
      }
      if (isContractRevertError(err)) {
        return jsonResponse(
          { error: 'This payment link could not be found.', code: 'LINK_NOT_FOUND' },
          404,
        );
      }
      console.error('[claim-relay] link lookup failed');
      return jsonResponse(
        { error: 'Could not check this payment link right now. Please try again.', code: 'NETWORK_UNAVAILABLE' },
        503,
      );
    }

    if (linkState.sender === zeroAddress) {
      return jsonResponse(
        { error: 'This payment link could not be found.', code: 'LINK_NOT_FOUND' },
        404,
      );
    }
    if (linkState.claimed) {
      return jsonResponse(
        { error: 'This payment link has already been claimed.', code: 'LINK_ALREADY_CLAIMED' },
        409,
      );
    }
    if (linkState.reclaimed) {
      return jsonResponse(
        { error: 'This payment link was returned to the sender.', code: 'LINK_RETURNED' },
        409,
      );
    }

    let chainTimestamp: bigint;
    try {
      chainTimestamp = await chainClient.getBlockTimestamp();
    } catch {
      chainTimestamp = BigInt(Math.floor(currentMs / 1000));
    }

    if (chainTimestamp > linkState.expiresAt) {
      return jsonResponse(
        { error: 'This payment link has expired.', code: 'LINK_EXPIRED' },
        410,
      );
    }

    // 2. Simulate claimOpenLink from the relayer account before spending gas.
    let simulatedReceiptId: bigint | undefined;
    try {
      const sim = await chainClient.simulateClaimOpenLink({
        routerAddress,
        account: relayerAddress,
        openLinkId,
        recipient,
        deadline,
        signature,
      });
      simulatedReceiptId = sim.receiptId;
      // Only verified claims count toward the per-link limit (see note above).
      linkLimiter.record(linkKey, rateLimits.linkWindowMs, now());
    } catch (err) {
      const errName = extractRevertErrorName(err);
      if (errName) {
        const mapped = mapKnownRouterError(errName);
        return jsonResponse({ error: mapped.error, code: mapped.code }, mapped.status);
      }
      if (isContractRevertError(err)) {
        return jsonResponse(
          { error: 'This claim could not be verified. Check the link and try again.', code: 'CLAIM_REJECTED' },
          400,
        );
      }
      console.error('[claim-relay] simulation failed');
      return jsonResponse(
        { error: 'Could not verify this claim right now. Please try again.', code: 'NETWORK_UNAVAILABLE' },
        503,
      );
    }

    // 3. Serialize fee check, balance check, gas estimate, nonce management, and broadcast.
    type SubmitOutcome =
      | { ok: true; txHash: Hex }
      | { ok: false; status: number; code: string; error: string };

    const submitOutcome: SubmitOutcome = await enqueue(async () => {
      let networkGasPrice: bigint;
      let balance: bigint;
      try {
        [networkGasPrice, balance] = await Promise.all([
          chainClient.getGasPrice(),
          chainClient.getBalance(relayerAddress),
        ]);
      } catch {
        console.error('[claim-relay] balance or gas price check failed');
        return {
          ok: false,
          status: 503,
          code: 'NETWORK_UNAVAILABLE',
          error: 'Could not reach the network right now. Please try again.',
        };
      }

      const gasPrice = computeEffectiveGasPrice(networkGasPrice);
      if (balance < GAS_CAP * gasPrice) {
        statusCache = { available: false, checkedAt: now() };
        return {
          ok: false,
          status: 503,
          code: 'RELAY_LOW_BALANCE',
          error: "Free gas isn't available right now. Claim with your wallet instead.",
        };
      }

      let estimatedGas: bigint;
      try {
        estimatedGas = await chainClient.estimateClaimOpenLinkGas({
          routerAddress,
          account: relayerAddress,
          openLinkId,
          recipient,
          deadline,
          signature,
        });
      } catch (err) {
        const errName = extractRevertErrorName(err);
        if (errName) {
          const mapped = mapKnownRouterError(errName);
          return { ok: false, ...mapped };
        }
        if (isContractRevertError(err)) {
          return {
            ok: false,
            status: 400,
            code: 'CLAIM_REJECTED',
            error: 'This claim could not be verified. Check the link and try again.',
          };
        }
        console.error('[claim-relay] gas estimation failed');
        return {
          ok: false,
          status: 503,
          code: 'NETWORK_UNAVAILABLE',
          error: 'Could not estimate network fees right now. Please try again.',
        };
      }

      const gasLimit = computeGasLimit(estimatedGas);
      if (gasLimit === null) {
        return {
          ok: false,
          status: 503,
          code: 'RELAY_GAS_CAP_EXCEEDED',
          error: "Free gas isn't available right now. Claim with your wallet instead.",
        };
      }

      let pendingNonce: number;
      try {
        pendingNonce = await chainClient.getTransactionCount(relayerAddress, 'pending');
      } catch {
        console.error('[claim-relay] nonce lookup failed');
        return {
          ok: false,
          status: 503,
          code: 'NETWORK_UNAVAILABLE',
          error: 'Could not prepare the claim transaction right now. Please try again.',
        };
      }

      const nonce =
        nextTrackedNonce !== null && nextTrackedNonce > pendingNonce
          ? nextTrackedNonce
          : pendingNonce;

      try {
        const txHash = await chainClient.sendClaimOpenLinkTx({
          routerAddress,
          openLinkId,
          recipient,
          deadline,
          signature,
          gas: gasLimit,
          gasPrice,
          nonce,
          type: 'legacy',
        });
        nextTrackedNonce = nonce + 1;
        statusCache = null;
        return { ok: true, txHash };
      } catch {
        nextTrackedNonce = null;
        console.error('[claim-relay] transaction submission failed');
        return {
          ok: false,
          status: 503,
          code: 'SUBMISSION_FAILED',
          error: 'Could not send the claim right now. Please try again or claim with your wallet.',
        };
      }
    });

    if (!submitOutcome.ok) {
      return jsonResponse(
        { error: submitOutcome.error, code: submitOutcome.code },
        submitOutcome.status,
      );
    }

    const { txHash } = submitOutcome;
    const explorerUrl = `${explorerBaseUrl}/tx/${txHash}`;

    // 4. Wait for transaction receipt with timeout.
    try {
      const receipt = await chainClient.waitForReceipt(txHash, receiptTimeoutMs);
      if (receipt.status === 'reverted') {
        return jsonResponse(
          {
            error: 'This claim could not be completed. The link may have just been claimed or expired.',
            code: 'TX_REVERTED',
            txHash,
            explorerUrl,
          },
          409,
        );
      }

      const receiptId =
        extractReceiptIdFromLogs(receipt.logs, routerAddress) ??
        simulatedReceiptId?.toString();

      return jsonResponse(
        {
          ok: true,
          txHash,
          openLinkId: openLinkId.toString(),
          recipient,
          ...(receiptId !== undefined ? { receiptId } : {}),
          explorerUrl,
          gasPaidByRelay: true,
          status: 'confirmed',
        },
        200,
      );
    } catch (err) {
      if (isTimeoutError(err)) {
        return jsonResponse(
          {
            ok: true,
            txHash,
            openLinkId: openLinkId.toString(),
            recipient,
            explorerUrl,
            gasPaidByRelay: true,
            status: 'pending',
          },
          202,
        );
      }

      console.error('[claim-relay] receipt lookup failed');
      return jsonResponse(
        {
          ok: true,
          txHash,
          openLinkId: openLinkId.toString(),
          recipient,
          explorerUrl,
          gasPaidByRelay: true,
          status: 'pending',
        },
        202,
      );
    }
  }

  return { GET, POST };
}

export function createViemRelayChainClient(
  account: LocalAccount,
  rpcUrl: string,
): RelayChainClient {
  const chain = defineChain({
    ...BSC_TESTNET_CHAIN,
    rpcUrls: { default: { http: [rpcUrl] } },
  });

  const transport = http(rpcUrl, { timeout: 15_000 });
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });

  return {
    getBalance(address) {
      return publicClient.getBalance({ address });
    },
    getGasPrice() {
      return publicClient.getGasPrice();
    },
    async getBlockTimestamp() {
      const block = await publicClient.getBlock();
      return block.timestamp;
    },
    getTransactionCount(address, blockTag) {
      return publicClient.getTransactionCount({ address, blockTag });
    },
    async getOpenClaimLink(routerAddress, openLinkId) {
      const [sender, claimSigner, expiresAt, claimed, reclaimed] =
        await publicClient.readContract({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'getOpenClaimLink',
          args: [openLinkId],
        });
      return { sender, claimSigner, expiresAt, claimed, reclaimed };
    },
    async simulateClaimOpenLink({ routerAddress, account: simAccount, openLinkId, recipient, deadline, signature }) {
      const { result } = await publicClient.simulateContract({
        address: routerAddress,
        abi: POCKET_ROUTER_ABI,
        functionName: 'claimOpenLink',
        args: [openLinkId, recipient, deadline, signature],
        account: simAccount,
      });
      return { receiptId: typeof result === 'bigint' ? result : undefined };
    },
    estimateClaimOpenLinkGas({ routerAddress, account: estAccount, openLinkId, recipient, deadline, signature }) {
      return publicClient.estimateContractGas({
        address: routerAddress,
        abi: POCKET_ROUTER_ABI,
        functionName: 'claimOpenLink',
        args: [openLinkId, recipient, deadline, signature],
        account: estAccount,
      });
    },
    sendClaimOpenLinkTx({ routerAddress, openLinkId, recipient, deadline, signature, gas, gasPrice, nonce }) {
      return walletClient.writeContract({
        account,
        chain,
        address: routerAddress,
        abi: POCKET_ROUTER_ABI,
        functionName: 'claimOpenLink',
        args: [openLinkId, recipient, deadline, signature],
        type: 'legacy',
        gas,
        gasPrice,
        nonce,
      });
    },
    async waitForReceipt(txHash, timeoutMs) {
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: timeoutMs,
      });
      return {
        status: receipt.status === 'success' ? 'success' : 'reverted',
        logs: receipt.logs.map((log) => ({
          address: log.address,
          data: log.data,
          topics: log.topics,
        })),
      };
    },
  };
}

export function createEnvRelayHandlers(): RelayHandlers {
  const account = parseRelayerPrivateKey(process.env.CLAIM_RELAYER_PRIVATE_KEY);
  const routerAddress = resolveServerRouterAddress(process.env.POCKET_ROUTER_ADDRESS);
  const rpcUrl =
    process.env.BSC_TESTNET_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_BSC_TESTNET_RPC_URL?.trim() ||
    DEFAULT_BSC_TESTNET_RPC_URL;

  const chainClient = account ? createViemRelayChainClient(account, rpcUrl) : null;

  return createRelayHandlers({
    relayerAddress: account?.address ?? null,
    routerAddress,
    chainClient,
  });
}
