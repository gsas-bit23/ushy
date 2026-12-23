import { network } from 'hardhat';
import { type Address, isAddress } from 'viem';

/**
 * Default Zama cUSDCMock on BNB Smart Chain Testnet (chainId 97).
 * On local networks (chainId 31337), the script deploys a fresh MockConfidentialToken
 * unless CUSDC_TOKEN_ADDRESS is explicitly provided.
 */
const BSC_TESTNET_CUSDC: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';

async function main() {
  const { viem } = await network.create();
  const publicClient = await viem.getPublicClient();
  const [deployer] = await viem.getWalletClients();
  const chainId = await publicClient.getChainId();

  console.log(`Deploying bnb-private-account contracts on chainId=${chainId} from ${deployer.account.address}`);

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

  const router = await viem.deployContract('PocketRouter', [tokenAddress]);
  const desk = await viem.deployContract('BalanceProofDesk', [tokenAddress]);

  console.log(`PocketRouter deployed:      ${router.address}`);
  console.log(`BalanceProofDesk deployed:  ${desk.address}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
