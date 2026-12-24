'use client';

import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  KeyRound,
  Link2,
  Send,
  Shuffle,
  Unlock,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import {
  decodeEventLog,
  encodeAbiParameters,
  isAddress,
  keccak256,
  pad,
  stringToHex,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { LivePulseDot } from '@/components/LivePulseDot';
import { useUshySdk } from '@/components/Providers';
import { SealingEnvelope } from '@/components/SealingEnvelope';
import { StatusBanner } from '@/components/StatusBanner';
import { CUSDC_ABI, POCKET_ROUTER_ABI } from '@/lib/abis';
import { buildBoundClaimUrl, buildOpenClaimUrl } from '@/lib/claimFragment';
import {
  BSCSCAN_TESTNET_URL,
  BSC_TESTNET_CHAIN_ID,
  CUSDC_MOCK_ADDRESS,
  OPERATOR_FOREVER,
  POCKET_ROUTER_ADDRESS,
} from '@/lib/config';
import { friendlyError, parseUsdInput } from '@/lib/format';
import { encryptUint64Batch } from '@/lib/zama';

type SendTab = 'private' | 'decoy' | 'link';
type LinkMode = 'open' | 'bound';

const EXPIRY_OPTIONS = [
  { label: '24 hours', seconds: 86_400 },
  { label: '7 days', seconds: 7 * 86_400 },
  { label: '30 days', seconds: 30 * 86_400 },
] as const;

const SEND_TABS = [
  { id: 'private' as const, label: 'Private Send', icon: Send },
  { id: 'decoy' as const, label: 'Decoy Send', icon: Shuffle },
  { id: 'link' as const, label: 'Claim Link', icon: Link2 },
] as const;

const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 32,
};

