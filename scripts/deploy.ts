import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { network } from 'hardhat';
import { type Address, type Hex, formatEther, formatUnits, isAddress } from 'viem';

/**
 * Default Zama cUSDCMock on BNB Smart Chain Testnet (chainId 97).
 * On local networks (chainId 31337), the script deploys a fresh MockConfidentialToken
 * unless CUSDC_TOKEN_ADDRESS is explicitly provided.
 */
const BSC_TESTNET_CUSDC: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';

const COMPILER_SETTINGS = {
  solidity: '0.8.27',
  optimizer: {
    enabled: true,
    runs: 200,
  },
  evmVersion: 'cancun',
} as const;

interface ContractDeployRecord {
  address: Address;
  txHash: Hex;
  blockNumber: number;
  gasUsed: number;
  effectiveGasPriceWei: string;
  effectiveGasPriceGwei: string;
  costWei: string;
  costTbnb: string;
}

interface BscTestnetDeploymentManifest {
  chainId: 97;
  network: string;
  deployer: Address;
  timestamp: string;
  gitCommit: string;
  compiler: typeof COMPILER_SETTINGS;
  contracts: {
    cUSDCMock: {
      address: Address;
    };
    PocketRouter: ContractDeployRecord;
    BalanceProofDesk: ContractDeployRecord;
  };
  totals: {
    gasUsed: number;
    costWei: string;
    costTbnb: string;
  };
}

function safeGitCommit(): string {
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

async function main() {
  const { viem, networkName } = await network.create();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const deploymentPath = resolve('deployments/bscTestnet.json');
  const webDeploymentPath = resolve('web/public/deployments/bscTestnet.json');

  if (chainId === 97 && existsSync(deploymentPath) && process.env.FORCE_REDEPLOY !== '1') {
    throw new Error(
      'Refusing to overwrite existing deployments/bscTestnet.json. Set FORCE_REDEPLOY=1 to redeploy on chain 97.',
    );
  }

  const wallets = await viem.getWalletClients();
  if (wallets.length === 0) {
    throw new Error(
      chainId === 97
        ? 'No BSC Testnet signer configured. Set DEPLOYER_PRIVATE_KEY (or BSC_TESTNET_PRIVATE_KEY) in the environment.'
        : 'No wallet accounts available on the active network.',
    );
  }
  const [deployer] = wallets;

  console.log(`Deploying bnb-private-account contracts on chainId=${chainId} (${networkName}) from ${deployer.account.address}`);

  let tokenAddress: Address;
  const envToken = process.env.CUSDC_TOKEN_ADDRESS?.trim();

  if (envToken) {
    if (!isAddress(envToken)) {
      throw new Error('CUSDC_TOKEN_ADDRESS is not a valid EVM address');
    }
    tokenAddress = envToken;
    console.log(`Using configured ERC-7984 token: ${tokenAddress}`);
  } else if (chainId === 97) {
    tokenAddress = BSC_TESTNET_CUSDC;
    console.log(`Using BSC Testnet cUSDCMock: ${tokenAddress}`);
  } else if (chainId === 31337) {
    const mockToken = await viem.deployContract('MockConfidentialToken', ['Mock Confidential USDC', 'cUSDC']);
    tokenAddress = mockToken.address;
    console.log(`Deployed local MockConfidentialToken: ${tokenAddress}`);
  } else {
    throw new Error(`Unsupported chainId=${chainId}; set CUSDC_TOKEN_ADDRESS explicitly`);
  }

  async function deployAndRecord(
    contractName: 'PocketRouter' | 'BalanceProofDesk',
    args: [Address],
  ): Promise<ContractDeployRecord> {
    const deployed = await viem.sendDeploymentTransaction(contractName, args);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: deployed.deploymentTransaction.hash });
    const effectiveGasPrice = receipt.effectiveGasPrice ?? 0n;
    const costWei = receipt.gasUsed * effectiveGasPrice;

    return {
      address: deployed.contract.address,
      txHash: deployed.deploymentTransaction.hash,
      blockNumber: Number(receipt.blockNumber),
      gasUsed: Number(receipt.gasUsed),
      effectiveGasPriceWei: effectiveGasPrice.toString(),
      effectiveGasPriceGwei: formatUnits(effectiveGasPrice, 9),
      costWei: costWei.toString(),
      costTbnb: formatEther(costWei),
    };
  }

  const routerRecord = await deployAndRecord('PocketRouter', [tokenAddress]);
  console.log(
    `PocketRouter deployed:      ${routerRecord.address} (tx=${routerRecord.txHash}, block=${routerRecord.blockNumber}, gas=${routerRecord.gasUsed}, cost=${routerRecord.costTbnb} tBNB)`,
  );

  const deskRecord = await deployAndRecord('BalanceProofDesk', [tokenAddress]);
  console.log(
    `BalanceProofDesk deployed:  ${deskRecord.address} (tx=${deskRecord.txHash}, block=${deskRecord.blockNumber}, gas=${deskRecord.gasUsed}, cost=${deskRecord.costTbnb} tBNB)`,
  );

  if (chainId === 97) {
    const totalGasUsed = routerRecord.gasUsed + deskRecord.gasUsed;
    const totalCostWei = BigInt(routerRecord.costWei) + BigInt(deskRecord.costWei);

    const manifest: BscTestnetDeploymentManifest = {
      chainId: 97,
      network: networkName,
      deployer: deployer.account.address,
      timestamp: new Date().toISOString(),
      gitCommit: safeGitCommit(),
      compiler: COMPILER_SETTINGS,
      contracts: {
        cUSDCMock: {
          address: tokenAddress,
        },
        PocketRouter: routerRecord,
        BalanceProofDesk: deskRecord,
      },
      totals: {
        gasUsed: totalGasUsed,
        costWei: totalCostWei.toString(),
        costTbnb: formatEther(totalCostWei),
      },
    };

    const payload = `${JSON.stringify(manifest, null, 2)}\n`;
    mkdirSync(dirname(deploymentPath), { recursive: true });
    writeFileSync(deploymentPath, payload, 'utf8');
    mkdirSync(dirname(webDeploymentPath), { recursive: true });
    writeFileSync(webDeploymentPath, payload, 'utf8');

    console.log(`\nWritten deployment manifest: deployments/bscTestnet.json`);
    console.log(`Copied deployment manifest:  web/public/deployments/bscTestnet.json`);
    console.log(`Total deploy gas:            ${totalGasUsed.toLocaleString('en-US')} (${manifest.totals.costTbnb} tBNB)`);
    console.log('\nNext: set these in web/.env.local:');
    console.log(`  NEXT_PUBLIC_POCKET_ROUTER_ADDRESS=${routerRecord.address}`);
    console.log(`  NEXT_PUBLIC_BALANCE_PROOF_DESK_ADDRESS=${deskRecord.address}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
