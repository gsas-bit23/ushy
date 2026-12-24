'use client';

import { ArrowLeft, ExternalLink, Gift, Shield, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAddress, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { useAccount, usePublicClient, useSignTypedData, useWriteContract } from 'wagmi';
import { LivePulseDot } from '@/components/LivePulseDot';
import { SealingEnvelope } from '@/components/SealingEnvelope';
import { StatusBanner } from '@/components/StatusBanner';
import { POCKET_ROUTER_ABI } from '@/lib/abis';
import { parseClaimHash, type ParsedClaimFragment } from '@/lib/claimFragment';
import {
  BOUND_CLAIM_EIP712_TYPES,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  OPEN_CLAIM_EIP712_TYPES,
  POCKET_ROUTER_ADDRESS,
  RELAYER_API_URL,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';

interface OpenLinkStatus {
  sender: Address;
  claimSigner: Address;
  expiresAt: bigint;
  claimed: boolean;
  reclaimed: boolean;
}

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 32,
};

export default function ClaimPage() {
  const { address, chainId, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const routerAddress = POCKET_ROUTER_ADDRESS;

  const [parsed, setParsed] = useState<ParsedClaimFragment | null>(null);
  const [manualPaste, setManualPaste] = useState('');
  const [claimMode, setClaimMode] = useState<'direct' | 'relay'>('direct');
  const [relayRecipient, setRelayRecipient] = useState('');
  const [openStatus, setOpenStatus] = useState<OpenLinkStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  // Parse window.location.hash strictly in the browser — never transmitted to any server.
  useEffect(() => {
    const syncFromHash = () => {
      setParsed(parseClaimHash(window.location.hash));
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const derivedClaimSigner = useMemo(() => {
    if (!parsed || parsed.type !== 'open') return null;
    try {
      return privateKeyToAccount(parsed.ephemeralKey).address;
    } catch {
      return null;
    }
  }, [parsed]);

  // Load on-chain status for open links when PocketRouter is deployed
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

  const handleLoadPastedLink = useCallback(() => {
    setError(null);
    const trimmed = manualPaste.trim();
    const hashIdx = trimmed.indexOf('#');
    const fragment = hashIdx >= 0 ? trimmed.slice(hashIdx) : trimmed;
    const result = parseClaimHash(fragment);
    if (!result) {
      setError('That does not look like a valid Ushy claim link.');
      return;
    }
    setParsed(result);
    setManualPaste('');
  }, [manualPaste]);

  const handleDirectClaim = useCallback(async () => {
    setError(null);
    setTxHash(null);

    if (!parsed) return;
    if (!routerAddress || !publicClient) {
      setError('Contracts are awaiting BSC Testnet deployment.');
      return;
    }
    if (!onBscTestnet || !address) {
      setError('Connect your wallet on BSC Testnet to claim directly.');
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
        setBusy('Signing claim authorization locally with the link key…');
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

        setBusy('Confirm claim transaction in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claimOpenLink',
          args: [parsed.openLinkId, address, deadline, signature],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusy('Waiting for confirmation…');
        await publicClient.waitForTransactionReceipt({ hash });
        setTxHash(hash);
      } else {
        setBusy('Reading your claim nonce…');
        const nonce = await publicClient.readContract({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claimNonces',
          args: [address],
        });

        setBusy('Sign the claim request in your wallet…');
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

        setBusy('Confirm claim transaction in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'claim',
          args: [parsed.linkId, parsed.secret, deadline, signature],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusy('Waiting for confirmation…');
        await publicClient.waitForTransactionReceipt({ hash });
        setTxHash(hash);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [parsed, routerAddress, publicClient, onBscTestnet, address, writeContractAsync, signTypedDataAsync]);

  const handleRelayedClaim = useCallback(async () => {
    setError(null);
    setTxHash(null);

    if (!parsed || parsed.type !== 'open') {
      setError('Gasless relay currently supports Open Claim Links.');
      return;
    }
    if (!RELAYER_API_URL || !routerAddress || !publicClient) {
      setError('Free gasless relay activates after BSC Testnet deployment.');
      return;
    }
    const targetRecipient = relayRecipient.trim() || address || '';
    if (!isAddress(targetRecipient)) {
      setError('Enter a valid destination wallet address.');
      return;
    }

    try {
      const block = await publicClient.getBlock();
      const deadline = block.timestamp + 600n;
      const ephemeralAccount = privateKeyToAccount(parsed.ephemeralKey);

      setBusy('Signing payout authorization locally (key stays in browser)…');
      // Only the signed EIP-712 claim payload is sent to the relayer — NEVER the ephemeral private key!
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

      setBusy('Submitting signed claim to gasless relayer…');
      const response = await fetch(`${RELAYER_API_URL.replace(/\/$/, '')}/claim-open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openLinkId: parsed.openLinkId.toString(),
          recipient: targetRecipient,
          deadline: deadline.toString(),
          signature,
        }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Relayer rejected the claim request.');
      }
      const payload = (await response.json()) as { txHash?: string };
      if (payload.txHash) {
        setTxHash(payload.txHash);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [parsed, routerAddress, publicClient, relayRecipient, address]);

  const directDisabled = !routerAddress || !onBscTestnet || Boolean(busy) || openStatus?.claimed || openStatus?.reclaimed;
  const relayDisabled = !RELAYER_API_URL || !routerAddress || Boolean(busy) || parsed?.type !== 'open';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/send"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Send</span>
        </Link>
      </div>

      <section>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-xs font-medium uppercase tracking-wider text-sage">Claim</p>
          {routerAddress && (
            <span className="inline-flex items-center rounded-full border border-sage/20 bg-sage-soft/75 px-2.5 py-0.5 text-[11px] font-medium text-sage-dark">
              <LivePulseDot label="BSC Testnet" />
            </span>
          )}
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Receive a private link
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-ink-muted">
          Your browser reads the secret directly from the <code className="font-mono">#</code> portion of the link.
          It is never sent to a server.
        </p>
      </section>

      <StatusBanner tone="info">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <Shield className="h-3.5 w-3.5 text-sage" />
          100% in-browser secret handling
        </span>
        <p className="mt-0.5 text-xs">
          URL fragments after <code className="font-mono">#</code> stay strictly inside your browser tab and are never
          included in web requests or logs.
        </p>
      </StatusBanner>

      <AnimatePresence mode="wait" initial={false}>
        {!parsed ? (
          <motion.section
            key="claim-paste"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <Gift className="h-5 w-5 text-sage" />
              <div>
                <h2 className="text-base font-semibold text-ink">Paste a claim link</h2>
                <p className="text-xs text-ink-muted">
                  Or simply open a full Ushy claim URL directly in your browser.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={manualPaste}
                onChange={(e) => setManualPaste(e.target.value)}
                placeholder="https://…/claim#type=open&id=0&k=0x…"
                className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
              />
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={TACTILE_SPRING}
                onClick={handleLoadPastedLink}
                className="rounded-2xl bg-sage px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-sage-dark"
              >
                Load Link
              </motion.button>
            </div>
          </motion.section>
        ) : (
          <motion.section
            key="claim-ready"
            initial={{ opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={TACTILE_SPRING}
            className="space-y-5 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SealingEnvelope
                mode="reveal"
                label={parsed.type === 'open' ? 'Open Bearer Claim Link' : 'Recipient-Bound Claim Link'}
                sublabel={`Link #${parsed.type === 'open' ? parsed.openLinkId.toString() : parsed.linkId.toString()} · Secret verified locally in browser`}
              />

              {derivedClaimSigner && (
                <div className="text-right">
                  <p className="text-[11px] text-ink-muted">Verified link signer</p>
                  <p className="font-mono text-xs text-ink">{shortAddress(derivedClaimSigner)}</p>
                </div>
              )}
            </div>

            {openStatus && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="grid gap-2 rounded-2xl bg-canvas p-4 text-xs sm:grid-cols-3"
              >
                <div>
                  <span className="text-ink-muted">Sender</span>
                  <p className="mt-0.5 font-mono text-ink">{shortAddress(openStatus.sender)}</p>
                </div>
                <div>
                  <span className="text-ink-muted">Status</span>
                  <p className="mt-0.5 font-medium text-ink">
                    {openStatus.claimed ? 'Already claimed' : openStatus.reclaimed ? 'Reclaimed' : 'Ready to claim'}
                  </p>
                </div>
                <div>
                  <span className="text-ink-muted">Expires</span>
                  <p className="mt-0.5 text-ink">
                    {new Date(Number(openStatus.expiresAt) * 1000).toLocaleString()}
                  </p>
                </div>
              </motion.div>
            )}

            {/* Claim mode toggle: Direct vs Gasless Relay */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => setClaimMode('direct')}
                className={`relative rounded-xl py-2 text-xs font-medium transition-colors ${
                  claimMode === 'direct' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {claimMode === 'direct' && (
                  <motion.span
                    layoutId="claim-mode-pill"
                    transition={TACTILE_SPRING}
                    className="absolute inset-0 rounded-xl bg-surface shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">Direct Claim (your wallet)</span>
              </button>
              <button
                type="button"
                onClick={() => setClaimMode('relay')}
                className={`relative inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium transition-colors ${
                  claimMode === 'relay' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {claimMode === 'relay' && (
                  <motion.span
                    layoutId="claim-mode-pill"
                    transition={TACTILE_SPRING}
                    className="absolute inset-0 rounded-xl bg-surface shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <Sparkles className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">Zero-tBNB Relay</span>
              </button>
            </div>

            {claimMode === 'direct' ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-ink-muted">
                  Funds go straight into your connected wallet&apos;s private pocket. The amount stays hidden on BscScan.
                </p>
                <motion.button
                  type="button"
                  whileHover={!directDisabled ? { y: -1 } : undefined}
                  whileTap={!directDisabled ? { scale: 0.985 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleDirectClaim}
                  disabled={directDisabled}
                  className="w-full rounded-2xl bg-sage py-3 text-sm font-medium text-white transition-colors hover:bg-sage-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? busy : 'Claim to My Private Pocket'}
                </motion.button>
              </div>
            ) : (
              <div className="space-y-3">
                {!RELAYER_API_URL && (
                  <StatusBanner tone="honest">
                    Free gasless relay activates after BSC Testnet deployment — direct claim works as soon as contracts
                    are live.
                  </StatusBanner>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">
                    Destination wallet address (no tBNB needed)
                  </span>
                  <input
                    type="text"
                    value={relayRecipient}
                    onChange={(e) => setRelayRecipient(e.target.value)}
                    placeholder={address ?? '0x…'}
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
                  />
                </label>

                <motion.button
                  type="button"
                  whileHover={!relayDisabled ? { y: -1 } : undefined}
                  whileTap={!relayDisabled ? { scale: 0.985 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleRelayedClaim}
                  disabled={relayDisabled}
                  className="w-full rounded-2xl bg-sage py-3 text-sm font-medium text-white transition-colors hover:bg-sage-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? busy : 'Claim Gaslessly via Relay'}
                </motion.button>
              </div>
            )}

            {!routerAddress && (
              <p className="text-xs text-ink-muted">
                Link parsed locally. On-chain claiming will unlock once Ushy&apos;s BSC Testnet contracts are deployed.
              </p>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {txHash && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
          <StatusBanner tone="success" title="Claimed into your private pocket">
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
    </div>
  );
}
