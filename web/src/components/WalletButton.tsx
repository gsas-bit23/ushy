'use client';

import { ArrowLeftRight, LogOut, Wallet } from 'lucide-react';
import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi';
import { BSC_TESTNET_CHAIN_ID } from '@/lib/config';
import { shortAddress } from '@/lib/format';

export function WalletButton() {
  const { address, chainId, isConnected } = useAccount();
  const { connectors, connect, isPending: isConnecting, error: connectError } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();

  if (!isConnected || !address) {
    const injectedConnector = connectors[0];
    return (
      <div className="flex flex-col items-end">
        <button
          type="button"
          onClick={() => injectedConnector && connect({ connector: injectedConnector })}
          disabled={isConnecting || !injectedConnector}
          className="inline-flex items-center gap-2 rounded-full bg-sage px-4 py-2 text-sm font-medium text-white transition hover:bg-sage-dark disabled:opacity-50"
        >
          <Wallet className="h-4 w-4" />
          <span>{isConnecting ? 'Connecting…' : 'Connect Wallet'}</span>
        </button>
        {connectError && (
          <p className="mt-1 text-xs text-amber-ink">Install MetaMask or another browser wallet to continue.</p>
        )}
      </div>
    );
  }

  const wrongNetwork = chainId !== BSC_TESTNET_CHAIN_ID;

  if (wrongNetwork) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => switchChain({ chainId: BSC_TESTNET_CHAIN_ID })}
          disabled={isSwitching}
          className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-3.5 py-2 text-xs font-medium text-amber-ink ring-1 ring-amber-ink/20 transition hover:bg-amber-soft/80"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          <span>{isSwitching ? 'Switching…' : 'Switch to BSC Testnet'}</span>
        </button>
        <button
          type="button"
          onClick={() => disconnect()}
          title="Disconnect wallet"
          className="rounded-full p-2 text-ink-muted transition hover:bg-surface-muted hover:text-ink"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-surface px-3.5 py-1.5 text-xs font-medium text-ink">
        <span className="h-2 w-2 rounded-full bg-sage" />
        <span className="hidden text-ink-muted sm:inline">BSC Testnet</span>
        <span className="font-mono text-ink">{shortAddress(address)}</span>
      </div>
      <button
        type="button"
        onClick={() => disconnect()}
        title="Disconnect wallet"
        className="rounded-full p-2 text-ink-muted transition hover:bg-surface-muted hover:text-ink"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
