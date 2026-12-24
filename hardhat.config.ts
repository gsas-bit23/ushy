import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import { defineConfig } from 'hardhat/config';

const solidity = {
  version: '0.8.27',
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
  },
};

function resolveBscTestnetAccounts(): string[] {
  const raw = (process.env.DEPLOYER_PRIVATE_KEY ?? process.env.BSC_TESTNET_PRIVATE_KEY)?.trim();
  if (!raw) return [];
  const normalized = raw.startsWith('0x') || raw.startsWith('0X') ? `0x${raw.slice(2)}` : `0x${raw}`;
  return [normalized];
}

const bscTestnetRpcUrl =
  process.env.BSC_TESTNET_RPC_URL?.trim() || 'https://data-seed-prebsc-1-s1.bnbchain.org:8545';

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, fhevmPlugin],
  solidity: {
    profiles: {
      default: solidity,
      production: solidity,
    },
  },
  networks: {
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
    },
    bscTestnet: {
      type: 'http',
      chainType: 'l1',
      chainId: 97,
      url: bscTestnetRpcUrl,
      accounts: resolveBscTestnetAccounts(),
    },
  },
});
