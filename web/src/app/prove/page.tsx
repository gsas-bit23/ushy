'use client';

import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSearch,
  Lock,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { decodeEventLog, isAddress, type Address, type Hex } from 'viem';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { LivePulseDot } from '@/components/LivePulseDot';
import { useUshySdk } from '@/components/Providers';
import { StatusBanner } from '@/components/StatusBanner';
import { BALANCE_PROOF_DESK_ABI, ZAMA_ACL_ABI } from '@/lib/abis';
import {
  BALANCE_PROOF_DESK_ADDRESS,
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  POCKET_ROUTER_ADDRESS,
  PROOF_RUNGS,
  ZAMA_ACL_ADDRESS,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';
import { decryptHandle, isEncryptedValueZero } from '@/lib/zama';

type ProveTab = 'create' | 'verify' | 'accountant';

const PROVE_TABS = [
  { id: 'create' as const, label: 'Cover $X', icon: ShieldCheck },
  { id: 'verify' as const, label: 'Check Proof', icon: FileSearch },
  { id: 'accountant' as const, label: 'Accountant', icon: UserCheck },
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
      setError('Enter a valid verifier or landlord wallet address.');
      return;
    }

    try {
      setBusy('Checking your live private balance handle…');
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
        throw new Error('Your private pocket has no balance handle yet. Shield some USDC first.');
      }

      if (!isGranted) {
        setBusy('Step 1 of 2: Granting BalanceProofDesk one-time read access to your balance handle…');
        const allowHash = await writeContractAsync({
          address: ZAMA_ACL_ADDRESS,
          abi: ZAMA_ACL_ABI,
          functionName: 'allow',
          args: [balHandle, deskAddress],
          chainId: BSC_TESTNET_CHAIN_ID,
        });
        await publicClient.waitForTransactionReceipt({ hash: allowHash });
      }

      setBusy('Step 2 of 2: Creating your private yes/no balance proof…');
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
      setBusy('Loading proof from chain…');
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
    setBusy('Decrypting yes/no proof answer…');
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
      setBusy('Granting expiring receipt-only access to your accountant…');
      const res = await sdk.delegations.delegateDecryption({
        contractAddress: routerAddress,
        delegateAddress: accountantAddr as Address,
        expirationDate,
      });
      setTxHash(res.txHash);
      setDelegationStatusText(
        `Active until ${expirationDate.toLocaleString()} (scoped strictly to PocketRouter receipts).`,
      );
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
      setBusy('Revoking accountant access…');
      const res = await sdk.delegations.revokeDelegation({
        contractAddress: routerAddress,
        delegateAddress: accountantAddr as Address,
      });
      setTxHash(res.txHash);
      setDelegationStatusText('Access revoked immediately.');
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
      setBusy('Checking delegation status…');
      const status = await sdk.delegations.getStatus({
        contractAddress: routerAddress,
        delegatorAddress: address,
        delegateAddress: accountantAddr as Address,
      });
      if (!status.isActive) {
        setDelegationStatusText('No active receipt delegation for this address.');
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
    <div className="space-y-7">
      <section>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">Prove &amp; Share</p>
          {deskAddress && routerAddress && (
            <span className="inline-flex items-center rounded-full border border-border-soft bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              <LivePulseDot tone="bright" label="BSC Testnet" />
            </span>
          )}
        </div>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          Share only what someone needs to know
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
          Prove you can cover rent or a deposit with a single yes/no check, or grant your accountant temporary
          receipt-only access.
        </p>
      </section>

      {(!deskAddress || !routerAddress) && (
        <StatusBanner tone="honest" title="Waiting for BSC Testnet contract deployment">
          Proof creation, verification, and accountant delegation will unlock automatically once Ushy&apos;s contracts
          are deployed to BSC Testnet.
        </StatusBanner>
      )}

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-full bg-surface-muted p-1.5">
        {PROVE_TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`relative flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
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
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {/* Tab 1: I can cover $X */}
        {tab === 'create' && (
          <motion.section
            key="prove-create"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                Prove &ldquo;I can cover {activeRung.label}&rdquo;
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Pick one of seven fixed thresholds. Your verifier gets a private yes or no — never your real balance.
              </p>
            </div>

            <StatusBanner tone="honest">
              The threshold you pick ({activeRung.label}) and the verifier&apos;s address are visible on-chain. Your
              exact balance and the yes/no answer stay encrypted.
            </StatusBanner>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink-muted">Choose threshold</span>
                <span className="font-mono text-xs font-semibold text-sage-dark tabular-nums">
                  Tier {selectedRung + 1} of {PROOF_RUNGS.length} · {activeRung.label}
                </span>
              </div>

              {/* Animated step progress rail */}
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
              <span className="text-xs font-medium text-ink-muted">Verifier / landlord wallet address</span>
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
              {busy ? busy : `Create "${activeRung.label}" Balance Proof`}
            </motion.button>

            {createdProofId && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
                <StatusBanner tone="success" title={`Proof #${createdProofId} created`}>
                  Share Proof ID <strong>#{createdProofId}</strong> with your verifier so they can decrypt the yes/no
                  result in the <strong>Check Proof</strong> tab.
                </StatusBanner>
              </motion.div>
            )}
          </motion.section>
        )}

        {/* Tab 2: Verifier Check a Proof */}
        {tab === 'verify' && (
          <motion.section
            key="prove-verify"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">Check a Balance Proof</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Enter a Proof ID shared with you to read the threshold and decrypt the private yes/no answer.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                inputMode="numeric"
                value={lookupProofId}
                onChange={(e) => setLookupProofId(e.target.value)}
                placeholder="Proof ID (e.g. 1)"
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
                Look Up Proof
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
                  <div className="grid gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-ink-muted">Prover</span>
                      <p className="mt-0.5 font-mono text-ink">{shortAddress(loadedProof.subject)}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Intended verifier</span>
                      <p className="mt-0.5 font-mono text-ink">{shortAddress(loadedProof.verifier)}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Threshold checked</span>
                      <p className="mt-0.5 font-semibold text-ink">
                        {PROOF_RUNGS[loadedProof.rung]?.label ?? `Rung #${loadedProof.rung}`}
                      </p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Proven at</span>
                      <p className="mt-0.5 text-ink">
                        {new Date(Number(loadedProof.provenAt) * 1000).toLocaleString()}
                      </p>
                    </div>
                  </div>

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
                        <span>{busy ? busy : 'Decrypt Yes / No Result'}</span>
                      </motion.button>
                    ) : decryptedAnswer ? (
                      <motion.div
                        key="answer-yes"
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={TACTILE_SPRING}
                        className="flex items-center gap-2.5 rounded-2xl bg-sage-soft px-4 py-3 text-sm font-semibold text-sage-dark"
                      >
                        <CheckCircle2 className="h-5 w-5" />
                        <span>
                          Yes — balance covered at least{' '}
                          {PROOF_RUNGS[loadedProof.rung]?.label ?? `rung ${loadedProof.rung}`} at proof time.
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
                        <XCircle className="h-5 w-5" />
                        <span>
                          No — balance was below {PROOF_RUNGS[loadedProof.rung]?.label ?? `rung ${loadedProof.rung}`} at
                          proof time.
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        )}

        {/* Tab 3: Expiring Accountant View */}
        {tab === 'accountant' && (
          <motion.section
            key="prove-accountant"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">Expiring Accountant View</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Let an accountant decrypt your Ushy payment receipts for a set window — with automatic expiry and instant
                revoke.
              </p>
            </div>

            <StatusBanner tone="success" title="Strictly scoped to receipts only">
              This permission covers <strong>only</strong> your Ushy transfer receipts. Your accountant can{' '}
              <strong>never</strong> see your main private pocket balance and can <strong>never</strong> spend or move
              your funds.
            </StatusBanner>

            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Accountant wallet address</span>
                <input
                  type="text"
                  value={accountantAddr}
                  onChange={(e) => setAccountantAddr(e.target.value)}
                  placeholder="0x…"
                  className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                />
              </label>

              <div>
                <span className="text-xs font-medium text-ink-muted">Access duration</span>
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
                        className={`relative inline-flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-semibold transition-colors ${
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
                        <Clock className="relative z-10 h-3.5 w-3.5" />
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <motion.button
                type="button"
                whileHover={!accountantDisabled ? { y: -1 } : undefined}
                whileTap={!accountantDisabled ? { scale: 0.98 } : undefined}
                transition={TACTILE_SPRING}
                onClick={handleGrantAccountant}
                disabled={accountantDisabled}
                className="rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
              >
                Grant Receipt Access
              </motion.button>
              <motion.button
                type="button"
                whileHover={!accountantDisabled ? { y: -1 } : undefined}
                whileTap={!accountantDisabled ? { scale: 0.98 } : undefined}
                transition={TACTILE_SPRING}
                onClick={handleRevokeAccountant}
                disabled={accountantDisabled}
                className="rounded-full border border-border-soft bg-canvas py-3.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-50"
              >
                Revoke Access
              </motion.button>
              <motion.button
                type="button"
                whileHover={routerAddress && sdk && isAddress(accountantAddr) && !busy ? { y: -1 } : undefined}
                whileTap={routerAddress && sdk && isAddress(accountantAddr) && !busy ? { scale: 0.98 } : undefined}
                transition={TACTILE_SPRING}
                onClick={handleCheckDelegation}
                disabled={!routerAddress || !sdk || !isAddress(accountantAddr) || Boolean(busy)}
                className="rounded-full border border-border-soft bg-surface py-3.5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                Check Status
              </motion.button>
            </div>

            {delegationStatusText && <StatusBanner tone="info">{delegationStatusText}</StatusBanner>}
          </motion.section>
        )}
      </AnimatePresence>

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {txHash && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
          <StatusBanner tone="success" title="Confirmed on BSC Testnet">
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
