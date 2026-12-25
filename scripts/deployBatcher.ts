import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { network } from 'hardhat';
import {
  type Address,
  type Hex,
  encodeDeployData,
  formatEther,
  formatUnits,
  isAddress,
  parseAbi,
} from 'viem';

/**
 * Live Zama cUSDCMock ERC7984ERC20Wrapper on BSC Testnet (chainId 97).
 */
const BSC_TESTNET_CUSDC: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';

/** Reference gas price requested for BSC Testnet cost reporting (0.2 gwei = 200,000,000 wei). */
const REFERENCE_GAS_PRICE_WEI = 200_000_000n;

const WRAPPER_VIEW_ABI = parseAbi([
  'function underlying() view returns (address)',
  'function rate() view returns (uint256)',
  'function decimals() view returns (uint8)',
]);

interface CompiledArtifact {
  abi: readonly unknown[];
  bytecode: Hex;
  deployedBytecode: Hex;
}

function loadBatcherArtifact(): CompiledArtifact {
  const artifactPath = resolve('artifacts/contracts/FixedExitBatcher.sol/FixedExitBatcher.json');
  return JSON.parse(readFileSync(artifactPath, 'utf8')) as CompiledArtifact;
}

async function main() {
  const { viem, networkName } = await network.create();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();
  const broadcastRequested = process.env.BATCHER_BROADCAST === '1';

  let cTokenAddress: Address;
  const envToken = process.env.CUSDC_TOKEN_ADDRESS?.trim();

  if (envToken) {
    if (!isAddress(envToken)) {
      throw new Error('CUSDC_TOKEN_ADDRESS is not a valid EVM address');
    }
    cTokenAddress = envToken;
  } else if (chainId === 97) {
    cTokenAddress = BSC_TESTNET_CUSDC;
  } else if (chainId === 31337) {
    const usdc = await viem.deployContract('MockERC20', ['Mock USDC', 'USDC', 6]);
    const wrapper = await viem.deployContract('MockConfidentialWrapper', [
      usdc.address,
      'Mock Confidential USDC',
      'cUSDC',
    ]);
    cTokenAddress = wrapper.address;
  } else {
    throw new Error(`Unsupported chainId=${chainId}; set CUSDC_TOKEN_ADDRESS explicitly`);
  }

  // Read-only sanity check against the target wrapper contract.
  const [underlyingAddr, rate, decimals] = await Promise.all([
    publicClient.readContract({
      address: cTokenAddress,
      abi: WRAPPER_VIEW_ABI,
      functionName: 'underlying',
    }),
    publicClient.readContract({
      address: cTokenAddress,
      abi: WRAPPER_VIEW_ABI,
      functionName: 'rate',
    }),
    publicClient.readContract({
      address: cTokenAddress,
      abi: WRAPPER_VIEW_ABI,
      functionName: 'decimals',
    }),
  ]);

  const artifact = loadBatcherArtifact();
  const deployData = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [cTokenAddress],
  });

  const deployedBytes = (artifact.deployedBytecode.length - 2) / 2;
  const initBytes = (deployData.length - 2) / 2;

  // Read-only eth_estimateGas — does not require a signer and broadcasts nothing.
  const estimatedGas = await publicClient.estimateGas({
    data: deployData,
  });

  const liveGasPriceWei = await publicClient.getGasPrice();
  const costAtRefWei = estimatedGas * REFERENCE_GAS_PRICE_WEI;
  const costAtLiveWei = estimatedGas * liveGasPriceWei;

  console.log('=== FixedExitBatcher Deploy Estimate ===');
  console.log(`Network:              ${networkName} (chainId=${chainId})`);
  console.log(`Mode:                 ${broadcastRequested ? 'BROADCAST ENABLED (BATCHER_BROADCAST=1)' : 'DRY-RUN / ESTIMATE ONLY'}`);
  console.log(`Target cToken:        ${cTokenAddress}`);
  console.log(`  underlying():       ${underlyingAddr}`);
  console.log(`  rate():             ${rate.toString()}`);
  console.log(`  decimals():         ${decimals}`);
  console.log(`Runtime size:         ${deployedBytes.toLocaleString('en-US')} / 24,576 bytes`);
  console.log(`Initcode size:        ${initBytes.toLocaleString('en-US')} bytes`);
  console.log(`Estimated deploy gas: ${estimatedGas.toLocaleString('en-US')} gas`);
  console.log(
    `Cost @ 0.2 gwei:      ${formatEther(costAtRefWei)} tBNB (${costAtRefWei.toString()} wei)`,
  );
  console.log(
    `Cost @ live gas (${formatUnits(liveGasPriceWei, 9)} gwei): ${formatEther(costAtLiveWei)} tBNB`,
  );

  if (!broadcastRequested) {
    console.log(
      '\nDry-run complete. No transaction was signed or broadcast. Set BATCHER_BROADCAST=1 to deploy.',
    );
    return;
  }

  const wallets = await viem.getWalletClients();
  if (wallets.length === 0) {
    throw new Error(
      'BATCHER_BROADCAST=1 set, but no deployer signer is configured for this network.',
    );
  }
  const [deployer] = wallets;
  console.log(`\nBroadcasting FixedExitBatcher deployment from ${deployer.account.address}...`);

  const deployed = await viem.sendDeploymentTransaction('FixedExitBatcher', [cTokenAddress]);
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: deployed.deploymentTransaction.hash,
  });
  const effectiveGasPrice = receipt.effectiveGasPrice ?? 0n;
  const costWei = receipt.gasUsed * effectiveGasPrice;

  console.log(`FixedExitBatcher deployed: ${deployed.contract.address}`);
  console.log(`  txHash:      ${deployed.deploymentTransaction.hash}`);
  console.log(`  blockNumber: ${receipt.blockNumber.toString()}`);
  console.log(`  gasUsed:     ${receipt.gasUsed.toString()}`);
  console.log(`  cost:        ${formatEther(costWei)} tBNB`);
  console.log('\nConfigure web/.env.local:');
  console.log(`  NEXT_PUBLIC_FIXED_EXIT_BATCHER_ADDRESS=${deployed.contract.address}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
