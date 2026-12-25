'use client';

import { ArrowLeft, ExternalLink, Gift, Loader2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAddress, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { useAccount, usePublicClient, useSignTypedData, useWriteContract } from 'wagmi';
import { SealingEnvelope } from '@/components/SealingEnvelope';
import { StatusBanner } from '@/components/StatusBanner';
import { TechnicalDetails } from '@/components/TechnicalDetails';
import { POCKET_ROUTER_ABI } from '@/lib/abis';
import { parseClaimHash, type ParsedClaimFragment } from '@/lib/claimFragment';
import {
  BOUND_CLAIM_EIP712_TYPES,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  OPEN_CLAIM_EIP712_TYPES,
  POCKET_ROUTER_ADDRESS,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';

interface OpenLinkStatus {
  sender: Address;
  claimSigner: Address;
  expiresAt: bigint;
  claimed: boolean;
  reclaimed: boolean;
}

interface FreeClaimResponse {
  ok?: boolean;
  txHash?: string;
  explorerUrl?: string;
  status?: 'confirmed' | 'pending';
  error?: string;
  code?: string;
}

type FreeGasAvailability = 'loading' | 'available' | 'unavailable';

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 32,
};

function friendlyFreeClaimError(code?: string): string {
  switch (code) {
    case 'LINK_ALREADY_CLAIMED':
      return 'This payment link has already been claimed.';
    case 'CLAIM_IN_PROGRESS':
      return 'This payment link is already being claimed. Wait a moment and refresh.';
    case 'LINK_RETURNED':
      return 'This payment link was returned to the sender.';
    case 'LINK_EXPIRED':
      return 'This payment link has expired.';
    case 'LINK_NOT_FOUND':
      return 'This payment link could not be found.';
    case 'RATE_LIMITED':
      return 'Too many tries right now. Wait a moment and try again, or claim with your wallet.';
    case 'RELAY_DISABLED':
    case 'RELAY_LOW_BALANCE':
    case 'RELAY_GAS_CAP_EXCEEDED':
      return "Free gas isn't available right now. Claim with your wallet instead.";
    case 'INVALID_RECIPIENT':
      return 'Enter a valid receiving wallet address.';
    case 'CLAIM_REJECTED':
    case 'INVALID_SIGNATURE':
    case 'INVALID_DEADLINE':
      return 'This claim could not be verified. Check the link and try again.';
    case 'TX_REVERTED':
      return 'This claim could not be completed. The link may have already been claimed or expired.';
    case 'NETWORK_UNAVAILABLE':
    case 'SUBMISSION_FAILED':
      return 'Network is busy right now. Please try again or claim with your wallet.';
    default:
      return 'Free claim could not be completed. Try again or claim with your wallet.';
  }
}

export default function ClaimPage() {
  const { address, chainId, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const routerAddress = POCKET_ROUTER_ADDRESS;

  const [parsed, setParsed] = useState<ParsedClaimFragment | null>(null);
  const [manualPaste, setManualPaste] = useState('');
  const [freeGasState, setFreeGasState] = useState<FreeGasAvailability>('loading');
  const [claimMode, setClaimMode] = useState<'free' | 'wallet'>('wallet');
  const [userPickedMode, setUserPickedMode] = useState(false);
  const [freeRecipient, setFreeRecipient] = useState('');
  const [openStatus, setOpenStatus] = useState<OpenLinkStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [txStatus, setTxStatus] = useState<'confirmed' | 'pending'>('confirmed');
  const [txExplorerUrl, setTxExplorerUrl] = useState<string | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      setParsed(parseClaimHash(window.location.hash));
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function checkFreeGas() {
      try {
        const res = await fetch('/api/claim-relay', { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) setFreeGasState('unavailable');
          return;
        }
        const data = (await res.json()) as { available?: boolean };
        if (!cancelled) {
          setFreeGasState(data.available === true ? 'available' : 'unavailable');
        }
      } catch {
        if (!cancelled) setFreeGasState('unavailable');
      }
    }
    void checkFreeGas();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (userPickedMode) return;
    if (parsed?.type === 'open' && freeGasState === 'available') {
      setClaimMode('free');
    } else if (parsed?.type === 'bound' || freeGasState === 'unavailable') {
      setClaimMode('wallet');
    }
  }, [parsed, freeGasState, userPickedMode]);

  const derivedClaimSigner = useMemo(() => {
    if (!parsed || parsed.type !== 'open') return null;
    try {
      return privateKeyToAccount(parsed.ephemeralKey).address;
    } catch {
      return null;
    }
  }, [parsed]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!routerAddress || !publicClient || !parsed || parsed.type !== 'open') {
        setOpenStatus(null);
        return;
      }
      try {
        const [sender, claimSigner, expiresAt, claimed, reclaimed] = await publicClient.readContract({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'getOpenClaimLink',
          args: [parsed.openLinkId],
        });
        if (!cancelled) {
          setOpenStatus({ sender, claimSigner, expiresAt, claimed, reclaimed });
        }
      } catch {
        if (!cancelled) setOpenStatus(null);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [routerAddress, publicClient, parsed]);

  const isOpenExpired = useMemo(() => {
    if (!openStatus) return false;
    return BigInt(Math.floor(Date.now() / 1000)) > openStatus.expiresAt;
  }, [openStatus]);

  const handleLoadPastedLink = useCallback(() => {
    setError(null);
    const trimmed = manualPaste.trim();
    const hashIdx = trimmed.indexOf('#');
    const fragment = hashIdx >= 0 ? trimmed.slice(hashIdx) : trimmed;
    const result = parseClaimHash(fragment);
    if (!result) {
      setError('That does not look like a valid claim link.');
      return;
    }
    setUserPickedMode(false);
    setTxHash(null);
    setTxExplorerUrl(null);
    setParsed(result);
    setManualPaste('');
  }, [manualPaste]);

  const handleSelectMode = useCallback((mode: 'free' | 'wallet') => {
    setUserPickedMode(true);
    setClaimMode(mode);
    setError(null);
  }, []);

  const handleDirectClaim = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setTxExplorerUrl(null);

    if (!parsed) return;
    if (!routerAddress || !publicClient) {
      setError('Contracts are awaiting BSC Testnet deployment.');
      return;
    }
    if (!onBscTestnet || !address) {
      setError('Connect your wallet on BSC Testnet to claim.');
      return;
    }

    try {
      const block = await publicClient.getBlock();
      const deadline = block.timestamp + 600n;
      const domain = {
        name: 'PocketRouter',
        version: '1',
        chainId: BSC_TESTNET_CHAIN_ID,
        verifyingContract: routerAddress,
      } as const;

      if (parsed.type === 'open') {
        setBusy('Signing claim…');
        const ephemeralAccount = privateKeyToAccount(parsed.ephemeralKey);
        const signature = await ephemeralAccount.signTypedData({
          domain,
          types: OPEN_CLAIM_EIP712_TYPES,
          primaryType: 'OpenClaimLink',
          message: {
            openLinkId: parsed.openLinkId,
            recipient: address,
            deadline,
          },
        });

        setBusy('Confirm in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claimOpenLink',
          args: [parsed.openLinkId, address, deadline, signature],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusy('Depositing…');
        await publicClient.waitForTransactionReceipt({ hash });
        setTxStatus('confirmed');
        setTxHash(hash);
        setTxExplorerUrl(`${BSCSCAN_TESTNET_URL}/tx/${hash}`);
        setOpenStatus((prev) => (prev ? { ...prev, claimed: true } : prev));
      } else {
        setBusy('Preparing claim…');
        const nonce = await publicClient.readContract({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claimNonces',
          args: [address],
        });

        setBusy('Sign in your wallet…');
        const signature = await signTypedDataAsync({
          domain,
          types: BOUND_CLAIM_EIP712_TYPES,
          primaryType: 'ClaimLink',
          message: {
            linkId: parsed.linkId,
            recipient: address,
            secret: parsed.secret,
            nonce,
            deadline,
          },
        });

        setBusy('Confirm in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claim',
          args: [parsed.linkId, parsed.secret, deadline, signature],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusy('Depositing…');
        await publicClient.waitForTransactionReceipt({ hash });
        setTxStatus('confirmed');
        setTxHash(hash);
        setTxExplorerUrl(`${BSCSCAN_TESTNET_URL}/tx/${hash}`);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [parsed, routerAddress, publicClient, onBscTestnet, address, writeContractAsync, signTypedDataAsync]);

  const handleFreeGasClaim = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setTxExplorerUrl(null);

    if (!parsed || parsed.type !== 'open') {
      setError('Free gas claiming is available for open payment links.');
      return;
    }
    if (!routerAddress) {
      setError('Contracts are awaiting BSC Testnet deployment.');
      return;
    }
    if (freeGasState !== 'available') {
      setError("Free gas isn't available right now. Claim with your wallet instead.");
      return;
    }

    const targetRecipient = freeRecipient.trim();
    if (!isAddress(targetRecipient, { strict: false })) {
      setError('Enter a valid receiving wallet address.');
      return;
    }

    try {
      setBusy('Signing claim…');
      let nowTs = BigInt(Math.floor(Date.now() / 1000));
      if (publicClient) {
        try {
          const block = await publicClient.getBlock();
          if (block.timestamp > nowTs) {
            nowTs = block.timestamp;
          }
        } catch {
          // Fall back to local clock if RPC block lookup fails.
        }
      }
      const deadline = nowTs + 600n;
      const ephemeralAccount = privateKeyToAccount(parsed.ephemeralKey);

      const signature = await ephemeralAccount.signTypedData({
        domain: {
          name: 'PocketRouter',
          version: '1',
          chainId: BSC_TESTNET_CHAIN_ID,
          verifyingContract: routerAddress,
        },
        types: OPEN_CLAIM_EIP712_TYPES,
        primaryType: 'OpenClaimLink',
        message: {
          openLinkId: parsed.openLinkId,
          recipient: targetRecipient as Address,
          deadline,
        },
      });

      setBusy('Claiming with free gas…');
      const response = await fetch('/api/claim-relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openLinkId: parsed.openLinkId.toString(),
          recipient: targetRecipient,
          deadline: deadline.toString(),
          signature,
          chainId: BSC_TESTNET_CHAIN_ID,
        }),
      });

      let payload: FreeClaimResponse = {};
      try {
        payload = (await response.json()) as FreeClaimResponse;
      } catch {
        payload = {};
      }

      if (!response.ok) {
        if (
          payload.code === 'RELAY_DISABLED' ||
          payload.code === 'RELAY_LOW_BALANCE' ||
          payload.code === 'RELAY_GAS_CAP_EXCEEDED'
        ) {
          setFreeGasState('unavailable');
        }
        setError(friendlyFreeClaimError(payload.code));
        return;
      }

      if (payload.txHash) {
        const status = response.status === 202 || payload.status === 'pending' ? 'pending' : 'confirmed';
        setTxStatus(status);
        setTxHash(payload.txHash);
        setTxExplorerUrl(payload.explorerUrl ?? `${BSCSCAN_TESTNET_URL}/tx/${payload.txHash}`);
        if (status === 'confirmed') {
          setOpenStatus((prev) => (prev ? { ...prev, claimed: true } : prev));
        }
      }
    } catch {
      setError('Free claim could not be completed. Try again or claim with your wallet.');
    } finally {
      setBusy(null);
    }
  }, [parsed, routerAddress, freeGasState, freeRecipient, publicClient]);

  const linkClosed = Boolean(openStatus?.claimed || openStatus?.reclaimed || isOpenExpired);
  const directDisabled = !routerAddress || !onBscTestnet || Boolean(busy) || linkClosed;
  const freeDisabled =
    freeGasState !== 'available' || !routerAddress || Boolean(busy) || parsed?.type !== 'open' || linkClosed;

  const statusText = openStatus
    ? openStatus.claimed
      ? 'Already claimed'
      : openStatus.reclaimed
        ? 'Returned to sender'
        : isOpenExpired
          ? 'Expired'
          : 'Ready to claim'
    : 'Ready to claim';

  const activeMode: 'free' | 'wallet' = parsed?.type === 'open' ? claimMode : 'wallet';

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <Link
          href="/send"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Send</span>
        </Link>
      </div>

      <section>
        <h1 className="text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          Claim money
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Deposit a private payment link into your account.
        </p>
      </section>

      <AnimatePresence mode="wait" initial={false}>
        {!parsed ? (
          <motion.section
            key="claim-paste"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-8"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                <Gift className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink">Paste a claim link</h2>
                <p className="text-xs text-ink-muted">Or open a claim URL directly in your browser.</p>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={manualPaste}
                onChange={(e) => setManualPaste(e.target.value)}
                placeholder="Paste claim link"
                aria-label="Claim link"
                className="min-w-0 flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
              />
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={TACTILE_SPRING}
                onClick={handleLoadPastedLink}
                className="rounded-full bg-obsidian px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85"
              >
                Open link
              </motion.button>
            </div>

            <TechnicalDetails>
              <p>
                Claim secrets stay in the URL # fragment inside your browser tab and are never sent to a server or
                logged.
              </p>
            </TechnicalDetails>
          </motion.section>
        ) : (
          <motion.section
            key="claim-ready"
            initial={{ opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={TACTILE_SPRING}
            className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-5 shadow-2xs sm:p-8"
          >
            <SealingEnvelope
              mode="reveal"
              label={parsed.type === 'open' ? 'Private payment link' : 'Personal payment link'}
              sublabel={statusText}
            />

            {openStatus && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 text-xs"
              >
                <div>
                  <span className="text-ink-muted">Status</span>
                  <p className="mt-0.5 font-semibold text-ink">{statusText}</p>
                </div>
                <div className="sm:text-right">
                  <span className="text-ink-muted">Expires</span>
                  <p className="mt-0.5 font-medium text-ink">
                    {new Date(Number(openStatus.expiresAt) * 1000).toLocaleString()}
                  </p>
                </div>
              </motion.div>
            )}

            {/* Open links support free gas or direct wallet claim; bound links use direct wallet claim only */}
            {parsed.type === 'open' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 rounded-full bg-surface-muted p-1">
                  <button
                    type="button"
                    onClick={() => handleSelectMode('free')}
                    className={`relative rounded-full px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                      activeMode === 'free' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {activeMode === 'free' && (
                      <motion.span
                        layoutId="claim-mode-pill"
                        transition={TACTILE_SPRING}
                        className="absolute inset-0 rounded-full bg-surface shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                      <span>Free gas</span>
                      {freeGasState === 'available' && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-emerald-accent"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectMode('wallet')}
                    className={`relative rounded-full px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                      activeMode === 'wallet' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {activeMode === 'wallet' && (
                      <motion.span
                        layoutId="claim-mode-pill"
                        transition={TACTILE_SPRING}
                        className="absolute inset-0 rounded-full bg-surface shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">Your wallet</span>
                  </button>
                </div>

                {freeGasState === 'unavailable' && (
                  <p className="px-1 text-xs leading-relaxed text-ink-muted">
                    Free gas isn&apos;t available right now. Claim with your wallet instead.
                  </p>
                )}
              </div>
            )}

            {activeMode === 'free' && parsed.type === 'open' ? (
              <div className="space-y-4">
                {freeGasState === 'available' && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-sage/20 bg-sage-soft/75 px-4 py-3 text-xs leading-relaxed text-sage-dark">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>We pay the network fee. No tBNB needed.</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="free-claim-recipient" className="text-xs font-medium text-ink-muted">
                      Receiving address
                    </label>
                    {isConnected && address && (
                      <button
                        type="button"
                        onClick={() => {
                          setFreeRecipient(address);
                          setError(null);
                        }}
                        className="rounded-full border border-sage/30 bg-sage-soft px-3 py-1 text-[11px] font-semibold text-sage-dark transition-colors hover:bg-sage/20"
                      >
                        Use connected wallet
                      </button>
                    )}
                  </div>
                  <input
                    id="free-claim-recipient"
                    type="text"
                    value={freeRecipient}
                    onChange={(e) => setFreeRecipient(e.target.value)}
                    placeholder="Paste any 0x wallet address"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none sm:text-sm"
                  />
                  <p className="text-[11px] text-ink-muted">
                    No wallet connection needed. Funds go straight to this address&apos;s private Pocket.
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileHover={!freeDisabled ? { y: -1 } : undefined}
                  whileTap={!freeDisabled ? { scale: 0.985 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleFreeGasClaim}
                  disabled={freeDisabled}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-obsidian px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                  <span>{busy ? busy : 'Claim with free gas (0 tBNB needed)'}</span>
                </motion.button>
              </div>
            ) : (
              <div className="space-y-4">
                {!isConnected && (
                  <StatusBanner tone="info" title="Sign in to claim">
                    Select <strong>Connect Wallet</strong> in the top right to deposit into your private balance.
                  </StatusBanner>
                )}

                {isConnected && !onBscTestnet && (
                  <StatusBanner tone="honest" title="Switch to BSC Testnet">
                    Tap <strong>Switch to BSC Testnet</strong> in the header to claim.
                  </StatusBanner>
                )}

                <p className="text-xs leading-relaxed text-ink-muted">
                  Deposits directly into your private balance. The amount stays hidden.
                </p>

                <motion.button
                  type="button"
                  whileHover={!directDisabled ? { y: -1 } : undefined}
                  whileTap={!directDisabled ? { scale: 0.985 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleDirectClaim}
                  disabled={directDisabled}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-obsidian px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                  <span>{busy ? busy : 'Claim with your wallet'}</span>
                </motion.button>
              </div>
            )}

            {!routerAddress && (
              <p className="text-xs text-ink-muted">
                Link loaded. Claiming activates once BSC Testnet contracts are live.
              </p>
            )}

            <TechnicalDetails
              rows={[
                {
                  label: 'Link type',
                  value: parsed.type === 'open' ? 'Open bearer link' : 'Recipient-bound link',
                },
                {
                  label: 'Link ID',
                  value: `#${parsed.type === 'open' ? parsed.openLinkId.toString() : parsed.linkId.toString()}`,
                  mono: true,
                },
                ...(derivedClaimSigner
                  ? [{ label: 'Link signer', value: shortAddress(derivedClaimSigner), mono: true }]
                  : []),
                ...(openStatus
                  ? [{ label: 'Sender', value: shortAddress(openStatus.sender), mono: true }]
                  : []),
                { label: 'Network', value: 'BSC Testnet (Chain 97)' },
              ]}
            >
              <p>
                The claiming secret is read strictly from the URL # fragment inside your browser and is never sent to
                a server.
              </p>
            </TechnicalDetails>
          </motion.section>
        )}
      </AnimatePresence>

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {txHash && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
          {txStatus === 'pending' ? (
            <StatusBanner tone="info" title="Claim submitted">
              <div className="space-y-1.5">
                <p>
                  Still confirming on the network.{' '}
                  <Link href="/pocket" className="font-semibold underline">
                    Open your Pocket
                  </Link>{' '}
                  shortly to see the private amount.
                </p>
                <a
                  href={txExplorerUrl ?? `${BSCSCAN_TESTNET_URL}/tx/${txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium underline"
                >
                  <span>View on BscScan</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </StatusBanner>
          ) : (
            <StatusBanner tone="success" title="Money claimed">
              <div className="space-y-1.5">
                <p>
                  Done.{' '}
                  <Link href="/pocket" className="font-semibold underline">
                    Open your Pocket
                  </Link>{' '}
                  to see the private amount.
                </p>
                <a
                  href={txExplorerUrl ?? `${BSCSCAN_TESTNET_URL}/tx/${txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium underline"
                >
                  <span>View on BscScan</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </StatusBanner>
          )}
        </motion.div>
      )}
    </div>
  );
}
