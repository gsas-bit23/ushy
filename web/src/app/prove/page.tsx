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
import { useCallback, useState } from 'react';
import { decodeEventLog, isAddress, type Address, type Hex } from 'viem';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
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

const ACCOUNTANT_DURATIONS = [
  { label: '1 hour', seconds: 3_600 },
  { label: '24 hours', seconds: 86_400 },
  { label: '7 days', seconds: 7 * 86_400 },
  { label: '30 days', seconds: 30 * 86_400 },
] as const;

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
      // Strictly scoped to PocketRouter ONLY — never cUSDCMock!
      // Zama ACL requires expirationDate >= 1 hour in the future; add a 60s buffer for 1h preset.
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

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-medium uppercase tracking-wider text-sage">Prove &amp; Share</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Share only what someone needs to know
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-ink-muted">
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
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface-muted p-1.5">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium transition sm:text-sm ${
            tab === 'create' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Cover $X</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('verify');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium transition sm:text-sm ${
            tab === 'verify' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <FileSearch className="h-4 w-4" />
          <span>Check Proof</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('accountant');
            setError(null);
          }}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium transition sm:text-sm ${
            tab === 'accountant' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>Accountant</span>
        </button>
      </div>

      {/* Tab 1: I can cover $X */}
      {tab === 'create' && (
        <section className="space-y-5 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-ink">Prove &ldquo;I can cover {activeRung.label}&rdquo;</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pick one of seven fixed thresholds. Your verifier gets a private yes or no — never your real balance.
            </p>
          </div>

          <StatusBanner tone="honest">
            The threshold you pick ({activeRung.label}) and the verifier&apos;s address are visible on-chain. Your
            exact balance and the yes/no answer stay encrypted.
          </StatusBanner>

          <div>
            <p className="text-xs font-medium text-ink-muted">Choose threshold</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {PROOF_RUNGS.map((rung) => {
                const active = rung.index === selectedRung;
                return (
                  <button
                    key={rung.index}
                    type="button"
                    onClick={() => setSelectedRung(rung.index)}
                    className={`rounded-2xl border px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? 'border-sage bg-sage-soft text-sage-dark'
                        : 'border-border-soft bg-canvas text-ink hover:border-sage/40'
                    }`}
                  >
                    {rung.label}
                  </button>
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
              className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={handleCreateProof}
            disabled={!deskAddress || !onBscTestnet || Boolean(busy)}
            className="w-full rounded-2xl bg-sage py-3 text-sm font-medium text-white transition hover:bg-sage-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? busy : `Create "${activeRung.label}" Balance Proof`}
          </button>

          {createdProofId && (
            <StatusBanner tone="success" title={`Proof #${createdProofId} created`}>
              Share Proof ID <strong>#{createdProofId}</strong> with your verifier so they can decrypt the yes/no
              result in the <strong>Check Proof</strong> tab.
            </StatusBanner>
          )}
        </section>
      )}

      {/* Tab 2: Verifier Check a Proof */}
      {tab === 'verify' && (
        <section className="space-y-5 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-ink">Check a Balance Proof</h2>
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
              className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3 text-sm text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLoadProof}
              disabled={!deskAddress || Boolean(busy)}
              className="rounded-2xl bg-sage px-5 py-3 text-sm font-medium text-white transition hover:bg-sage-dark disabled:opacity-50"
            >
              Look Up Proof
            </button>
          </div>

          {loadedProof && (
            <div className="space-y-4 rounded-2xl border border-border-soft bg-canvas p-5">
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

              {decryptedAnswer === null ? (
                <button
                  type="button"
                  onClick={handleDecryptProof}
                  disabled={!sdk || !onBscTestnet || Boolean(busy)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-sage py-2.5 text-sm font-medium text-white transition hover:bg-sage-dark disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  <span>{busy ? busy : 'Decrypt Yes / No Result'}</span>
                </button>
              ) : decryptedAnswer ? (
                <div className="flex items-center gap-2.5 rounded-2xl bg-sage-soft px-4 py-3 text-sm font-medium text-sage-dark">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>
                    Yes — balance covered at least{' '}
                    {PROOF_RUNGS[loadedProof.rung]?.label ?? `rung ${loadedProof.rung}`} at proof time.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-2xl bg-amber-soft px-4 py-3 text-sm font-medium text-amber-ink">
                  <XCircle className="h-5 w-5" />
                  <span>
                    No — balance was below {PROOF_RUNGS[loadedProof.rung]?.label ?? `rung ${loadedProof.rung}`} at
                    proof time.
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Expiring Accountant View */}
      {tab === 'accountant' && (
        <section className="space-y-5 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-ink">Expiring Accountant View</h2>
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

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Accountant wallet address</span>
              <input
                type="text"
                value={accountantAddr}
                onChange={(e) => setAccountantAddr(e.target.value)}
                placeholder="0x…"
                className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
              />
            </label>

            <div>
              <span className="text-xs font-medium text-ink-muted">Access duration</span>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ACCOUNTANT_DURATIONS.map((opt) => (
                  <button
                    key={opt.seconds}
                    type="button"
                    onClick={() => setDurationSec(opt.seconds)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-medium transition ${
                      durationSec === opt.seconds
                        ? 'border-sage bg-sage-soft text-sage-dark'
                        : 'border-border-soft bg-canvas text-ink hover:border-sage/40'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={handleGrantAccountant}
              disabled={!routerAddress || !sdk || !onBscTestnet || Boolean(busy)}
              className="rounded-2xl bg-sage py-3 text-sm font-medium text-white transition hover:bg-sage-dark disabled:opacity-50"
            >
              Grant Receipt Access
            </button>
            <button
              type="button"
              onClick={handleRevokeAccountant}
              disabled={!routerAddress || !sdk || !onBscTestnet || Boolean(busy)}
              className="rounded-2xl border border-border-soft bg-canvas py-3 text-sm font-medium text-ink transition hover:bg-surface-muted disabled:opacity-50"
            >
              Revoke Access
            </button>
            <button
              type="button"
              onClick={handleCheckDelegation}
              disabled={!routerAddress || !sdk || !isAddress(accountantAddr) || Boolean(busy)}
              className="rounded-2xl border border-border-soft bg-surface py-3 text-sm font-medium text-ink-muted transition hover:text-ink disabled:opacity-50"
            >
              Check Status
            </button>
          </div>

          {delegationStatusText && <StatusBanner tone="info">{delegationStatusText}</StatusBanner>}
        </section>
      )}

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {txHash && (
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
      )}
    </div>
  );
}
