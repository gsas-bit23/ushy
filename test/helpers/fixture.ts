import { network } from 'hardhat';
import { type Address, type Hex, type LocalAccount, parseAbi } from 'viem';

export const USD = 1_000_000n; // 6 decimals
export const OPERATOR_FOREVER = 2 ** 48 - 1;

export const ACL_ABI = parseAbi([
  'function allow(bytes32 handle, address account) external',
  'function persistAllowed(bytes32 handle, address account) external view returns (bool)',
  'function delegateForUserDecryption(address delegate, address contractAddress, uint64 expirationDate) external',
  'function revokeDelegationForUserDecryption(address delegate, address contractAddress) external',
  'function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) external view returns (uint64)',
  'function isHandleDelegatedForUserDecryption(address delegator, address delegate, address contractAddress, bytes32 handle) external view returns (bool)',
]);

export const CLAIM_LINK_TYPES = {
  ClaimLink: [
    { name: 'linkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'secret', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export const OPEN_CLAIM_LINK_TYPES = {
  OpenClaimLink: [
    { name: 'openLinkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

export async function deploySuite() {
  const connection = await network.create();
  const { fhevm, viem, provider } = connection;
  const publicClient = await viem.getPublicClient();
  const wallets = await viem.getWalletClients();
  const [alice, bob, carol, dave, verifier1, verifier2, verifier3, verifier4, accountant, relayer, attacker] = wallets;

  type Wallet = typeof alice;
  type SignerLike = Wallet | LocalAccount;

  const token = await viem.deployContract('MockConfidentialToken', ['Mock Confidential USDC', 'cUSDC']);
  const wrongToken = await viem.deployContract('MockConfidentialToken', ['Wrong Confidential Token', 'wTOKEN']);
  const router = await viem.deployContract('PocketRouter', [token.address]);
  const desk = await viem.deployContract('BalanceProofDesk', [token.address]);

  const { ACLAddress } = await fhevm.getCoprocessorConfig(router.address);
  const chainId = await publicClient.getChainId();

  async function mint(who: Wallet, amount: bigint, targetToken = token) {
    const { externalEuint64, inputProof } = await fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress: targetToken.address,
      userAddress: who.account.address,
    });
    return targetToken.write.mint([who.account.address, externalEuint64, inputProof], { account: who.account });
  }

  async function setOperator(who: Wallet, operator: Address = router.address, until: number = OPERATOR_FOREVER) {
    return token.write.setOperator([operator, until], { account: who.account });
  }

  async function fundAndApprove(who: Wallet, amount: bigint) {
    await mint(who, amount);
    await setOperator(who, router.address, OPERATOR_FOREVER);
  }

  async function encryptAmount(amount: bigint, userAddress: Address, contractAddress: Address = router.address) {
    return fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress,
      userAddress,
    });
  }

  async function encryptAmounts(amounts: bigint[], userAddress: Address, contractAddress: Address = router.address) {
    return fhevm.client.encryptValues({
      values: amounts.map((value) => ({ type: 'uint64' as const, value })),
      contractAddress,
      userAddress,
    });
  }

  async function blockTimestamp(): Promise<bigint> {
    const block = await publicClient.getBlock();
    return block.timestamp;
  }

  async function advanceTime(seconds: number | bigint) {
    const secs = typeof seconds === 'bigint' ? Number(seconds) : seconds;
    await provider.request({ method: 'evm_increaseTime', params: [secs] });
    await provider.request({ method: 'evm_mine', params: [] });
  }

  function addressOf(who: SignerLike): Address {
    return 'account' in who ? who.account.address : who.address;
  }

  async function decryptLocalAccount(
    handle: Hex,
    account: LocalAccount,
    contractAddress: Address,
    delegatorAddress?: Address,
  ) {
    const nowWall = Math.floor(Date.now() / 1000);
    const transportKeyPair = await fhevm.client.generateTransportKeyPair();
    const signedPermit = await fhevm.client.signLegacyDecryptionPermit({
      contractAddresses: [contractAddress],
      startTimestamp: nowWall - 60,
      durationSeconds: 365 * 24 * 60 * 60,
      signerAddress: account.address,
      signer: { signTypedData: (data: Parameters<LocalAccount['signTypedData']>[0]) => account.signTypedData(data) },
      delegatorAddress,
      transportKeyPair,
    });
    const values = await fhevm.client.decryptValues({
      encryptedValues: [handle],
      contractAddress,
      transportKeyPair,
      signedPermit,
    });
    return values[0].value;
  }

  async function decryptAmount(
    handle: Hex,
    who: SignerLike,
    contractAddress: Address = router.address,
    delegatorAddress?: Address,
  ): Promise<bigint> {
    if (!('account' in who)) {
      return BigInt((await decryptLocalAccount(handle, who, contractAddress, delegatorAddress)) as bigint);
    }
    return fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress,
      userAddress: who.account.address,
      ...(delegatorAddress ? { options: { delegatorAddress } } : {}),
    });
  }

  async function decryptBool(handle: Hex, who: SignerLike, contractAddress: Address = desk.address): Promise<boolean> {
    if (!('account' in who)) {
      return Boolean(await decryptLocalAccount(handle, who, contractAddress));
    }
    return fhevm.helpers.decryptBool({
      ebool: handle,
      contractAddress,
      userAddress: who.account.address,
    });
  }

  async function balanceOf(who: SignerLike, targetToken = token) {
    const handle = await targetToken.read.confidentialBalanceOf([addressOf(who)]);
    return decryptAmount(handle, who, targetToken.address);
  }

  async function aclAllow(who: Wallet, handle: Hex, target: Address) {
    return who.writeContract({
      address: ACLAddress,
      abi: ACL_ABI,
      functionName: 'allow',
      args: [handle, target],
      account: who.account,
      chain: who.chain,
    });
  }

  async function aclAllows(handle: Hex, account: Address) {
    return publicClient.readContract({
      address: ACLAddress,
      abi: ACL_ABI,
      functionName: 'persistAllowed',
      args: [handle, account],
    });
  }

  async function delegateDecryption(
    delegator: Wallet,
    delegate: Address,
    contractAddress: Address,
    expirationDate: bigint,
  ) {
    return delegator.writeContract({
      address: ACLAddress,
      abi: ACL_ABI,
      functionName: 'delegateForUserDecryption',
      args: [delegate, contractAddress, expirationDate],
      account: delegator.account,
      chain: delegator.chain,
    });
  }

  async function revokeDelegation(delegator: Wallet, delegate: Address, contractAddress: Address) {
    return delegator.writeContract({
      address: ACLAddress,
      abi: ACL_ABI,
      functionName: 'revokeDelegationForUserDecryption',
      args: [delegate, contractAddress],
      account: delegator.account,
      chain: delegator.chain,
    });
  }

  async function isHandleDelegated(
    delegator: Address,
    delegate: Address,
    contractAddress: Address,
    handle: Hex,
  ) {
    return publicClient.readContract({
      address: ACLAddress,
      abi: ACL_ABI,
      functionName: 'isHandleDelegatedForUserDecryption',
      args: [delegator, delegate, contractAddress, handle],
    });
  }

  async function grantBalanceToDesk(who: Wallet, targetToken = token) {
    const handle = await targetToken.read.confidentialBalanceOf([who.account.address]);
    await aclAllow(who, handle, desk.address);
    return handle;
  }

  async function signClaimLink(
    signer: SignerLike,
    params: {
      linkId: bigint;
      recipient: Address;
      secret: Hex;
      nonce: bigint;
      deadline: bigint;
    },
  ): Promise<Hex> {
    const domain = {
      name: 'PocketRouter',
      version: '1',
      chainId,
      verifyingContract: router.address,
    } as const;
    if ('account' in signer) {
      return signer.signTypedData({
        account: signer.account,
        domain,
        types: CLAIM_LINK_TYPES,
        primaryType: 'ClaimLink',
        message: params,
      });
    }
    return signer.signTypedData({
      domain,
      types: CLAIM_LINK_TYPES,
      primaryType: 'ClaimLink',
      message: params,
    });
  }

  async function signOpenClaimLink(
    signer: SignerLike,
    params: {
      openLinkId: bigint;
      recipient: Address;
      deadline: bigint;
    },
  ): Promise<Hex> {
    const domain = {
      name: 'PocketRouter',
      version: '1',
      chainId,
      verifyingContract: router.address,
    } as const;
    if ('account' in signer) {
      return signer.signTypedData({
        account: signer.account,
        domain,
        types: OPEN_CLAIM_LINK_TYPES,
        primaryType: 'OpenClaimLink',
        message: params,
      });
    }
    return signer.signTypedData({
      domain,
      types: OPEN_CLAIM_LINK_TYPES,
      primaryType: 'OpenClaimLink',
      message: params,
    });
  }

  return {
    connection,
    fhevm,
    viem,
    publicClient,
    ACLAddress,
    chainId,
    token,
    wrongToken,
    router,
    desk,
    alice,
    bob,
    carol,
    dave,
    verifier1,
    verifier2,
    verifier3,
    verifier4,
    accountant,
    relayer,
    attacker,
    mint,
    setOperator,
    fundAndApprove,
    encryptAmount,
    encryptAmounts,
    blockTimestamp,
    advanceTime,
    decryptAmount,
    decryptBool,
    balanceOf,
    aclAllow,
    aclAllows,
    delegateDecryption,
    revokeDelegation,
    isHandleDelegated,
    grantBalanceToDesk,
    signClaimLink,
    signOpenClaimLink,
  };
}
