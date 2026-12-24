'use client';

import { ArrowLeft, ExternalLink, Gift } from 'lucide-react';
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
      setError('That does not look like a valid claim link.');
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
        setTxHash(hash);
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
      setError('No-gas claiming is available for open claim links.');
      return;
    }
    if (!RELAYER_API_URL || !routerAddress || !publicClient) {
      setError('No-gas claiming is not enabled yet.');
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

      setBusy('Signing claim…');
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

      setBusy('Claiming…');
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

  const directDisabled =
    !routerAddress || !onBscTestnet || Boolean(busy) || openStatus?.claimed || openStatus?.reclaimed;
  const relayDisabled = !RELAYER_API_URL || !routerAddress || Boolean(busy) || parsed?.type !== 'open';

  const statusText = openStatus
    ? openStatus.claimed
      ? 'Already claimed'
      : openStatus.reclaimed
        ? 'Returned to sender'
        : 'Ready to claim'
    : 'Ready to claim';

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
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                <Gift className="h-5 w-5" />
              </div>
              <div>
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
                className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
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
            className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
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

            {/* Claim mode toggle */}
            <div className="grid grid-cols-2 rounded-full bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => setClaimMode('direct')}
                className={`relative rounded-full py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  claimMode === 'direct' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {claimMode === 'direct' && (
                  <motion.span
                    layoutId="claim-mode-pill"
                    transition={TACTILE_SPRING}
                    className="absolute inset-0 rounded-full bg-surface shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">To my wallet</span>
              </button>
              <button
                type="button"
                onClick={() => setClaimMode('relay')}
                className={`relative rounded-full py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  claimMode === 'relay' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {claimMode === 'relay' && (
                  <motion.span
                    layoutId="claim-mode-pill"
                    transition={TACTILE_SPRING}
                    className="absolute inset-0 rounded-full bg-surface shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">No-gas claim</span>
              </button>
            </div>

            {claimMode === 'direct' ? (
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
                  className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? busy : 'Claim money'}
                </motion.button>
              </div>
            ) : (
              <div className="space-y-4">
                {!RELAYER_API_URL && (
                  <p className="text-xs leading-relaxed text-ink-muted">
                    No-gas claiming is not enabled yet. Use <strong>To my wallet</strong> instead.
                  </p>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Destination address</span>
                  <input
                    type="text"
                    value={relayRecipient}
                    onChange={(e) => setRelayRecipient(e.target.value)}
                    placeholder={address ?? '0x…'}
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </label>

                <motion.button
                  type="button"
                  whileHover={!relayDisabled ? { y: -1 } : undefined}
                  whileTap={!relayDisabled ? { scale: 0.985 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleRelayedClaim}
                  disabled={relayDisabled}
                  className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? busy : 'Claim without gas'}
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
          <StatusBanner tone="success" title="Money claimed">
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
  );
}
