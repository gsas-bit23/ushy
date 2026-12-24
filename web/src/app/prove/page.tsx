'use client';

import {
  CheckCircle2,
  ExternalLink,
  Lock,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { decodeEventLog, isAddress, type Address, type Hex } from 'viem';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { TechnicalDetails } from '@/components/TechnicalDetails';
import { BALANCE_PROOF_DESK_ABI, ZAMA_ACL_ABI } from '@/lib/abis';
import {
  BALANCE_PROOF_DESK_ADDRESS,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  POCKET_ROUTER_ADDRESS,
  PROOF_RUNGS,
  ZAMA_ACL_ADDRESS,
} from '@/lib/config';
import { friendlyError, shortAddress, shortHandle } from '@/lib/format';
import { decryptHandle, isEncryptedValueZero } from '@/lib/zama';

type ProveTab = 'create' | 'verify' | 'accountant';

const PROVE_TABS = [
  { id: 'create' as const, label: 'Prove balance' },
  { id: 'verify' as const, label: 'Check proof' },
  { id: 'accountant' as const, label: 'Share receipts' },
] as const;

const ACCOUNTANT_DURATIONS = [
  { label: '1 hour', seconds: 3_600 },
  { label: '24 hours', seconds: 86_400 },
  { label: '7 days', seconds: 7 * 86_400 },
  { label: '30 days', seconds: 30 * 86_400 },
] as const;

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 32,
};

interface LoadedProof {
  proofId: bigint;
  subject: Address;
  verifier: Address;
  rung: number;
  provenAt: bigint;
  answerHandle: Hex;
}

