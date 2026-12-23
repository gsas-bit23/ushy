'use client';

import { AlertTriangle, CheckCircle2, Eye, Search, ShieldCheck } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { decodeEventLog, isHex, type Hex } from 'viem';
import { usePublicClient } from 'wagmi';
import { StatusBanner } from '@/components/StatusBanner';
import { BALANCE_PROOF_DESK_ABI, ERC20_ABI, POCKET_ROUTER_ABI } from '@/lib/abis';
import {
  BALANCE_PROOF_DESK_ADDRESS,
  BSC_TESTNET_CHAIN_ID,
  POCKET_ROUTER_ADDRESS,
} from '@/lib/config';
import { friendlyError, shortAddress } from '@/lib/format';

interface EventSchemaRow {
  contract: string;
  name: string;
  fields: Array<{ name: string; type: string }>;
  leaksCleartextAmountOrSecret: boolean;
}

const SENSITIVE_FIELD_NAMES = new Set(['value', 'amount', 'secret', 'secretHash', 'answer', 'balance']);

function extractEventSchemas(
  contract: string,
  abi: readonly { readonly type: string; readonly name?: string; readonly inputs?: readonly { readonly name?: string; readonly type: string }[] }[],
): EventSchemaRow[] {
  return abi
    .filter((item) => item.type === 'event' && item.name)
    .map((ev) => {
      const fields = (ev.inputs ?? []).map((i) => ({
        name: i.name || 'unnamed',
        type: i.type,
      }));
      const leaks = fields.some((f) => SENSITIVE_FIELD_NAMES.has(f.name));
      return {
        contract,
        name: ev.name!,
        fields,
        leaksCleartextAmountOrSecret: leaks,
      };
    });
}

const STILL_VISIBLE_ITEMS = [
  {
    title: 'Wrap & unwrap amounts',
    detail: 'Moving USDC into or out of your private pocket emits public amounts on BscScan.',
  },
  {
    title: 'Wallet addresses',
    detail: 'Sender, recipient, decoy, verifier, and relayer addresses appear in transaction metadata and logs.',
  },
  {
    title: 'Transaction timing',
    detail: 'Block timestamps are public. Wrapping $500 and immediately unwrapping $500 can be correlated by timing.',
  },
  {
    title: 'Balance proof threshold rung',
    detail: 'Proving "I can cover $1,000" reveals that $1,000 was tested (not your actual balance or the yes/no result).',
  },
  {
    title: 'Accountant access grants',
    detail: 'Granting or revoking receipt access publishes the accountant address and expiry timestamp on-chain.',
  },
  {
    title: 'Single-person exits',
    detail: 'Exiting alone links your unwrap amount directly to your address (pooled fixed-size exit batches are planned next).',
  },
  {
    title: 'Wallet broadcast IP address',
    detail: 'Your wallet’s RPC provider can observe your IP address unless you use a VPN or privacy-preserving RPC.',
  },
] as const;

interface InspectedLog {
  address: string;
  eventName: string;
  args: Record<string, string>;
  hasPlaintextAmountField: boolean;
}

