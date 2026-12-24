'use client';

import type { ZamaSDK } from '@zama-fhe/sdk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAccount, usePublicClient, useWalletClient, WagmiProvider } from 'wagmi';
import { BSC_TESTNET_CHAIN_ID } from '@/lib/config';
import { wagmiConfig } from '@/lib/wagmi';
import { createUshyZamaSdk } from '@/lib/zama';

interface UshySdkContextValue {
  sdk: ZamaSDK | null;
  ready: boolean;
  error: string | null;
}

const UshySdkContext = createContext<UshySdkContextValue>({
  sdk: null,
  ready: false,
  error: null,
});

function ZamaSdkBridge({ children }: { children: ReactNode }) {
  const { address, chainId, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const [error, setError] = useState<string | null>(null);

  const sdk = useMemo(() => {
    if (!isConnected || !address || chainId !== BSC_TESTNET_CHAIN_ID) return null;
    if (!publicClient || !walletClient) return null;
    try {
      setError(null);
      return createUshyZamaSdk({ publicClient, walletClient });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize privacy engine.');
      return null;
    }
  }, [isConnected, address, chainId, publicClient, walletClient]);

  useEffect(() => {
    return () => {
      sdk?.dispose();
    };
  }, [sdk]);

  const value = useMemo<UshySdkContextValue>(
    () => ({
      sdk,
      ready: Boolean(sdk),
      error,
    }),
    [sdk, error],
  );

  return <UshySdkContext.Provider value={value}>{children}</UshySdkContext.Provider>;
}

export function useUshySdk() {
  return useContext(UshySdkContext);
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <MotionConfig reducedMotion="user">
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <ZamaSdkBridge>{children}</ZamaSdkBridge>
        </QueryClientProvider>
      </WagmiProvider>
    </MotionConfig>
  );
}
