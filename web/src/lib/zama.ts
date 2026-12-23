'use client';

import {
  ZamaSDK,
  indexedDBStorage,
  isEncryptedValueZero,
  ZERO_ENCRYPTED_VALUE,
  type ClearValue,
} from '@zama-fhe/sdk';
import { bscTestnet as zamaBscTestnet } from '@zama-fhe/sdk/chains';
import { createConfig as createZamaViemConfig } from '@zama-fhe/sdk/viem';
import { web } from '@zama-fhe/sdk/web';
import type { Address, Hex, PublicClient, WalletClient } from 'viem';
import { BSC_TESTNET_RPC_URL, ZAMA_ACL_ADDRESS, ZAMA_RELAYER_URL } from './config';

export { isEncryptedValueZero, ZERO_ENCRYPTED_VALUE };

export const USHY_ZAMA_CHAIN = {
  ...zamaBscTestnet,
  relayerUrl: ZAMA_RELAYER_URL,
  aclContractAddress: ZAMA_ACL_ADDRESS,
  network: BSC_TESTNET_RPC_URL,
} as const;

/**
 * Creates a browser-side ZamaSDK instance configured for BSC Testnet (chain 97)
 * using the verified `@zama-fhe/sdk@3.10.0` viem + web relayer adapters.
 */
export function createUshyZamaSdk(params: {
  publicClient: PublicClient;
  walletClient: WalletClient;
}): ZamaSDK {
  const zamaConfig = createZamaViemConfig({
    chains: [USHY_ZAMA_CHAIN],
    relayers: {
      [USHY_ZAMA_CHAIN.id]: web({ offloadEncrypt: 'auto' }),
    },
    publicClient: params.publicClient,
    walletClient: params.walletClient,
    storage: indexedDBStorage,
  });

  return new ZamaSDK(zamaConfig);
}

/**
 * Encrypts one or more uint64 values (e.g. 6-decimal cUSDC amounts) for a target contract.
 */
export async function encryptUint64Batch(
  sdk: ZamaSDK,
  params: {
    amounts: bigint[];
    contractAddress: Address;
    userAddress: Address;
  },
): Promise<{ encryptedValues: readonly Hex[]; inputProof: Hex }> {
  return sdk.encrypt({
    values: params.amounts.map((value) => ({ type: 'euint64' as const, value })),
    contractAddress: params.contractAddress,
    userAddress: params.userAddress,
  });
}

/**
 * Decrypts a single encrypted handle (`euint64` or `ebool`) owned by or allowed to the connected user.
 */
export async function decryptHandle(
  sdk: ZamaSDK,
  params: {
    handle: Hex;
    contractAddress: Address;
  },
): Promise<ClearValue> {
  if (isEncryptedValueZero(params.handle)) {
    return 0n;
  }
  const result = await sdk.decryption.decryptValues([
    {
      encryptedValue: params.handle,
      contractAddress: params.contractAddress,
    },
  ]);
  return result[params.handle];
}