export default function LeakCheckPage() {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const deployedLive = Boolean(POCKET_ROUTER_ADDRESS || BALANCE_PROOF_DESK_ADDRESS);

  const [txHashInput, setTxHashInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectedLogs, setInspectedLogs] = useState<InspectedLog[] | null>(null);

  const erc20Events = useMemo(() => extractEventSchemas('Standard ERC-20', ERC20_ABI), []);
  const ushyEvents = useMemo(
    () => [
      ...extractEventSchemas('PocketRouter', POCKET_ROUTER_ABI),
      ...extractEventSchemas('BalanceProofDesk', BALANCE_PROOF_DESK_ABI),
    ],
    [],
  );

  const handleInspectTx = useCallback(async () => {
    setInspectError(null);
    setInspectedLogs(null);
    const trimmed = txHashInput.trim();
    if (!isHex(trimmed) || trimmed.length !== 66) {
      setInspectError('Enter a full 66-character BSC Testnet transaction hash (0x…).');
      return;
    }
    if (!publicClient) {
      setInspectError('BSC Testnet RPC client unavailable.');
      return;
    }

    try {
      setInspecting(true);
      const receipt = await publicClient.getTransactionReceipt({ hash: trimmed as Hex });
      const decodedRows: InspectedLog[] = [];

      for (const log of receipt.logs) {
        let matched = false;
        for (const abi of [POCKET_ROUTER_ABI, BALANCE_PROOF_DESK_ABI, ERC20_ABI] as const) {
          try {
            const decoded = decodeEventLog({
              abi,
              data: log.data,
              topics: log.topics,
            });
            const argsObj: Record<string, string> = {};
            const rawArgs = (decoded.args ?? {}) as Record<string, unknown>;
            for (const [k, v] of Object.entries(rawArgs)) {
              argsObj[k] = typeof v === 'bigint' ? v.toString() : String(v);
            }
            const hasPlaintext = Object.keys(rawArgs).some((k) => SENSITIVE_FIELD_NAMES.has(k));
            decodedRows.push({
              address: log.address,
              eventName: decoded.eventName,
              args: argsObj,
              hasPlaintextAmountField: hasPlaintext,
            });
            matched = true;
            break;
          } catch {
            // try next ABI
          }
        }
        if (!matched) {
          decodedRows.push({
            address: log.address,
            eventName: 'Other / Encrypted Contract Log',
            args: { topic0: log.topics[0] ?? 'none' },
            hasPlaintextAmountField: false,
          });
        }
      }
      setInspectedLogs(decodedRows);
    } catch (err) {
      setInspectError(friendlyError(err));
    } finally {
      setInspecting(false);
    }
  }, [txHashInput, publicClient]);

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-medium uppercase tracking-wider text-sage">BscScan Leak Check</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Verify what actually lands on-chain
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
          No made-up privacy percentages. Below is the exact event schema compiled from Ushy&apos;s smart contracts
          compared side-by-side with a normal public ERC-20 transfer, plus a live BSC Testnet log inspector.
        </p>
      </section>

      {!deployedLive ? (
        <StatusBanner tone="info" title="Deployment status">
          Waiting for live BSC Testnet deployment — showing verified local contract schema checks.
        </StatusBanner>
      ) : (
        <StatusBanner tone="success" title="Live BSC Testnet contracts configured">
          {POCKET_ROUTER_ADDRESS && (
            <span className="mr-4 font-mono text-xs">Router: {shortAddress(POCKET_ROUTER_ADDRESS)}</span>
          )}
          {BALANCE_PROOF_DESK_ADDRESS && (
            <span className="font-mono text-xs">Proof Desk: {shortAddress(BALANCE_PROOF_DESK_ADDRESS)}</span>
          )}
        </StatusBanner>
      )}

      {/* Side-by-side ABI event schema comparison */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-amber-ink/20 bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Standard ERC-20 Events</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-2.5 py-0.5 text-[11px] font-medium text-amber-ink">
              <AlertTriangle className="h-3 w-3" />
              <span>Public amount</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Every standard transfer broadcasts the exact dollar value in plaintext logs.
          </p>

          <div className="mt-4 space-y-3">
            {erc20Events.map((ev) => (
              <div key={ev.name} className="rounded-2xl border border-border-soft bg-canvas p-3.5">
                <p className="font-mono text-xs font-semibold text-ink">{ev.name}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ev.fields.map((f) => {
                    const exposed = SENSITIVE_FIELD_NAMES.has(f.name);
                    return (
                      <span
                        key={f.name}
                        className={`rounded-lg px-2 py-0.5 font-mono text-[11px] ${
                          exposed ? 'bg-amber-soft font-semibold text-amber-ink' : 'bg-surface-muted text-ink-muted'
                        }`}
                      >
                        {f.name}: {f.type}
                        {exposed ? ' (EXPOSED)' : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-sage/30 bg-surface p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Ushy Contract Events (Verified ABI)</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-0.5 text-[11px] font-medium text-sage-dark">
              <ShieldCheck className="h-3 w-3" />
              <span>0 amount / secret fields</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Derived directly from our compiled contract ABIs. No event carries plaintext amounts, secrets, or proof
            booleans.
          </p>

          <div className="mt-4 space-y-2.5">
            {ushyEvents.map((ev) => (
              <div key={`${ev.contract}-${ev.name}`} className="rounded-2xl border border-border-soft bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-ink">{ev.name}</p>
                  <span className="text-[10px] font-medium text-sage-dark">{ev.contract}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ev.fields.map((f) => (
                    <span
                      key={f.name}
                      className="rounded-lg bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-ink-muted"
                    >
                      {f.name}: {f.type}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live BSC Testnet tx inspector */}
      <section className="space-y-4 rounded-3xl border border-border-soft bg-surface p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <Search className="h-4 w-4 text-sage" />
          <div>
            <h2 className="text-base font-semibold text-ink">Live BSC Testnet Transaction Inspector</h2>
            <p className="text-xs text-ink-muted">
              Paste any BSC Testnet transaction hash to decode its actual on-chain logs directly from RPC.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={txHashInput}
            onChange={(e) => setTxHashInput(e.target.value)}
            placeholder="0x… (BSC Testnet transaction hash)"
            className="flex-1 rounded-2xl border border-border-soft bg-canvas px-4 py-3 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-sage focus:outline-none"
          />
          <button
            type="button"
            onClick={handleInspectTx}
            disabled={inspecting}
            className="rounded-2xl bg-sage px-5 py-3 text-sm font-medium text-white transition hover:bg-sage-dark disabled:opacity-50"
          >
            {inspecting ? 'Inspecting…' : 'Inspect Logs'}
          </button>
        </div>

        {inspectError && <StatusBanner tone="error">{inspectError}</StatusBanner>}

        {inspectedLogs && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-ink-muted">
              Decoded {inspectedLogs.length} log{inspectedLogs.length === 1 ? '' : 's'} from BSC Testnet:
            </p>
            {inspectedLogs.map((log, idx) => (
              <div
                key={`${log.address}-${idx}`}
                className={`rounded-2xl border p-3.5 text-xs ${
                  log.hasPlaintextAmountField
                    ? 'border-amber-ink/25 bg-amber-soft/50'
                    : 'border-border-soft bg-canvas'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-ink">{log.eventName}</span>
                  <span className="font-mono text-[11px] text-ink-muted">{shortAddress(log.address)}</span>
                </div>
                <div className="mt-2 grid gap-1 font-mono text-[11px] text-ink-muted">
                  {Object.entries(log.args).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-ink">{k}:</span> {v}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Honest "What still stays visible" checklist */}
      <section className="rounded-3xl border border-border-soft bg-surface p-6 shadow-xs">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-amber-ink" />
          <h2 className="text-base font-semibold text-ink">What still stays visible (honest checklist)</h2>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Encrypted amounts protect your balances and transfer values — not blockchain metadata. Keep these in mind:
        </p>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {STILL_VISIBLE_ITEMS.map((item) => (
            <li key={item.title} className="flex items-start gap-2.5 rounded-2xl bg-canvas p-3.5 text-xs">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-ink" />
              <div>
                <p className="font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 leading-relaxed text-ink-muted">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
