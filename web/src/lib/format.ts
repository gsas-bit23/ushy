import { formatUnits, parseUnits } from 'viem';
import { USDC_DECIMALS } from './config';

export function formatUsd(amount: bigint, decimals = USDC_DECIMALS): string {
  const raw = formatUnits(amount, decimals);
  const num = Number(raw);
  if (!Number.isFinite(num)) return `$${raw}`;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function parseUsdInput(value: string): bigint | null {
  const clean = value.trim().replace(/[$,\s]/g, '');
  if (!clean || !/^\d+(\.\d{0,6})?$/.test(clean)) return null;
  try {
    const parsed = parseUnits(clean, USDC_DECIMALS);
    return parsed > 0n ? parsed : null;
  } catch {
    return null;
  }
}

export function shortAddress(addr: string, start = 6, end = 4): string {
  if (addr.length <= start + end + 2) return addr;
  return `${addr.slice(0, start)}…${addr.slice(-end)}`;
}

export function shortHandle(handle: string): string {
  if (handle.length <= 18) return handle;
  return `${handle.slice(0, 10)}…${handle.slice(-8)}`;
}

export function friendlyError(err: unknown): string {
  if (!err) return 'Something went wrong.';
  const raw = err instanceof Error ? err.message : String(err);
  if (/user rejected|user denied|rejected the request/i.test(raw)) {
    return 'Cancelled in your wallet.';
  }
  if (/NotGranted/i.test(raw)) {
    return 'Please grant one-time access to your balance handle first.';
  }
  if (/VerifierCooldown/i.test(raw)) {
    return 'You already sent a proof to this verifier within the last 24 hours.';
  }
  if (/SubjectRateLimit/i.test(raw)) {
    return 'Daily limit reached (max 3 balance proofs per 24 hours).';
  }
  if (/LinkAlreadyClaimed/i.test(raw)) {
    return 'This claim link has already been claimed.';
  }
  if (/LinkExpired/i.test(raw)) {
    return 'This claim link has expired.';
  }
  if (/InvalidSignature/i.test(raw)) {
    return 'The claim signature did not match this link.';
  }
  if (/ERC7984UnauthorizedSpender/i.test(raw)) {
    return 'Please approve Ushy to move your private balance first.';
  }
  if (/DuplicateJoiner/i.test(raw)) {
    return 'You already have an active spot in this batch.';
  }
  if (/BatchNotReady/i.test(raw)) {
    return 'This batch does not have enough participants to start yet.';
  }
  if (/BatchFull/i.test(raw)) {
    return 'This batch is full. Start it to open the next one.';
  }
  if (/NotInBatch/i.test(raw)) {
    return 'Your wallet is not in this batch.';
  }
  if (/AlreadyReclaimed/i.test(raw)) {
    return 'You already reclaimed your deposit from this batch.';
  }
  if (/DeadlineNotReached/i.test(raw)) {
    return 'Wait until the 1-hour batch window ends before cancelling.';
  }
  if (/BatchNotExecuting/i.test(raw)) {
    return 'This batch was already paid out by someone else.';
  }
  if (/BatchNotOpen/i.test(raw)) {
    return 'This batch has already moved on. Refresh to see the new open batch.';
  }
  if (/BatchCanExecute/i.test(raw)) {
    return 'This batch has enough people to start instead of cancelling.';
  }
  if (/BatchNotCancelled/i.test(raw)) {
    return 'This batch is not cancelled, so it cannot be reclaimed.';
  }
  if (raw.length > 180) {
    return `${raw.slice(0, 177)}…`;
  }
  return raw;
}