export default function SendPage() {
  const { address, chainId, isConnected } = useAccount();
  const { sdk } = useUshySdk();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const routerAddress = POCKET_ROUTER_ADDRESS;

  const [tab, setTab] = useState<SendTab>('private');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  // Private send state
  const [recipient, setRecipient] = useState('');
  const [privateAmount, setPrivateAmount] = useState('');
  const [memo, setMemo] = useState('');

  // Decoy send state
  const [decoyRealRecipient, setDecoyRealRecipient] = useState('');
  const [decoyAmount, setDecoyAmount] = useState('');
  const [decoyAddr1, setDecoyAddr1] = useState('');
  const [decoyAddr2, setDecoyAddr2] = useState('');

  // Claim link state
  const [linkMode, setLinkMode] = useState<LinkMode>('open');
  const [linkAmount, setLinkAmount] = useState('');
  const [boundRecipient, setBoundRecipient] = useState('');
  const [linkExpirySec, setLinkExpirySec] = useState<number>(7 * 86_400);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: isOperator, refetch: refetchOperator } = useReadContract({
    address: CUSDC_MOCK_ADDRESS,
    abi: CUSDC_ABI,
    functionName: 'isOperator',
    args: address && routerAddress ? [address, routerAddress] : undefined,
    chainId: BSC_TESTNET_CHAIN_ID,
    query: { enabled: Boolean(address && routerAddress) },
  });

  const handleEnableOperator = useCallback(async () => {
    if (!routerAddress || !publicClient) return;
    setError(null);
    setBusyMessage('Approving Ushy to route your private transfers…');
    try {
      const hash = await writeContractAsync({
        address: CUSDC_MOCK_ADDRESS,
        abi: CUSDC_ABI,
        functionName: 'setOperator',
        args: [routerAddress, OPERATOR_FOREVER],
        chainId: BSC_TESTNET_CHAIN_ID,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await refetchOperator();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyMessage(null);
    }
  }, [routerAddress, publicClient, writeContractAsync, refetchOperator]);

  const handlePrivateSend = useCallback(async () => {
    setError(null);
    setLastTxHash(null);

    if (!routerAddress || !sdk || !address || !publicClient) {
      setError('Connect on BSC Testnet once contracts are live.');
      return;
    }
    if (!isAddress(recipient)) {
      setError('Enter a valid recipient wallet address.');
      return;
    }
    const parsedAmount = parseUsdInput(privateAmount);
    if (!parsedAmount) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }

    try {
      setBusyMessage('Encrypting amount locally in your browser…');
      const { encryptedValues, inputProof } = await encryptUint64Batch(sdk, {
        amounts: [parsedAmount],
        contractAddress: routerAddress,
        userAddress: address,
      });

      const memoHash: Hex = memo.trim() ? keccak256(stringToHex(memo.trim())) : pad('0x0');

      setBusyMessage('Confirm private transfer in your wallet…');
      const hash = await writeContractAsync({
        address: routerAddress,
        abi: POCKET_ROUTER_ABI,
        functionName: 'sendPrivate',
        args: [recipient as Address, encryptedValues[0], inputProof, memoHash],
        chainId: BSC_TESTNET_CHAIN_ID,
      });

      setBusyMessage('Waiting for on-chain confirmation…');
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setPrivateAmount('');
      setMemo('');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyMessage(null);
    }
  }, [routerAddress, sdk, address, publicClient, recipient, privateAmount, memo, writeContractAsync]);

  const handleDecoySend = useCallback(async () => {
    setError(null);
    setLastTxHash(null);

    if (!routerAddress || !sdk || !address || !publicClient) {
      setError('Connect on BSC Testnet once contracts are live.');
      return;
    }
    if (!isAddress(decoyRealRecipient) || !isAddress(decoyAddr1) || !isAddress(decoyAddr2)) {
      setError('Enter valid addresses for the real recipient and both decoys.');
      return;
    }
    const unique = new Set([
      decoyRealRecipient.toLowerCase(),
      decoyAddr1.toLowerCase(),
      decoyAddr2.toLowerCase(),
    ]);
    if (unique.size !== 3) {
      setError('All three addresses must be distinct.');
      return;
    }
    const parsedAmount = parseUsdInput(decoyAmount);
    if (!parsedAmount) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }

    try {
      // Shuffle leg positions locally so the real recipient is not always in slot 0
      const legs: Array<{ addr: Address; amt: bigint }> = [
        { addr: decoyRealRecipient as Address, amt: parsedAmount },
        { addr: decoyAddr1 as Address, amt: 0n },
        { addr: decoyAddr2 as Address, amt: 0n },
      ];
      for (let i = legs.length - 1; i > 0; i--) {
        const buf = new Uint32Array(1);
        crypto.getRandomValues(buf);
        const j = buf[0] % (i + 1);
        [legs[i], legs[j]] = [legs[j], legs[i]];
      }

      setBusyMessage('Encrypting 1 real amount + 2 zero decoys…');
      const { encryptedValues, inputProof } = await encryptUint64Batch(sdk, {
        amounts: [legs[0].amt, legs[1].amt, legs[2].amt],
        contractAddress: routerAddress,
        userAddress: address,
      });

      setBusyMessage('Confirm 3-leg decoy send in your wallet…');
      const hash = await writeContractAsync({
        address: routerAddress,
        abi: POCKET_ROUTER_ABI,
        functionName: 'sendWithDecoys',
        args: [
          [legs[0].addr, legs[1].addr, legs[2].addr],
          [encryptedValues[0], encryptedValues[1], encryptedValues[2]],
          inputProof,
        ],
        chainId: BSC_TESTNET_CHAIN_ID,
      });

      setBusyMessage('Waiting for on-chain confirmation…');
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecoyAmount('');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyMessage(null);
    }
  }, [
    routerAddress,
    sdk,
    address,
    publicClient,
    decoyRealRecipient,
    decoyAddr1,
    decoyAddr2,
    decoyAmount,
    writeContractAsync,
  ]);

  const handleCreateClaimLink = useCallback(async () => {
    setError(null);
    setLastTxHash(null);
    setGeneratedUrl(null);

    if (!routerAddress || !sdk || !address || !publicClient) {
      setError('Connect on BSC Testnet once contracts are live.');
      return;
    }
    const parsedAmount = parseUsdInput(linkAmount);
    if (!parsedAmount) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }
    if (linkMode === 'bound' && !isAddress(boundRecipient)) {
      setError('Enter a valid intended recipient wallet address.');
      return;
    }

    try {
      setBusyMessage('Encrypting link amount in your browser…');
      const { encryptedValues, inputProof } = await encryptUint64Batch(sdk, {
        amounts: [parsedAmount],
        contractAddress: routerAddress,
        userAddress: address,
      });

      const origin = typeof window !== 'undefined' ? window.location.origin : '';

      if (linkMode === 'open') {
        const ephemeralKey = generatePrivateKey();
        const claimSigner = privateKeyToAccount(ephemeralKey).address;
        const block = await publicClient.getBlock();
        const expiresAt = block.timestamp + BigInt(linkExpirySec);

        setBusyMessage('Confirm open claim link creation in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'createOpenClaimLink',
          args: [claimSigner, encryptedValues[0], inputProof, expiresAt],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusyMessage('Waiting for confirmation…');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        let createdId: bigint | null = null;
        for (const log of receipt.logs) {
          if (log.address.toLowerCase() !== routerAddress.toLowerCase()) continue;
          try {
            const decoded = decodeEventLog({
              abi: POCKET_ROUTER_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === 'OpenClaimLinkCreated') {
              createdId = decoded.args.openLinkId;
              break;
            }
          } catch {
            // ignore unrelated logs
          }
        }
        if (createdId === null) {
          const nextId = await publicClient.readContract({
            address: routerAddress,
            abi: POCKET_ROUTER_ABI,
            functionName: 'nextOpenLinkId',
          });
          createdId = nextId > 0n ? nextId - 1n : 0n;
        }

        setGeneratedUrl(buildOpenClaimUrl(origin, createdId, ephemeralKey));
        setLastTxHash(hash);
      } else {
        const randomBytes = new Uint8Array(32);
        crypto.getRandomValues(randomBytes);
        const secret = toHex(randomBytes);
        const secretHash = keccak256(
          encodeAbiParameters(
            [{ type: 'bytes32' }, { type: 'address' }],
            [secret, boundRecipient as Address],
          ),
        );

        setBusyMessage('Confirm recipient-bound claim link creation in your wallet…');
        const hash = await writeContractAsync({
          address: routerAddress,
          abi: POCKET_ROUTER_ABI,
          functionName: 'createClaimLink',
          args: [secretHash, encryptedValues[0], inputProof, BigInt(linkExpirySec)],
          chainId: BSC_TESTNET_CHAIN_ID,
        });

        setBusyMessage('Waiting for confirmation…');
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        let createdId: bigint | null = null;
        for (const log of receipt.logs) {
          if (log.address.toLowerCase() !== routerAddress.toLowerCase()) continue;
          try {
            const decoded = decodeEventLog({
              abi: POCKET_ROUTER_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === 'ClaimLinkCreated') {
              createdId = decoded.args.linkId;
              break;
            }
          } catch {
            // ignore unrelated logs
          }
        }
        if (createdId === null) {
          createdId = await publicClient.readContract({
            address: routerAddress,
            abi: POCKET_ROUTER_ABI,
            functionName: 'linkCount',
          });
        }

        setGeneratedUrl(buildBoundClaimUrl(origin, createdId, secret));
        setLastTxHash(hash);
      }

      setLinkAmount('');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyMessage(null);
    }
  }, [
    routerAddress,
    sdk,
    address,
    publicClient,
    linkAmount,
    linkMode,
    boundRecipient,
    linkExpirySec,
    writeContractAsync,
  ]);

  const handleCopyUrl = useCallback(async () => {
    if (!generatedUrl) return;
    await navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [generatedUrl]);

  const canSubmit = Boolean(onBscTestnet && sdk && routerAddress && isOperator && !busyMessage);

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage">Send</p>
            {routerAddress && (
              <span className="inline-flex items-center rounded-full border border-border-soft bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                <LivePulseDot tone="bright" label="BSC Testnet" />
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
            Pay without broadcasting the amount
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-ink-muted">
            Send directly, blend in with two decoys, or generate a private claim link.
          </p>
        </div>

        <motion.div
          whileHover={{ y: -1.5 }}
          whileTap={{ scale: 0.97 }}
          transition={TACTILE_SPRING}
          className="self-start sm:self-auto"
        >
          <Link
            href="/claim"
            className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink/25"
          >
            <Gift className="h-3.5 w-3.5 text-sage" />
            <span>Have a claim link?</span>
          </Link>
        </motion.div>
      </section>

      {!routerAddress && (
        <StatusBanner tone="honest" title="Waiting for BSC Testnet contract deployment">
          Sending and claim links will activate automatically once Ushy&apos;s contracts are deployed to BSC
          Testnet. You can still explore every option below or inspect verified contract schemas in{' '}
          <Link href="/leak-check" className="underline">
            Leak Check
          </Link>
          .
        </StatusBanner>
      )}

      {routerAddress && onBscTestnet && isOperator === false && (
        <div className="flex flex-col items-start justify-between gap-4 rounded-[24px] border border-sage/25 bg-sage-soft/75 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Unlock className="mt-0.5 h-5 w-5 shrink-0 text-sage-dark" />
            <div>
              <p className="text-sm font-semibold text-sage-dark">One-time approval needed</p>
              <p className="text-xs text-sage-dark/85">
                Allow Ushy&apos;s router to move encrypted cUSDC from your pocket when you send or create links.
              </p>
            </div>
          </div>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={TACTILE_SPRING}
            onClick={handleEnableOperator}
            disabled={Boolean(busyMessage)}
            className="rounded-full bg-obsidian px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-ink/85 disabled:opacity-50"
          >
            Enable Private Sending
          </motion.button>
        </div>
      )}

      {/* Sub-mode tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-full bg-surface-muted p-1.5">
        {SEND_TABS.map(({ id, label, icon: Icon }) => {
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
                  layoutId="send-mode-tab-pill"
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
        {/* Private Send */}
        {tab === 'private' && (
          <motion.section
            key="send-private"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">Direct Private Send</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Only you and the recipient can decrypt the amount. Public explorers only see that a transfer happened.
              </p>
            </div>

            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Recipient wallet address</span>
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="0x…"
                  className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Amount (cUSDC)</span>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={privateAmount}
                      onChange={(e) => setPrivateAmount(e.target.value)}
                      placeholder="50.00"
                      className="w-full rounded-2xl border border-border-soft bg-canvas py-3.5 pl-8 pr-4 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Optional note (stored as hash only)</span>
                  <input
                    type="text"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="Dinner split"
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <motion.button
              type="button"
              whileHover={canSubmit ? { y: -1 } : undefined}
              whileTap={canSubmit ? { scale: 0.985 } : undefined}
              transition={TACTILE_SPRING}
              onClick={handlePrivateSend}
              disabled={!canSubmit}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyMessage ? 'Sending…' : 'Send Privately'}
            </motion.button>
          </motion.section>
        )}

        {/* Decoy Send */}
        {tab === 'decoy' && (
          <motion.section
            key="send-decoy"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">3-Way Decoy Send</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Send your real payment alongside two encrypted $0 transfers in a single transaction.
              </p>
            </div>

            <StatusBanner tone="honest" title="What Decoy Send hides — and what it doesn’t">
              <strong>Hides:</strong> which of the three recipients actually received money (all three transfers look
              identical on-chain).{' '}
              <strong>Does not hide:</strong> the three wallet addresses, your address, or the time you sent it. Each
              decoy recipient can also see their own receipt was $0.
            </StatusBanner>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-ink-muted">Real recipient address</span>
                  <input
                    type="text"
                    value={decoyRealRecipient}
                    onChange={(e) => setDecoyRealRecipient(e.target.value)}
                    placeholder="0x…"
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Real amount</span>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={decoyAmount}
                      onChange={(e) => setDecoyAmount(e.target.value)}
                      placeholder="125.00"
                      className="w-full rounded-2xl border border-border-soft bg-canvas py-3.5 pl-8 pr-4 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Decoy address #1 ($0)</span>
                  <input
                    type="text"
                    value={decoyAddr1}
                    onChange={(e) => setDecoyAddr1(e.target.value)}
                    placeholder="0x…"
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-ink-muted">Decoy address #2 ($0)</span>
                  <input
                    type="text"
                    value={decoyAddr2}
                    onChange={(e) => setDecoyAddr2(e.target.value)}
                    placeholder="0x…"
                    className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <motion.button
              type="button"
              whileHover={canSubmit ? { y: -1 } : undefined}
              whileTap={canSubmit ? { scale: 0.985 } : undefined}
              transition={TACTILE_SPRING}
              onClick={handleDecoySend}
              disabled={!canSubmit}
              className="w-full rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyMessage ? 'Sending…' : 'Send with 2 Decoys'}
            </motion.button>
          </motion.section>
        )}

        {/* Claim Links */}
        {tab === 'link' && (
          <motion.section
            key="send-link"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5 rounded-[28px] border border-border-soft bg-surface p-6 shadow-2xs sm:p-8"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
                  Create a Private Claim Link
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Share via DM or QR. The secret stays strictly in the link&apos;s <code className="font-mono">#</code>{' '}
                  fragment and never touches a server.
                </p>
              </div>

              <div className="inline-grid grid-cols-2 rounded-full bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setLinkMode('open')}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    linkMode === 'open' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {linkMode === 'open' && (
                    <motion.span
                      layoutId="send-link-mode-pill"
                      transition={TACTILE_SPRING}
                      className="absolute inset-0 rounded-full bg-surface shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">Open Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLinkMode('bound')}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    linkMode === 'bound' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {linkMode === 'bound' && (
                    <motion.span
                      layoutId="send-link-mode-pill"
                      transition={TACTILE_SPRING}
                      className="absolute inset-0 rounded-full bg-surface shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">Recipient-Bound</span>
                </button>
              </div>
            </div>

            <StatusBanner tone="info">
              {linkMode === 'open' ? (
                <>
                  <strong>Open Link (recommended):</strong> No recipient address needed. A one-time signing key is
                  created in your browser — only its public address is stored on-chain, and the private key lives solely
                  inside the link&apos;s <code className="font-mono">#fragment</code>.
                </>
              ) : (
                <>
                  <strong>Recipient-Bound Link:</strong> Locked to one specific wallet address so even if the link leaks,
                  only that address can claim it.
                </>
              )}
            </StatusBanner>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Amount to lock (cUSDC)</span>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-ink-muted">
                    $
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={linkAmount}
                    onChange={(e) => setLinkAmount(e.target.value)}
                    placeholder="75.00"
                    className="w-full rounded-2xl border border-border-soft bg-canvas py-3.5 pl-8 pr-4 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Expires after (reclaimable if unclaimed)</span>
                <select
                  value={linkExpirySec}
                  onChange={(e) => setLinkExpirySec(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 text-sm text-ink focus:border-ink/40 focus:outline-none"
                >
                  {EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.seconds} value={opt.seconds}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {linkMode === 'bound' && (
              <label className="block">
                <span className="text-xs font-medium text-ink-muted">Intended recipient wallet address</span>
                <input
                  type="text"
                  value={boundRecipient}
                  onChange={(e) => setBoundRecipient(e.target.value)}
                  placeholder="0x…"
                  className="mt-1.5 w-full rounded-2xl border border-border-soft bg-canvas px-4 py-3.5 font-mono text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none"
                />
              </label>
            )}

            <motion.button
              type="button"
              whileHover={canSubmit ? { y: -1 } : undefined}
              whileTap={canSubmit ? { scale: 0.985 } : undefined}
              transition={TACTILE_SPRING}
              onClick={handleCreateClaimLink}
              disabled={!canSubmit}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-obsidian py-3.5 text-sm font-semibold text-white transition-colors hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4 text-[#10B981]" />
              <span>{busyMessage ? 'Creating link…' : 'Create Private Claim Link'}</span>
            </motion.button>

            <AnimatePresence>
              {generatedUrl && (
                <motion.div
                  key="generated-claim-link"
                  initial={{ opacity: 0, y: 10, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={TACTILE_SPRING}
                  className="space-y-4 rounded-2xl border border-sage/30 bg-sage-soft/70 p-5"
                >
                  <SealingEnvelope
                    mode="seal"
                    label="Your private claim link is sealed and ready"
                    sublabel="Copy it now — the claiming secret lives strictly in the # fragment and is never stored."
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={generatedUrl}
                      className="min-w-0 flex-1 rounded-xl border border-sage/20 bg-surface px-3.5 py-2.5 font-mono text-xs text-ink"
                    />
                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.95 }}
                      transition={TACTILE_SPRING}
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 rounded-full bg-obsidian px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-ink/85"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        )}
      </AnimatePresence>

      {busyMessage && <p className="text-xs font-medium text-sage-dark">{busyMessage}</p>}

      {error && <StatusBanner tone="error">{error}</StatusBanner>}

      {lastTxHash && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={TACTILE_SPRING}>
          <StatusBanner tone="success" title="Transaction confirmed">
            <a
              href={`${BSCSCAN_TESTNET_URL}/tx/${lastTxHash}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline"
            >
              <span>Inspect on BscScan</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </StatusBanner>
        </motion.div>
      )}
    </div>
  );
}