export default function ProvePage() {
  const { address, chainId, isConnected } = useAccount();
  const { sdk } = useUshySdk();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const deskAddress = BALANCE_PROOF_DESK_ADDRESS;
  const routerAddress = POCKET_ROUTER_ADDRESS;

  const [tab, setTab] = useState<ProveTab>('create');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  // Create balance proof state
  const [selectedRung, setSelectedRung] = useState<number>(3); // $1,000 default
  const [verifierAddr, setVerifierAddr] = useState('');
  const [createdProofId, setCreatedProofId] = useState<string | null>(null);

  // Verify proof state
  const [lookupProofId, setLookupProofId] = useState('');
  const [loadedProof, setLoadedProof] = useState<LoadedProof | null>(null);
  const [decryptedAnswer, setDecryptedAnswer] = useState<boolean | null>(null);

  // Accountant delegation state
  const [accountantAddr, setAccountantAddr] = useState('');
  const [durationSec, setDurationSec] = useState<number>(86_400);
  const [delegationStatusText, setDelegationStatusText] = useState<string | null>(null);

  const handleCreateProof = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setCreatedProofId(null);

    if (!deskAddress || !publicClient || !address || !onBscTestnet) {
      setError('Connect on BSC Testnet once BalanceProofDesk is live.');
      return;
    }
    if (!isAddress(verifierAddr)) {
      setError('Enter a valid verifier wallet address.');
      return;
    }

    try {
      setBusy('Checking your balance…');
      const [balHandle, isGranted] = await Promise.all([
        publicClient.readContract({
          address: deskAddress,
          abi: BALANCE_PROOF_DESK_ABI,
          functionName: 'currentBalanceHandle',
          args: [address],
        }),
        publicClient.readContract({
          address: deskAddress,
          abi: BALANCE_PROOF_DESK_ABI,
          functionName: 'isBalanceGranted',
          args: [address],
        }),
      ]);

      if (isEncryptedValueZero(balHandle)) {
        throw new Error('Add money to your private balance first before creating a proof.');
      }

      if (!isGranted) {
        setBusy('Step 1 of 2: Confirm access in your wallet…');
        const allowHash = await writeContractAsync({
          address: ZAMA_ACL_ADDRESS,
          abi: ZAMA_ACL_ABI,
          functionName: 'allow',
          args: [balHandle, deskAddress],
          chainId: BSC_TESTNET_CHAIN_ID,
        });
        await publicClient.waitForTransactionReceipt({ hash: allowHash });
      }

      setBusy('Step 2 of 2: Confirm proof in your wallet…');
      const proveHash = await writeContractAsync({
        address: deskAddress,
        abi: BALANCE_PROOF_DESK_ABI,
        functionName: 'proveBalance',
        args: [verifierAddr as Address, selectedRung],
        chainId: BSC_TESTNET_CHAIN_ID,
      });

      const receipt = await publicClient.waitForTransactionReceipt({ hash: proveHash });
      let proofIdFound: string | null = null;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== deskAddress.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({
            abi: BALANCE_PROOF_DESK_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === 'BalanceProven') {
            proofIdFound = decoded.args.proofId.toString();
            break;
          }
        } catch {
          // ignore
        }
      }

      setCreatedProofId(proofIdFound);
      setTxHash(proveHash);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [deskAddress, publicClient, address, onBscTestnet, verifierAddr, selectedRung, writeContractAsync]);

  const handleLoadProof = useCallback(async () => {
    setError(null);
    setLoadedProof(null);
    setDecryptedAnswer(null);

    if (!deskAddress || !publicClient) {
      setError('Waiting for BSC Testnet deployment.');
      return;
    }
    if (!/^\d+$/.test(lookupProofId.trim())) {
      setError('Enter a numeric proof ID (e.g. 1).');
      return;
    }

    try {
      setBusy('Looking up proof…');
      const pid = BigInt(lookupProofId.trim());
      const proof = await publicClient.readContract({
        address: deskAddress,
        abi: BALANCE_PROOF_DESK_ABI,
        functionName: 'proofOf',
        args: [pid],
      });
      setLoadedProof({
        proofId: pid,
        subject: proof.subject,
        verifier: proof.verifier,
        rung: Number(proof.rung),
        provenAt: proof.provenAt,
        answerHandle: proof.answer,
      });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [deskAddress, publicClient, lookupProofId]);

  const handleDecryptProof = useCallback(async () => {
    if (!loadedProof || !deskAddress || !sdk) return;
    setError(null);
    setBusy('Checking result…');
    try {
      const clear = await decryptHandle(sdk, {
        handle: loadedProof.answerHandle,
        contractAddress: deskAddress,
      });
      setDecryptedAnswer(Boolean(clear));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [loadedProof, deskAddress, sdk]);

  const handleGrantAccountant = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setDelegationStatusText(null);

    if (!routerAddress || !sdk || !onBscTestnet) {
      setError('Connect on BSC Testnet once PocketRouter is live.');
      return;
    }
    if (!isAddress(accountantAddr)) {
      setError('Enter a valid accountant wallet address.');
      return;
    }

    try {
      const expirationDate = new Date(Date.now() + (durationSec + 60) * 1000);
      setBusy('Confirm in your wallet…');
      const res = await sdk.delegations.delegateDecryption({
        contractAddress: routerAddress,
        delegateAddress: accountantAddr as Address,
        expirationDate,
      });
      setTxHash(res.txHash);
      setDelegationStatusText(`Receipt access active until ${expirationDate.toLocaleString()}.`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [routerAddress, sdk, onBscTestnet, accountantAddr, durationSec]);

  const handleRevokeAccountant = useCallback(async () => {
    setError(null);
    setTxHash(null);

    if (!routerAddress || !sdk || !onBscTestnet) {
      setError('Connect on BSC Testnet once PocketRouter is live.');
      return;
    }
    if (!isAddress(accountantAddr)) {
      setError('Enter the accountant wallet address to revoke.');
      return;
    }

    try {
      setBusy('Confirm in your wallet…');
      const res = await sdk.delegations.revokeDelegation({
        contractAddress: routerAddress,
        delegateAddress: accountantAddr as Address,
      });
      setTxHash(res.txHash);
      setDelegationStatusText('Access revoked.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [routerAddress, sdk, onBscTestnet, accountantAddr]);

  const handleCheckDelegation = useCallback(async () => {
    setError(null);
    setDelegationStatusText(null);
    if (!routerAddress || !sdk || !address || !isAddress(accountantAddr)) return;

    try {
      setBusy('Checking status…');
      const status = await sdk.delegations.getStatus({
        contractAddress: routerAddress,
        delegatorAddress: address,
        delegateAddress: accountantAddr as Address,
      });
      if (!status.isActive) {
        setDelegationStatusText('No active receipt access for this address.');
      } else {
        setDelegationStatusText(
          `Active until ${new Date(Number(status.expiryTimestamp) * 1000).toLocaleString()}.`,
        );
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }, [routerAddress, sdk, address, accountantAddr]);

  const activeRung = PROOF_RUNGS[selectedRung];
  const rungProgress = (selectedRung + 1) / PROOF_RUNGS.length;
  const createDisabled = !deskAddress || !onBscTestnet || Boolean(busy);
  const accountantDisabled = !routerAddress || !sdk || !onBscTestnet || Boolean(busy);

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {/* Header */}
      <section>
        <h1 className="text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          Prove
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Confirm what you can cover without showing your balance.
        </p>
      </section>

      {isConnected && !onBscTestnet && (
        <StatusBanner tone="honest" title="Switch to BSC Testnet">
          Tap <strong>Switch to BSC Testnet</strong> in the header to continue.
        </StatusBanner>
      )}

      {(!deskAddress || !routerAddress) && (
        <StatusBanner tone="honest" title="Proofs unavailable right now">
          Contracts are awaiting BSC Testnet deployment.
        </StatusBanner>
      )}

      {/* Main Focus Card */}
      <section className="space-y-6 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8">
        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-full bg-surface-muted p-1">
          {PROVE_TABS.map(({ id, label }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setError(null);
                }}
                className={`relative rounded-full px-1.5 py-2.5 text-xs font-semibold transition-colors sm:px-2 sm:text-sm ${
                  active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="prove-tab-pill"
                    transition={TACTILE_SPRING}
                    className="absolute inset-0 rounded-full bg-surface shadow-xs"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {/* Tab 1: Prove balance */}
          {tab === 'create' && (
            <motion.div
              key="prove-create"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              {!isConnected ? (
                <div className="space-y-4 py-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                      Sign in to prove your balance
                    </h2>
                    <p className="mx-auto max-w-sm text-sm text-ink-muted">
                      Select <strong>Connect Wallet</strong> in the top right to create a private yes/no proof.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                      Cover {activeRung.label}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      They only see Yes or No—never your actual balance.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink-muted">Amount to prove</span>
                      <span className="font-mono font-semibold text-sage-dark tabular-nums">
                        {activeRung.label}
                      </span>
                    </div>

                    {/* Step progress rail */}
                    <div className="space-y-1.5" aria-hidden="true">
                      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                        <motion.div
                          className="h-full w-full origin-left rounded-full bg-[#10B981]"
                          initial={false}
                          animate={{ scaleX: rungProgress }}
                          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                        />
                      </div>
                      <div className="flex items-center justify-between px-0.5">
                        {PROOF_RUNGS.map((rung) => {
                          const reached = rung.index <= selectedRung;
                          const current = rung.index === selectedRung;
                          return (
                            <motion.span
                              key={rung.index}
                              animate={{
                                scale: current ? 1.35 : 1,
                                opacity: reached ? 1 : 0.35,
                              }}
                              transition={TACTILE_SPRING}
                              className={`h-1.5 w-1.5 rounded-full ${reached ? 'bg-[#10B981]' : 'bg-ink-muted/40'}`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {PROOF_RUNGS.map((rung) => {
                        const active = rung.index === selectedRung;
                        return (
                          <motion.button
                            key={rung.index}
                            type="button"
                            whileHover={{ y: -1.5 }}
                            whileTap={{ scale: 0.96 }}
                            transition={TACTILE_SPRING}
                            onClick={() => setSelectedRung(rung.index)}
                            className={`relative rounded-2xl border px-3 py-2.5 text-sm font-semibold tabular-nums transition-colors ${
                              active
                                ? 'border-obsidian text-white'
                                : 'border-border-soft bg-canvas text-ink hover:border-ink/30'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="prove-rung-active-bg"
                                transition={TACTILE_SPRING}
                                className="absolute inset-0 rounded-2xl bg-obsidian"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10">{rung.label}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-xs font-medium text-ink-muted">Verifier address</span>
                    <input
                      type="text"
                      value={verifierAddr}
                      onChange={(e) => setVerifierAddr(e.target.value)}
                      placeholder="0x…"
                      className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                    />
                  </label>

                  <motion.button
                    type="button"
                    whileHover={!createDisabled ? { y: -1 } : undefined}
                    whileTap={!createDisabled ? { scale: 0.985 } : undefined}
                    transition={TACTILE_SPRING}
                    onClick={handleCreateProof}
                    disabled={createDisabled}
                    className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? busy : 'Create proof'}
                  </motion.button>

                  <p className="text-xs leading-relaxed text-ink-muted">
                    The chosen tier ({activeRung.label}) and verifier address are public. Your balance and the Yes/No
                    result stay private.
                  </p>

                  {createdProofId && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={TACTILE_SPRING}
                    >
                      <StatusBanner tone="success" title={`Proof #${createdProofId} created`}>
                        Share Proof <strong>#{createdProofId}</strong> with your verifier so they can check it in{' '}
                        <strong>Check proof</strong>.
                      </StatusBanner>
                    </motion.div>
                  )}

                  <TechnicalDetails
                    rows={[
                      { label: 'Tier', value: `${selectedRung + 1} of ${PROOF_RUNGS.length} (${activeRung.label})` },
                      { label: 'Network', value: 'BSC Testnet (Chain 97)' },
                    ]}
                  >
                    <p>
                      First proof after a balance change requests a one-time read grant so the proof contract can
                      compare your encrypted balance against the selected threshold.
                    </p>
                  </TechnicalDetails>
                </>
              )}
            </motion.div>
          )}

          {/* Tab 2: Check proof */}
          {tab === 'verify' && (
            <motion.div
              key="prove-verify"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">Check a proof</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Enter a proof number shared with you to view the result.
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  inputMode="numeric"
                  value={lookupProofId}
                  onChange={(e) => setLookupProofId(e.target.value)}
                  placeholder="Proof number (e.g. 1)"
                  aria-label="Proof number"
                  className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                />
                <motion.button
                  type="button"
                  whileHover={deskAddress && !busy ? { y: -1 } : undefined}
                  whileTap={deskAddress && !busy ? { scale: 0.97 } : undefined}
                  transition={TACTILE_SPRING}
                  onClick={handleLoadProof}
                  disabled={!deskAddress || Boolean(busy)}
                  className="rounded-full bg-obsidian px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
                >
                  Look up
                </motion.button>
              </div>

              <AnimatePresence>
                {loadedProof && (
                  <motion.div
                    key={`loaded-proof-${loadedProof.proofId.toString()}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={TACTILE_SPRING}
                    className="space-y-4 rounded-2xl border border-border-soft bg-canvas p-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div>
                        <span className="text-xs text-ink-muted">Amount checked</span>
                        <p className="mt-0.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                          {PROOF_RUNGS[loadedProof.rung]?.label ?? `Tier #${loadedProof.rung}`}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <span className="text-xs text-ink-muted">Created</span>
                        <p className="mt-0.5 text-xs font-medium text-ink">
                          {new Date(Number(loadedProof.provenAt) * 1000).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {!isConnected && decryptedAnswer === null && (
                      <p className="text-xs text-ink-muted">
                        Connect the verifier wallet in the top right to reveal the answer.
                      </p>
                    )}

                    <AnimatePresence mode="wait" initial={false}>
                      {decryptedAnswer === null ? (
                        <motion.button
                          key="decrypt-btn"
                          type="button"
                          whileHover={sdk && onBscTestnet && !busy ? { y: -1 } : undefined}
                          whileTap={sdk && onBscTestnet && !busy ? { scale: 0.985 } : undefined}
                          transition={TACTILE_SPRING}
                          onClick={handleDecryptProof}
                          disabled={!sdk || !onBscTestnet || Boolean(busy)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-obsidian py-3 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
                        >
                          <Lock className="h-4 w-4 text-[#10B981]" />
                          <span>{busy ? busy : 'Reveal result'}</span>
                        </motion.button>
                      ) : decryptedAnswer ? (
                        <motion.div
                          key="answer-yes"
                          initial={{ opacity: 0, y: 6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={TACTILE_SPRING}
                          className="flex items-center gap-2.5 rounded-2xl bg-sage-soft px-4 py-3 text-sm font-semibold text-sage-dark"
                        >
                          <CheckCircle2 className="h-5 w-5 shrink-0" />
                          <span>
                            Yes — balance covered at least{' '}
                            {PROOF_RUNGS[loadedProof.rung]?.label ?? `tier ${loadedProof.rung}`}.
                          </span>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="answer-no"
                          initial={{ opacity: 0, y: 6, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={TACTILE_SPRING}
                          className="flex items-center gap-2.5 rounded-2xl bg-amber-soft px-4 py-3 text-sm font-semibold text-amber-ink"
                        >
                          <XCircle className="h-5 w-5 shrink-0" />
                          <span>
                            No — balance was below {PROOF_RUNGS[loadedProof.rung]?.label ?? `tier ${loadedProof.rung}`}.
                          </span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <TechnicalDetails
                      className="bg-surface"
                      rows={[
                        { label: 'Proof ID', value: `#${loadedProof.proofId.toString()}`, mono: true },
                        { label: 'Prover', value: shortAddress(loadedProof.subject), mono: true },
                        { label: 'Verifier', value: shortAddress(loadedProof.verifier), mono: true },
                        { label: 'Encrypted answer', value: shortHandle(loadedProof.answerHandle), mono: true },
                      ]}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* Tab 3: Share receipts */}
          {tab === 'accountant' && (
            <motion.div
              key="prove-accountant"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              {!isConnected ? (
                <div className="space-y-4 py-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                      Sign in to share receipts
                    </h2>
                    <p className="mx-auto max-w-sm text-sm text-ink-muted">
                      Select <strong>Connect Wallet</strong> in the top right to grant or revoke temporary receipt
                      access.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">Share receipts</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Give temporary read access to your payment receipts. They can never see your balance or move
                      money.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <label className="block">
                      <span className="text-xs font-medium text-ink-muted">Accountant address</span>
                      <input
                        type="text"
                        value={accountantAddr}
                        onChange={(e) => setAccountantAddr(e.target.value)}
                        placeholder="0x…"
                        className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                      />
                    </label>

                    <div>
                      <span className="text-xs font-medium text-ink-muted">Access length</span>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {ACCOUNTANT_DURATIONS.map((opt) => {
                          const active = durationSec === opt.seconds;
                          return (
                            <motion.button
                              key={opt.seconds}
                              type="button"
                              whileHover={{ y: -1.5 }}
                              whileTap={{ scale: 0.96 }}
                              transition={TACTILE_SPRING}
                              onClick={() => setDurationSec(opt.seconds)}
                              className={`relative rounded-2xl border py-2.5 text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-obsidian text-white'
                                  : 'border-border-soft bg-canvas text-ink hover:border-ink/30'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="prove-duration-active-bg"
                                  transition={TACTILE_SPRING}
                                  className="absolute inset-0 rounded-2xl bg-obsidian"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="relative z-10">{opt.label}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <motion.button
                      type="button"
                      whileHover={!accountantDisabled ? { y: -1 } : undefined}
                      whileTap={!accountantDisabled ? { scale: 0.985 } : undefined}
                      transition={TACTILE_SPRING}
                      onClick={handleGrantAccountant}
                      disabled={accountantDisabled}
                      className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
                    >
                      {busy ? busy : 'Share receipts'}
                    </motion.button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <motion.button
                        type="button"
                        whileHover={!accountantDisabled ? { y: -1 } : undefined}
                        whileTap={!accountantDisabled ? { scale: 0.98 } : undefined}
                        transition={TACTILE_SPRING}
                        onClick={handleRevokeAccountant}
                        disabled={accountantDisabled}
                        className="rounded-full border border-border-soft bg-canvas py-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
                      >
                        Revoke access
                      </motion.button>
                      <motion.button
                        type="button"
                        whileHover={routerAddress && sdk && isAddress(accountantAddr) && !busy ? { y: -1 } : undefined}
                        whileTap={routerAddress && sdk && isAddress(accountantAddr) && !busy ? { scale: 0.98 } : undefined}
                        transition={TACTILE_SPRING}
                        onClick={handleCheckDelegation}
                        disabled={!routerAddress || !sdk || !isAddress(accountantAddr) || Boolean(busy)}
                        className="rounded-full border border-border-soft bg-surface py-3 text-xs font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
                      >
                        Check status
                      </motion.button>
                    </div>
                  </div>

                  {delegationStatusText && <StatusBanner tone="info">{delegationStatusText}</StatusBanner>}

                  <TechnicalDetails>
                    <p>
                      Scoped strictly to PocketRouter transfer receipts via expiring decryption delegation. Expires
                      automatically or immediately when revoked.
                    </p>
                  </TechnicalDetails>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {error && <StatusBanner tone="error">{error}</StatusBanner>}

        {txHash && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
            <StatusBanner tone="success" title="Confirmed">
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
      </section>
    </div>
  );
}
