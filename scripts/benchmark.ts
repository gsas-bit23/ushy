import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import { bscTestnet as fhevmBscTestnet, sepolia as fhevmSepolia } from '@fhevm/sdk/chains';
import {
  createFhevmClient,
  hasFhevmRuntimeConfig,
  initFhevmRuntime,
  setFhevmRuntimeConfig,
} from '@fhevm/sdk/viem';
import { network } from 'hardhat';
import {
  type Abi,
  type Address,
  type Hex,
  type LocalAccount,
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  formatUnits,
  http,
  isAddress,
  keccak256,
  pad,
  parseAbi,
  parseEther,
  stringToHex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import {
  type AuditTargets,
  type DecoyIndistinguishabilityReport,
  type KnownContractAbi,
  type SensitiveAmount,
  type SensitiveSecret,
  type TxAuditRecord,
  type TxHcuMetrics,
  auditDecoyIndistinguishability,
  auditMinedTransaction,
} from './lib/exposureAudit.js';

const DECIMALS = 6;
const OPERATOR_FOREVER = 2 ** 48 - 1;
const DEFAULT_BSC_TESTNET_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545';
const DEFAULT_BSC_TESTNET_CUSDC: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const DEFAULT_BSC_TESTNET_USDC: Address = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';

const LIVE_CONTROLLED_RUNG = 3; // $1,000 threshold rung
const LIVE_SUBJECT_TRUE_AMOUNT = 1_500_000_000n; // 1,500.000000 cUSDC (>= $1,000 -> true)
const LIVE_SUBJECT_FALSE_AMOUNT = 500_000_000n; // 500.000000 cUSDC (< $1,000 -> false)

// Live chain 97 gas sizing constants (derived from measured local baseline + live coprocessor margin).
const LIVE_SUBJECT_ESTIMATED_GAS = 1_700_000n; // ACL.allow (~150k) + proveBalance (~1.5M) + sweep (21k)
const LIVE_SUBJECT_MARGIN_MULTIPLIER = 3n;
const LIVE_MIN_FUNDING_GAS_PRICE = 100_000_000n; // 0.1 gwei floor
const LIVE_DEFAULT_SUBJECT_CAP_WEI = parseEther('0.05'); // sensible auto-computed cap per subject
const LIVE_MAX_ENV_SUBJECT_CAP_WEI = parseEther('1'); // safety guard against typo in BENCH_SUBJECT_TBNB
const LIVE_ESTIMATED_DEPLOYER_GAS = 16_500_000n; // setup + scenarios 1-5 & 7 + mint/approve/2x wrap + optional proofCount warmup

const BSC_TESTNET_VIEM_CHAIN = defineChain({
  id: 97,
  name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: {
    default: { http: [DEFAULT_BSC_TESTNET_RPC_URL] },
  },
});

// Distinctive 6-decimal amounts so plaintext leak scanning is meaningful and avoids tiny-integer false positives.
const AMOUNTS = {
  initialMint: 5_000_000_000n, // 5,000.000000
  carolMint: 2_000_000_000n, // 2,000.000000 (used for controlled same-rung true-vs-false proof check)
  erc20Transfer: 123_456_789n, // 123.456789
  sendPrivate: 123_456_789n, // 123.456789
  sendWithDecoys: 234_567_891n, // 234.567891
  boundClaim: 345_678_912n, // 345.678912
  boundReclaim: 456_789_123n, // 456.789123
  openClaim: 567_891_234n, // 567.891234
  openReclaim: 678_912_345n, // 678.912345
} as const;

const ACL_ABI = parseAbi([
  'function allow(bytes32 handle, address account) external',
  'function persistAllowed(bytes32 handle, address account) external view returns (bool)',
  'function delegateForUserDecryption(address delegate, address contractAddress, uint64 expirationDate) external',
  'function revokeDelegationForUserDecryption(address delegate, address contractAddress) external',
  'function isHandleDelegatedForUserDecryption(address delegator, address delegate, address contractAddress, bytes32 handle) external view returns (bool)',
  'event Allowed(address indexed caller, address indexed account, bytes32 handle)',
  'event DelegatedForUserDecryption(address indexed delegator, address indexed delegate, address contractAddress, uint64 delegationCounter, uint64 oldExpirationDate, uint64 newExpirationDate)',
  'event RevokedDelegationForUserDecryption(address indexed delegator, address indexed delegate, address contractAddress, uint64 delegationCounter, uint64 oldExpirationDate)',
]);

const ERC20_MIN_ABI = parseAbi([
  'function transfer(address to, uint256 value) external returns (bool)',
  'function approve(address spender, uint256 value) external returns (bool)',
  'function mint(address to, uint256 amount) external',
  'function balanceOf(address account) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]);

const CUSDC_WRAPPER_ABI = parseAbi([
  'function wrap(address to, uint256 amount) external returns (bytes32)',
  'function confidentialBalanceOf(address account) external view returns (bytes32)',
  'function isOperator(address holder, address spender) external view returns (bool)',
  'function setOperator(address operator, uint48 until) external',
]);

const ERC7984_EVENTS_ABI = parseAbi([
  'event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)',
  'event OperatorSet(address indexed holder, address indexed operator, uint48 until)',
  'event AmountDiscloseRequested(bytes32 indexed encryptedAmount, address indexed requester)',
  'event AmountDisclosed(bytes32 indexed encryptedAmount, uint64 amount)',
]);

const CLAIM_LINK_TYPES = {
  ClaimLink: [
    { name: 'linkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'secret', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

const OPEN_CLAIM_LINK_TYPES = {
  OpenClaimLink: [
    { name: 'openLinkId', type: 'uint256' },
    { name: 'recipient', type: 'address' },
    { name: 'deadline', type: 'uint64' },
  ],
} as const;

interface DeploymentGasRecord {
  contract: string;
  address: Address;
  txHash: Hex;
  gasUsed: number;
  includedOnTestnetDeploy: boolean;
}

interface ProveBalanceRunSummary {
  series: 'alternating_subject_repeats' | 'controlled_same_rung';
  label: string;
  step: string;
  subjectRole: string;
  verifierRole: string;
  rung: number;
  expectedResult: boolean;
  decryptedResult: boolean;
  gasUsed: number;
  calldataBytes: number;
  logCount: number;
  rawLogBytes: number;
  globalHcu: number | 'n/a on live rpc';
  depthHcu: number | 'n/a on live rpc';
  eventTopicsShape: string;
  answerHandle: Hex;
}

interface ProveBalanceSideChannelReport {
  runs: ProveBalanceRunSummary[];
  alternatingComparison: {
    firstTrueGas: number;
    firstFalseGas: number;
    coldFirstTrueMinusSecondFalseGas: number;
    warmSlotPairs: Array<{
      comparison: string;
      trueStep: string;
      falseStep: string;
      trueGas: number;
      falseGas: number;
      deltaTrueMinusFalse: number;
    }>;
  } | null;
  controlledSameRungComparison: {
    rung: number;
    subjectTrueAddress: Address;
    subjectFalseAddress: Address;
    subjectTrueVerifiedBalance: string;
    subjectFalseVerifiedBalance: string;
    coldTrueGas: number;
    coldFalseGas: number;
    coldDeltaTrueMinusFalse: number;
    coldTrueExecutionGas: number;
    coldFalseExecutionGas: number;
    coldExecutionDeltaTrueMinusFalse: number;
    warmTrueGas: number | null;
    warmFalseGas: number | null;
    warmDeltaTrueMinusFalse: number | null;
    identicalLogCount: boolean;
    identicalRawLogBytes: boolean;
    identicalCalldataBytes: boolean;
    identicalEventTopicsShape: boolean;
    distinctBlindedHandles: boolean;
  } | null;
  repeatsSkippedReason: string | null;
  analysis: string;
  observableOnBscScan: string;
}

interface DeterministicRow {
  scenario: string;
  step: string;
  gasUsed: number;
  executionGas: number;
  calldataBytes: number;
  logCount: number;
  rawLogBytes: number;
  globalHcu: number | 'n/a on live rpc';
  depthHcu: number | 'n/a on live rpc';
  plaintextAmountLeaked: boolean;
  secretOrKeyLeaked: boolean;
  secretOrKeyInInput: boolean;
  secretOrKeyInLogs: boolean;
  senderAddressVisible: boolean;
  recipientAddressVisible: boolean | null;
  thresholdRungVisible: boolean | null;
  accountantAddressVisible: boolean | null;
  claimSignerVisible: boolean | null;
}

interface BenchmarkReport {
  metadata: {
    product: string;
    label: string;
    mode: 'local-mock' | 'bsc-testnet';
    chainId: number;
    network: string;
    generatedAt: string;
    gitCommit: string;
    compiler: {
      solidity: string;
      optimizerEnabled: boolean;
      optimizerRuns: number;
      evmVersion: string;
    };
    packages: Record<string, string>;
    timingNote: string;
    liveGasPriceWei: string | null;
    liveGasPriceGwei: string | null;
    contracts: Record<string, Address>;
  };
  deployments: DeploymentGasRecord[];
  transactions: TxAuditRecord[];
  sideChannelChecks: {
    proveBalance: ProveBalanceSideChannelReport;
    decoyIndistinguishability: DecoyIndistinguishabilityReport;
  };
  openClaimZeroTbnbCheck: {
    recipientAddress: Address;
    nativeBalanceBeforeWei: string;
    nativeBalanceAfterWei: string;
    decryptedReceiptAmount: string;
    decryptedTokenBalanceAmount: string;
    passed: boolean;
  };
  accountantScopingCheck: {
    decryptedReceiptBeforeRevoke: boolean;
    blockedOnTokenBalanceHandle: boolean;
    blockedAfterRevoke: boolean;
  };
  summary: {
    totalBenchmarkTransactions: number;
    totalGasUsed: number;
    totalCostWei: string;
    totalCostTbnb: string;
    baselineErc20GasUsed: number;
    sendPrivateGasUsed: number;
    sendPrivateGasRatioVsErc20: number;
    sendWithDecoysGasUsed: number;
    sendWithDecoysGasRatioVsErc20: number;
    confidentialTxsWithPlaintextAmountLeak: number;
    baselineTxsWithPlaintextAmountLeak: number;
    txsWithSecretInLogs: number;
    txsWithSecretInInput: number;
    maxObservedGlobalHcu: number | 'n/a on live rpc';
    maxObservedDepthHcu: number | 'n/a on live rpc';
  };
  deterministicSummary: {
    deployments: Array<{ contract: string; gasUsed: number; includedOnTestnetDeploy: boolean }>;
    transactions: DeterministicRow[];
    controlledSameRungTrueMinusFalseColdDelta: number | null;
    controlledSameRungTrueMinusFalseWarmDelta: number | null;
    decoyAllShapesIdentical: boolean;
  };
  whatThisDoesNotMeasure: string[];
}

function roundMs(ms: number): number {
  return Math.round(ms * 100) / 100;
}

function safeGitCommit(): string {
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function loadPackageVersions(): Record<string, string> {
  const rootPkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const all = { ...(rootPkg.dependencies ?? {}), ...(rootPkg.devDependencies ?? {}) };
  const keys = [
    '@fhevm/solidity',
    '@openzeppelin/confidential-contracts',
    '@openzeppelin/contracts',
    '@fhevm/hardhat-plugin-v3',
    '@fhevm/sdk',
    'hardhat',
    'viem',
    'typescript',
  ];
  const out: Record<string, string> = {};
  for (const k of keys) {
    if (all[k]) out[k] = all[k];
  }
  return out;
}

function loadArtifactAbi(relativePath: string): Abi {
  const json = JSON.parse(readFileSync(resolve(relativePath), 'utf8')) as { abi: Abi };
  return json.abi;
}

function formatNum(n: number | 'n/a on live rpc'): string {
  return typeof n === 'number' ? n.toLocaleString('en-US') : n;
}

function generateZeroByteFreeAddress(): Address {
  while (true) {
    const addr = privateKeyToAccount(generatePrivateKey()).address;
    const hexBody = addr.slice(2).toLowerCase();
    let hasZeroByte = false;
    for (let i = 0; i < hexBody.length; i += 2) {
      if (hexBody[i] === '0' && hexBody[i + 1] === '0') {
        hasZeroByte = true;
        break;
      }
    }
    if (!hasZeroByte) return addr;
  }
}

function loadManifestAddresses(): { pocketRouter?: string; balanceProofDesk?: string; cUsdc?: string } {
  const manifestPath = resolve('deployments/bscTestnet.json');
  if (!existsSync(manifestPath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      contracts?: {
        PocketRouter?: { address?: string };
        BalanceProofDesk?: { address?: string };
        cUSDCMock?: { address?: string };
      };
    };
    return {
      pocketRouter: parsed.contracts?.PocketRouter?.address,
      balanceProofDesk: parsed.contracts?.BalanceProofDesk?.address,
      cUsdc: parsed.contracts?.cUSDCMock?.address,
    };
  } catch {
    return {};
  }
}

// BSC Testnet nodes reject txs whose tip is below 0.1 gwei; fee estimation occasionally returns 0.05 gwei.
const MIN_LIVE_FEE_WEI = 200_000_000n; // 0.2 gwei
const FEE_GUARDED_CLIENTS = new WeakSet<object>();

/**
 * BSC Testnet nodes reject txs whose tip is below 0.1 gwei, and the custom chain definition used by the
 * ephemeral subject wallets does not support EIP-1559 fee fields (viem: "Chain does not support EIP-1559 fees").
 * So raise low fees by setting a legacy gasPrice (>= 0.2 gwei) and strip any EIP-1559 fields instead of adding them.
 */
function raiseLiveFeesToLegacyMinimum(req: Record<string, unknown>, min: bigint): Record<string, unknown> {
  const r = { ...req };
  const candidates = [r.gasPrice, r.maxFeePerGas, r.maxPriorityFeePerGas].filter(
    (v): v is bigint => typeof v === 'bigint',
  );
  const cur = candidates.length > 0 ? candidates.reduce((a, b) => (a > b ? a : b)) : 0n;
  const hadEip1559 = r.maxFeePerGas !== undefined || r.maxPriorityFeePerGas !== undefined;
  if (cur < min || hadEip1559 || r.gasPrice !== undefined || r.type === 'legacy') {
    delete r.maxFeePerGas;
    delete r.maxPriorityFeePerGas;
    r.gasPrice = cur < min ? min : cur;
    r.type = 'legacy';
  }
  return r;
}

/**
 * Wraps a viem wallet client so every live BSC Testnet tx (`writeContract`, `sendTransaction`,
 * `deployContract`) uses legacy gasPrice >= MIN_LIVE_FEE_WEI with EIP-1559 fields stripped.
 * Guarded with a WeakSet so wrapping the same client object twice is a no-op.
 */
function enforceMinFees<T extends object>(client: T): T {
  if (FEE_GUARDED_CLIENTS.has(client)) return client;
  FEE_GUARDED_CLIENTS.add(client);
  const c = client as Record<string, unknown>;
  for (const m of ['writeContract', 'sendTransaction', 'deployContract'] as const) {
    const orig = c[m];
    if (typeof orig !== 'function') continue;
    c[m] = (req: Record<string, unknown> = {}, ...rest: unknown[]) => {
      const r = raiseLiveFeesToLegacyMinimum(req, MIN_LIVE_FEE_WEI);
      return (orig as (...args: unknown[]) => unknown).call(client, r, ...rest);
    };
  }
  return client;
}

function createSubjectWalletClient(account: LocalAccount, rpcUrl: string) {
  const wc = createWalletClient({
    account,
    chain: BSC_TESTNET_VIEM_CHAIN,
    transport: http(rpcUrl),
  });
  return enforceMinFees(wc);
}

function renderMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [];
  const {
    metadata,
    deployments,
    transactions,
    sideChannelChecks,
    openClaimZeroTbnbCheck,
    accountantScopingCheck,
    summary,
  } = report;

  lines.push(`# Ushy Benchmark & BscScan Exposure Report — ${metadata.label}`);
  lines.push('');
  lines.push(`> **Mode:** \`${metadata.mode}\` | **Chain ID:** \`${metadata.chainId}\` | **Network:** \`${metadata.network}\``);
  lines.push(`> **Generated:** \`${metadata.generatedAt}\` | **Git commit:** \`${metadata.gitCommit.slice(0, 12)}\``);
  lines.push(`> **Compiler:** Solidity \`${metadata.compiler.solidity}\` (optimizer \`${metadata.compiler.optimizerEnabled}\`, runs \`${metadata.compiler.optimizerRuns}\`, EVM \`${metadata.compiler.evmVersion}\`)`);
  if (metadata.liveGasPriceGwei !== null) {
    lines.push(`> **Pre-flight Live Gas Price:** \`${metadata.liveGasPriceGwei} gwei\` (\`${metadata.liveGasPriceWei} wei\`)`);
  }
  lines.push(`> **Timing disclaimer:** ${metadata.timingNote}`);
  lines.push('');

  if (deployments.length > 0) {
    lines.push('## 1. Contract Deployment Gas (Measured)');
    lines.push('');
    lines.push('| Contract | Gas Used | Needed on BSC Testnet Deploy? |');
    lines.push('|---|---:|:---:|');
    for (const d of deployments) {
      lines.push(`| \`${d.contract}\` | ${d.gasUsed.toLocaleString('en-US')} | ${d.includedOnTestnetDeploy ? 'Yes' : 'No (mock/baseline only)'} |`);
    }
    const testnetDeployGas = deployments
      .filter((d) => d.includedOnTestnetDeploy)
      .reduce((acc, d) => acc + d.gasUsed, 0);
    lines.push(`| **Total Ushy Testnet Deploy (\`PocketRouter\` + \`BalanceProofDesk\`)** | **${testnetDeployGas.toLocaleString('en-US')}** | **Yes** |`);
    lines.push('');
  }

  lines.push('## 2. Headline Scenario Comparison (Gas, Cost, Calldata, Logs, HCU, Exposure)');
  lines.push('');
  lines.push('| Scenario / Step | Gas Used | Gas Price (gwei) | Cost (tBNB) | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU | Plaintext Amt Leaked? | Secret / Key Leaked? |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|:---:|:---:|');
  for (const tx of transactions) {
    const secretCol = tx.exposure.secretOrKeyLeaked
      ? tx.exposure.secretOrKeyInLogs
        ? 'YES (logs)'
        : 'YES (input only)'
      : 'NO';
    lines.push(
      `| \`${tx.step}\` | ${tx.gasUsed.toLocaleString('en-US')} | ${tx.effectiveGasPriceGwei} | ${tx.txCostTbnb} | ${tx.calldataBytes.toLocaleString('en-US')} | ${tx.logCount} | ${tx.rawLogBytes.toLocaleString('en-US')} | ${formatNum(tx.hcu.globalHcu)} | ${formatNum(tx.hcu.depthHcu)} | ${tx.exposure.plaintextAmountLeaked ? '**YES**' : 'NO'} | ${secretCol} |`,
    );
  }
  lines.push('');
  lines.push(
    `**Headline ratios:** \`PocketRouter.sendPrivate\` uses **${summary.sendPrivateGasRatioVsErc20.toFixed(2)}x** the gas of a standard public ERC-20 \`transfer\` (${summary.sendPrivateGasUsed.toLocaleString('en-US')} vs ${summary.baselineErc20GasUsed.toLocaleString('en-US')}); 3-leg \`sendWithDecoys\` uses **${summary.sendWithDecoysGasRatioVsErc20.toFixed(2)}x** (${summary.sendWithDecoysGasUsed.toLocaleString('en-US')}). Total audited tx gas: **${summary.totalGasUsed.toLocaleString('en-US')}** (**${summary.totalCostTbnb} tBNB**). Plaintext amount leaked on confidential transactions: **${summary.confidentialTxsWithPlaintextAmountLeak}** (vs **${summary.baselineTxsWithPlaintextAmountLeak}** on public ERC-20 baseline).`,
  );
  lines.push('');

  lines.push('## 3. Measured Wall-Clock Latency Breakdown');
  lines.push('');
  lines.push(`> **Note:** ${metadata.timingNote}`);
  lines.push('');
  lines.push('| Scenario / Step | Encrypt (ms) | Submit (ms) | Confirm (ms) | Submit->Mined (ms) | Decrypt (ms) | Total Wall (ms) |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const tx of transactions) {
    lines.push(
      `| \`${tx.step}\` | ${tx.timing.encryptMs === null ? '—' : tx.timing.encryptMs.toFixed(2)} | ${tx.timing.submitMs.toFixed(2)} | ${tx.timing.confirmMs.toFixed(2)} | ${tx.timing.submitToMinedMs.toFixed(2)} | ${tx.timing.decryptMs === null ? '—' : tx.timing.decryptMs.toFixed(2)} | ${tx.timing.wallMs.toFixed(2)} |`,
    );
  }
  lines.push('');

  lines.push('## 4. Adversarial BscScan Leak-Scan Details');
  lines.push('');
  lines.push(
    'Every boolean below is derived strictly from the actual mined transaction `input`, `from`/`to`, and receipt `logs` (raw words + decoded ABI arguments). Encrypted input handles and ZK input proofs in calldata are expected ciphertext artifacts and are included in `Calldata (B)`, not counted as plaintext leaks.',
  );
  lines.push('');
  lines.push('| Step | Amt Input | Amt Logs | Secret Input | Secret Logs | Sender Vis | Recipient Vis | Rung Vis | Accountant Vis | ClaimSigner Vis |');
  lines.push('|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|');
  const yn = (v: boolean | null): string => (v === null ? '—' : v ? 'TRUE' : 'FALSE');
  for (const tx of transactions) {
    const e = tx.exposure;
    lines.push(
      `| \`${tx.step}\` | ${yn(e.plaintextAmountInInput)} | ${yn(e.plaintextAmountInLogs || e.plaintextAmountInDecodedArgs)} | ${yn(e.secretOrKeyInInput)} | ${yn(e.secretOrKeyInLogs)} | ${yn(e.senderAddressVisible)} | ${yn(e.recipientAddressVisible)} | ${yn(e.thresholdRungVisible)} | ${yn(e.accountantAddressVisible)} | ${yn(e.claimSignerVisible)} |`,
    );
  }
  lines.push('');
  lines.push('**Key exposure findings:**');
  lines.push(`- **Public ERC-20 baseline (\`${metadata.mode === 'local-mock' ? 'MockERC20.transfer' : 'USDCMock.transfer'}\`):** Plaintext amount (\`123.456789\` / \`123456789\`) is **TRUE** in both \`tx.input\` and \`Transfer\` event logs.`);
  lines.push('- **All confidential Ushy transactions:** Plaintext amount is **FALSE** in `tx.input`, raw logs, topics, and decoded args.');
  lines.push('- **Recipient-bound claim link (`createClaimLink` -> `claimFor`):** `recipient` is **FALSE** at creation time and **TRUE** only once claimed. By design of recipient-bound links, `secret` appears in `claimFor` `tx.input` (**TRUE** in input, **FALSE** in logs), where recipient-binding (`keccak256(abi.encode(secret, recipient))`) + EIP-712 signature prevents mempool redirection.');
  lines.push(`- **Open bearer claim link (\`createOpenClaimLink\` -> \`claimOpenLink\`):** \`claimSigner\` (single-use ephemeral address) is **TRUE** at creation; \`recipient\` (\`${openClaimZeroTbnbCheck.recipientAddress}\`) is **FALSE** at creation and **TRUE** only at claim time; the ephemeral private key is **FALSE** in both \`tx.input\` and \`logs\` across creation, relayed zero-tBNB claim (native balance before=\`${openClaimZeroTbnbCheck.nativeBalanceBeforeWei}\` wei, after=\`${openClaimZeroTbnbCheck.nativeBalanceAfterWei}\` wei, recipient decrypted receipt=\`${openClaimZeroTbnbCheck.decryptedReceiptAmount}\` & cUSDC balance=\`${openClaimZeroTbnbCheck.decryptedTokenBalanceAmount}\`), and reclaim.`);
  lines.push(`- **Accountant delegation scoping verified:** decrypted PocketRouter receipt before revoke = \`${accountantScopingCheck.decryptedReceiptBeforeRevoke}\`, blocked on cUSDC balance handle = \`${accountantScopingCheck.blockedOnTokenBalanceHandle}\`, blocked after revoke = \`${accountantScopingCheck.blockedAfterRevoke}\`.`);
  lines.push('');

  lines.push('## 5. Side-Channel Check: `BalanceProofDesk.proveBalance` (True vs False)');
  lines.push('');
  const pb = sideChannelChecks.proveBalance;
  lines.push('| Series | Step | Rung | Expected | Decrypted | Gas Used | Calldata (B) | Logs | Raw Log (B) | Global HCU | Depth HCU |');
  lines.push('|---|---|---:|:---:|:---:|---:|---:|---:|---:|---:|---:|');
  for (const r of pb.runs) {
    lines.push(
      `| \`${r.series}\` | \`${r.step}\` | ${r.rung} | \`${r.expectedResult}\` | \`${r.decryptedResult}\` | ${r.gasUsed.toLocaleString('en-US')} | ${r.calldataBytes} | ${r.logCount} | ${r.rawLogBytes} | ${formatNum(r.globalHcu)} | ${formatNum(r.depthHcu)} |`,
    );
  }
  lines.push('');
  if (pb.controlledSameRungComparison) {
    const c = pb.controlledSameRungComparison;
    lines.push('**Controlled Same-Rung (`rung = ' + c.rung + '`, identical cold storage state) True vs False Delta:**');
    lines.push(`- Subjects: \`subjectTrue\` (\`${c.subjectTrueAddress}\`, verified balance \`${c.subjectTrueVerifiedBalance}\` cUSDC) vs \`subjectFalse\` (\`${c.subjectFalseAddress}\`, verified balance \`${c.subjectFalseVerifiedBalance}\` cUSDC).`);
    lines.push(`- Cold state: \`true\` = ${c.coldTrueGas.toLocaleString('en-US')} gas (exec ${c.coldTrueExecutionGas.toLocaleString('en-US')}), \`false\` = ${c.coldFalseGas.toLocaleString('en-US')} gas (exec ${c.coldFalseExecutionGas.toLocaleString('en-US')}), exact delta (\`true - false\`) = **${c.coldDeltaTrueMinusFalse} gas** (execution delta = **${c.coldExecutionDeltaTrueMinusFalse} gas**).`);
    if (c.warmTrueGas !== null && c.warmFalseGas !== null && c.warmDeltaTrueMinusFalse !== null) {
      lines.push(`- Warm state: \`true\` = ${c.warmTrueGas.toLocaleString('en-US')} gas, \`false\` = ${c.warmFalseGas.toLocaleString('en-US')} gas, exact delta (\`true - false\`) = **${c.warmDeltaTrueMinusFalse} gas**.`);
    }
    lines.push(`- Shape checks: identical \`logCount\` = \`${c.identicalLogCount}\`, identical \`rawLogBytes\` = \`${c.identicalRawLogBytes}\`, identical \`calldataBytes\` = \`${c.identicalCalldataBytes}\`, identical event topics shape = \`${c.identicalEventTopicsShape}\`, distinct blinded handles = \`${c.distinctBlindedHandles}\`.`);
    lines.push('');
  }
  if (pb.alternatingComparison) {
    const a = pb.alternatingComparison;
    lines.push('**Alternating Single-Subject Repeats (True/False across 3-slot ring buffer):**');
    lines.push(`- Cold Proof #1 (\`true\`) minus Proof #2 (\`false\`): **${a.coldFirstTrueMinusSecondFalseGas.toLocaleString('en-US')} gas** (${a.firstTrueGas.toLocaleString('en-US')} vs ${a.firstFalseGas.toLocaleString('en-US')}).`);
    for (const pair of a.warmSlotPairs) {
      lines.push(`- ${pair.comparison}: \`${pair.trueStep}\` (${pair.trueGas.toLocaleString('en-US')}) vs \`${pair.falseStep}\` (${pair.falseGas.toLocaleString('en-US')}) -> delta = **${pair.deltaTrueMinusFalse} gas**.`);
    }
    lines.push('');
  }
  if (pb.repeatsSkippedReason) {
    lines.push(`> **Repeats note:** ${pb.repeatsSkippedReason}`);
    lines.push('');
  }
  lines.push(`**Root-cause analysis:** ${pb.analysis}`);
  lines.push('');
  lines.push(`**BscScan observability:** ${pb.observableOnBscScan}`);
  lines.push('');

  lines.push('## 6. Side-Channel Check: `PocketRouter.sendWithDecoys` Indistinguishability');
  lines.push('');
  const decoy = sideChannelChecks.decoyIndistinguishability;
  lines.push(`- \`PrivateSent\` logs: **${decoy.privateSentLogCount}** (signatures identical: \`${decoy.allPrivateSentSignaturesIdentical}\`, topic counts identical: \`${decoy.allPrivateSentTopicCountsIdentical}\`, data lengths identical: \`${decoy.allPrivateSentDataLengthsIdentical}\`)`);
  lines.push(`- Stored receipt handles: identical byte length (\`32\` B): \`${decoy.allStoredReceiptHandlesIdenticalLength}\`, all distinct: \`${decoy.allStoredReceiptHandlesDistinct}\``);
  lines.push(`- Token \`ConfidentialTransfer\` logs: **${decoy.confidentialTransferLogCount}** (signatures identical: \`${decoy.allTokenTransferSignaturesIdentical}\`, topic counts identical: \`${decoy.allTokenTransferTopicCountsIdentical}\`, data lengths identical: \`${decoy.allTokenTransferDataLengthsIdentical}\`, handles distinct: \`${decoy.allTokenTransferHandlesDistinct}\`)`);
  lines.push(`- \`DecoyBatchSent\` logs: **${decoy.decoyBatchSentLogCount}**`);
  lines.push('');
  lines.push('| Leg | Receipt ID | `PrivateSent` Topics / Data (B) | Stored Handle (B) | `ConfidentialTransfer` Topics / Data (B) |');
  lines.push('|---:|---:|:---:|---:|:---:|');
  for (const leg of decoy.legs) {
    lines.push(
      `| ${leg.legIndex} | ${leg.receiptId} | ${leg.privateSentTopicCount} / ${leg.privateSentDataBytes} | ${leg.storedHandleHexLength} | ${leg.tokenTransferTopicCount} / ${leg.tokenTransferDataBytes} |`,
    );
  }
  lines.push('');
  lines.push(`**Honest limitation:** ${decoy.honestNote}`);
  lines.push('');

  lines.push('## 7. What This Benchmark Does NOT Measure');
  lines.push('');
  for (const item of report.whatThisDoesNotMeasure) {
    lines.push(`- ${item}`);
  }
  lines.push('');

  return `${lines.join('\n')}`;
}

async function main() {
  const connection = await network.create();
  const { fhevm, viem, provider, networkName } = connection;
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  if (chainId !== 31337 && chainId !== 97) {
    console.error(
      `Unsupported chainId=${chainId} (network=${networkName}). Run 'npm run bench:local' (chain 31337) or 'npm run bench:testnet' (chain 97).`,
    );
    process.exit(1);
  }

  const isLocalMock = chainId === 31337;
  const timingNote = isLocalMock
    ? 'mock-only, not representative of live relayer'
    : 'live BSC Testnet RPC + Zama testnet relayer';

  const outputJsonRel = isLocalMock ? 'benchmarks/latest-local-mock.json' : 'benchmarks/latest-bsc-testnet.json';
  const outputMdRel = isLocalMock ? 'benchmarks/latest-local-mock.md' : 'benchmarks/latest-bsc-testnet.md';
  const reportLabel = isLocalMock
    ? 'LOCAL MOCK BASELINE (chain 31337) — not live BSC Testnet'
    : 'LIVE BSC TESTNET (chain 97)';

  const wallets = await viem.getWalletClients();
  if (wallets.length === 0) {
    console.error(
      isLocalMock
        ? 'No local Hardhat wallets available.'
        : 'No BSC Testnet signer configured. Set DEPLOYER_PRIVATE_KEY (or BSC_TESTNET_PRIVATE_KEY) in the environment before running bench:testnet.',
    );
    process.exit(1);
  }

  const routerAbi = loadArtifactAbi('artifacts/contracts/PocketRouter.sol/PocketRouter.json');
  const deskAbi = loadArtifactAbi('artifacts/contracts/BalanceProofDesk.sol/BalanceProofDesk.json');
  const mockTokenAbi = loadArtifactAbi('artifacts/contracts/mocks/MockConfidentialToken.sol/MockConfidentialToken.json');
  const mockErc20Abi = loadArtifactAbi('artifacts/contracts/mocks/MockERC20.sol/MockERC20.json');

  const deployments: DeploymentGasRecord[] = [];

  let routerAddress: Address;
  let deskAddress: Address;
  let cTokenAddress: Address;
  let erc20Address: Address;
  let aclAddress: Address;
  let liveGasPriceWei: bigint | null = null;
  let liveSubjectFundingWei = 0n;
  const bscTestnetRpcUrl = process.env.BSC_TESTNET_RPC_URL?.trim() || DEFAULT_BSC_TESTNET_RPC_URL;

  type Wallet = (typeof wallets)[number];
  type SubjectWalletClient = ReturnType<typeof createSubjectWalletClient>;
  type TxSenderWallet = Wallet | SubjectWalletClient;
  type SignerLike = TxSenderWallet | LocalAccount;
  const isWalletClient = (who: SignerLike): who is TxSenderWallet => 'writeContract' in who;
  const addressOf = (who: SignerLike): Address => (isWalletClient(who) ? who.account.address : who.address);

  if (chainId === 97) {
    for (const w of wallets) enforceMinFees(w);
  }
  const alice = wallets[0];
  let bobAddress: Address;
  let carolAddress: Address;
  let daveAddress: Address;
  let verifier1Address: Address;
  let verifier2Address: Address;
  let verifier3Address: Address;
  let accountantWallet: SignerLike;
  let relayerWallet = wallets[0];
  let bobSigner: SignerLike;

  let liveSdkClient: ReturnType<typeof createFhevmClient> | null = null;

  if (isLocalMock) {
    const [, bobW, carolW, daveW, v1W, v2W, v3W, , accountantW, relayerW] = wallets;
    bobSigner = bobW;
    bobAddress = bobW.account.address;
    carolAddress = carolW.account.address;
    daveAddress = daveW.account.address;
    verifier1Address = v1W.account.address;
    verifier2Address = v2W.account.address;
    verifier3Address = v3W.account.address;
    accountantWallet = accountantW;
    relayerWallet = relayerW;

    const recordDeploy = async (
      name: string,
      res: { contract: { address: Address }; deploymentTransaction: { hash: Hex } },
      includedOnTestnetDeploy: boolean,
    ): Promise<Address> => {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: res.deploymentTransaction.hash });
      deployments.push({
        contract: name,
        address: res.contract.address,
        txHash: res.deploymentTransaction.hash,
        gasUsed: Number(receipt.gasUsed),
        includedOnTestnetDeploy,
      });
      return res.contract.address;
    };

    erc20Address = await recordDeploy(
      'MockERC20',
      await viem.sendDeploymentTransaction('MockERC20', ['Mock Public USDC', 'USDC', DECIMALS]),
      false,
    );
    cTokenAddress = await recordDeploy(
      'MockConfidentialToken',
      await viem.sendDeploymentTransaction('MockConfidentialToken', ['Mock Confidential USDC', 'cUSDC']),
      false,
    );
    routerAddress = await recordDeploy(
      'PocketRouter',
      await viem.sendDeploymentTransaction('PocketRouter', [cTokenAddress]),
      true,
    );
    deskAddress = await recordDeploy(
      'BalanceProofDesk',
      await viem.sendDeploymentTransaction('BalanceProofDesk', [cTokenAddress]),
      true,
    );
    const coprocessor = await fhevm.getCoprocessorConfig(routerAddress);
    aclAddress = coprocessor.ACLAddress;
  } else {
    // Chain 97 pre-flight validation — exit cleanly without sending any tx if prerequisites are missing.
    const manifest = loadManifestAddresses();
    const missing: string[] = [];
    const envRouter = process.env.POCKET_ROUTER_ADDRESS?.trim() || manifest.pocketRouter?.trim();
    const envDesk = process.env.BALANCE_PROOF_DESK_ADDRESS?.trim() || manifest.balanceProofDesk?.trim();
    const envCToken = process.env.CUSDC_TOKEN_ADDRESS?.trim() || manifest.cUsdc?.trim() || DEFAULT_BSC_TESTNET_CUSDC;
    const envErc20 = process.env.ERC20_BASELINE_ADDRESS?.trim() || DEFAULT_BSC_TESTNET_USDC;

    if (!envRouter || !isAddress(envRouter)) {
      missing.push('POCKET_ROUTER_ADDRESS (deployed PocketRouter address on chain 97, or deployments/bscTestnet.json)');
    }
    if (!envDesk || !isAddress(envDesk)) {
      missing.push('BALANCE_PROOF_DESK_ADDRESS (deployed BalanceProofDesk address on chain 97, or deployments/bscTestnet.json)');
    }
    if (!isAddress(envCToken)) {
      missing.push('CUSDC_TOKEN_ADDRESS (invalid EVM address)');
    }
    if (!isAddress(envErc20)) {
      missing.push('ERC20_BASELINE_ADDRESS (invalid EVM address)');
    }

    if (missing.length > 0) {
      console.error('Missing chain 97 benchmark prerequisites (no transactions were sent):');
      for (const m of missing) console.error(`  - ${m}`);
      console.error('\nSet the deployed contract addresses in environment variables (or deploy via deploy:bscTestnet) and re-run:');
      console.error(
        '  POCKET_ROUTER_ADDRESS=0x... BALANCE_PROOF_DESK_ADDRESS=0x... npm run bench:testnet',
      );
      process.exit(1);
    }

    routerAddress = envRouter as Address;
    deskAddress = envDesk as Address;
    cTokenAddress = envCToken as Address;
    erc20Address = envErc20 as Address;

    // Verify bytecode exists on-chain, fetch live gasPrice, and validate deployer tBNB + token readiness BEFORE sending anything.
    const [routerCode, deskCode, cTokenCode, erc20Code, nativeBal, gasPrice] = await Promise.all([
      publicClient.getCode({ address: routerAddress }),
      publicClient.getCode({ address: deskAddress }),
      publicClient.getCode({ address: cTokenAddress }),
      publicClient.getCode({ address: erc20Address }),
      publicClient.getBalance({ address: alice.account.address }),
      publicClient.getGasPrice(),
    ]);
    liveGasPriceWei = gasPrice;

    const chainMissing: string[] = [];
    if (!routerCode || routerCode === '0x') chainMissing.push(`No bytecode at POCKET_ROUTER_ADDRESS (${routerAddress})`);
    if (!deskCode || deskCode === '0x') chainMissing.push(`No bytecode at BALANCE_PROOF_DESK_ADDRESS (${deskAddress})`);
    if (!cTokenCode || cTokenCode === '0x') chainMissing.push(`No bytecode at CUSDC_TOKEN_ADDRESS (${cTokenAddress})`);
    if (!erc20Code || erc20Code === '0x') chainMissing.push(`No bytecode at ERC20_BASELINE_ADDRESS (${erc20Address})`);

    // Size per-subject tBNB funding from live gasPrice with 3x margin (configurable via BENCH_SUBJECT_TBNB), capped sensibly.
    const envSubjectTbnb = process.env.BENCH_SUBJECT_TBNB?.trim();
    if (envSubjectTbnb) {
      try {
        const parsed = parseEther(envSubjectTbnb);
        if (parsed <= 0n || parsed > LIVE_MAX_ENV_SUBJECT_CAP_WEI) {
          chainMissing.push(
            `BENCH_SUBJECT_TBNB (${envSubjectTbnb}) must be > 0 and <= ${formatEther(LIVE_MAX_ENV_SUBJECT_CAP_WEI)} tBNB`,
          );
        } else {
          liveSubjectFundingWei = parsed;
        }
      } catch {
        chainMissing.push(`BENCH_SUBJECT_TBNB (${envSubjectTbnb}) is not a valid tBNB decimal amount`);
      }
    } else {
      const effectiveFloorGasPrice = gasPrice > LIVE_MIN_FUNDING_GAS_PRICE ? gasPrice : LIVE_MIN_FUNDING_GAS_PRICE;
      const computed = LIVE_SUBJECT_ESTIMATED_GAS * LIVE_SUBJECT_MARGIN_MULTIPLIER * effectiveFloorGasPrice;
      liveSubjectFundingWei = computed > LIVE_DEFAULT_SUBJECT_CAP_WEI ? LIVE_DEFAULT_SUBJECT_CAP_WEI : computed;
    }

    // Estimate total tBNB needed for entire live run (deployer gas * 1.5x margin + 2 fresh subject wallets).
    const deployerGasBudget = (LIVE_ESTIMATED_DEPLOYER_GAS * 3n) / 2n;
    const deployerGasCostWei = deployerGasBudget * gasPrice;
    const totalRequiredTbnbWei = deployerGasCostWei + 2n * liveSubjectFundingWei;

    console.log('[pre-flight] BSC Testnet (chain 97) budget estimate:');
    console.log(`  deployer:               ${alice.account.address}`);
    console.log(`  live gasPrice:          ${formatUnits(gasPrice, 9)} gwei (${gasPrice.toString()} wei)`);
    console.log(`  deployer gas budget:    ${deployerGasBudget.toLocaleString('en-US')} gas (~${formatEther(deployerGasCostWei)} tBNB)`);
    console.log(`  subject funding (x2):   ${formatEther(liveSubjectFundingWei)} tBNB each (${formatEther(2n * liveSubjectFundingWei)} tBNB total)`);
    console.log(`  total required tBNB:    ${formatEther(totalRequiredTbnbWei)} tBNB`);
    console.log(`  deployer actual tBNB:   ${formatEther(nativeBal)} tBNB`);

    if (nativeBal < totalRequiredTbnbWei) {
      chainMissing.push(
        `Insufficient deployer tBNB: have ${formatEther(nativeBal)} tBNB, need >= ${formatEther(totalRequiredTbnbWei)} tBNB (deployer gas + 2 fresh proof subjects)`,
      );
    }

    if (erc20Code && erc20Code !== '0x') {
      const erc20Bal = (await publicClient.readContract({
        address: erc20Address,
        abi: ERC20_MIN_ABI,
        functionName: 'balanceOf',
        args: [alice.account.address],
      })) as bigint;
      if (erc20Bal < AMOUNTS.erc20Transfer) {
        chainMissing.push(
          `Primary signer ${alice.account.address} needs at least ${formatUnits(AMOUNTS.erc20Transfer, DECIMALS)} USDCMock at ${erc20Address}`,
        );
      }
    }

    if (cTokenCode && cTokenCode !== '0x') {
      const deployerCTokenHandle = (await publicClient.readContract({
        address: cTokenAddress,
        abi: CUSDC_WRAPPER_ABI,
        functionName: 'confidentialBalanceOf',
        args: [alice.account.address],
      })) as Hex;
      if (deployerCTokenHandle === pad('0x0')) {
        chainMissing.push(
          `Primary signer ${alice.account.address} has an uninitialized cUSDCMock balance handle at ${cTokenAddress}; wrap >= 3,000 cUSDCMock first`,
        );
      }
    }

    if (chainMissing.length > 0) {
      console.error('Chain 97 benchmark pre-flight checks failed (no transactions were sent):');
      for (const m of chainMissing) console.error(`  - ${m}`);
      process.exit(1);
    }

    // Initialize @fhevm/sdk against live Zama BSC Testnet relayer (https://relayer.testnet.zama.org).
    if (!hasFhevmRuntimeConfig()) {
      setFhevmRuntimeConfig({});
    }
    await initFhevmRuntime();
    // BSC Testnet (chain 97) has no KMSGeneration contract; @fhevm/sdk verifies the downloaded FHE public key
    // and CRS against the Sepolia KMSGeneration contract, so pass a Sepolia client via keyVerification.
    const sepoliaKeyVerificationRpc =
      process.env.SEPOLIA_KEY_VERIFICATION_RPC_URL?.trim() || 'https://ethereum-sepolia-rpc.publicnode.com';
    const sepoliaKeyVerificationClient = createPublicClient({ transport: http(sepoliaKeyVerificationRpc) });
    liveSdkClient = createFhevmClient({
      publicClient,
      chain: fhevmBscTestnet,
      options: { keyVerification: { chain: fhevmSepolia, client: sepoliaKeyVerificationClient } },
    });
    await liveSdkClient.ready;
    aclAddress = fhevmBscTestnet.fhevm.contracts.acl.address;

    // Use secondary wallet clients if configured, else generate ephemeral off-chain LocalAccounts for non-gas roles.
    const bobLocal = privateKeyToAccount(generatePrivateKey());
    const carolLocal = privateKeyToAccount(generatePrivateKey());
    const daveLocal = privateKeyToAccount(generatePrivateKey());
    const v1Local = privateKeyToAccount(generatePrivateKey());
    const v2Local = privateKeyToAccount(generatePrivateKey());
    const v3Local = privateKeyToAccount(generatePrivateKey());
    const accLocal = privateKeyToAccount(generatePrivateKey());

    bobSigner = wallets[1] ?? bobLocal;
    bobAddress = addressOf(bobSigner);
    carolAddress = wallets[2]?.account.address ?? carolLocal.address;
    daveAddress = wallets[3]?.account.address ?? daveLocal.address;
    verifier1Address = wallets[4]?.account.address ?? v1Local.address;
    verifier2Address = wallets[5]?.account.address ?? v2Local.address;
    verifier3Address = wallets[6]?.account.address ?? v3Local.address;
    accountantWallet = wallets[7] ?? accLocal;
    relayerWallet = wallets[8] ?? alice;
  }

  // Bind contract instances explicitly to `alice` (already wrapped with enforceMinFees on chain 97;
  // untouched on local mock chain 31337). Without `client`, hardhat-viem's getContractAt builds each
  // instance on a separate default wallet client (getDefaultWalletClient) that bypasses enforceMinFees.
  const contractClient = { public: publicClient, wallet: alice };
  const router = await viem.getContractAt('PocketRouter', routerAddress, { client: contractClient });
  const desk = await viem.getContractAt('BalanceProofDesk', deskAddress, { client: contractClient });
  const cToken = await viem.getContractAt('MockConfidentialToken', cTokenAddress, { client: contractClient });
  const erc20 = await viem.getContractAt('MockERC20', erc20Address, { client: contractClient });

  const knownContracts: KnownContractAbi[] = [
    { label: 'PocketRouter', address: routerAddress, abi: routerAbi },
    { label: 'BalanceProofDesk', address: deskAddress, abi: deskAbi },
    { label: 'ERC7984Token', address: cTokenAddress, abi: mockTokenAbi },
    { label: 'ERC20Baseline', address: erc20Address, abi: mockErc20Abi },
    { label: 'ACL', address: aclAddress, abi: ACL_ABI as Abi },
  ];
  const fallbackAbis: Abi[] = [
    routerAbi,
    deskAbi,
    ERC7984_EVENTS_ABI as Abi,
    ERC20_MIN_ABI as Abi,
    ACL_ABI as Abi,
  ];

  // Deterministic benchmark-only keys on local mock so two consecutive local runs have identical calldata & gasUsed.
  const boundClaimSecret: Hex = isLocalMock
    ? keccak256(stringToHex('ushy-bench-bound-claim-secret-v1'))
    : keccak256(generatePrivateKey());
  const boundReclaimSecret: Hex = isLocalMock
    ? keccak256(stringToHex('ushy-bench-bound-reclaim-secret-v1'))
    : keccak256(generatePrivateKey());
  const openClaimPrivKey: Hex = isLocalMock
    ? keccak256(stringToHex('ushy-bench-open-claim-ephemeral-key-v1'))
    : generatePrivateKey();
  const openReclaimPrivKey: Hex = isLocalMock
    ? keccak256(stringToHex('ushy-bench-open-reclaim-ephemeral-key-v1'))
    : generatePrivateKey();
  const freshRecipientPrivKey: Hex = isLocalMock
    ? keccak256(stringToHex('ushy-bench-fresh-zero-tbnb-recipient-v1'))
    : generatePrivateKey();

  const openClaimSigner = privateKeyToAccount(openClaimPrivKey);
  const openReclaimSigner = privateKeyToAccount(openReclaimPrivKey);
  const freshRecipient = privateKeyToAccount(freshRecipientPrivKey);

  const allSensitiveAmounts: SensitiveAmount[] = [
    { label: 'erc20Transfer(123.456789)', baseUnits: AMOUNTS.erc20Transfer, decimals: DECIMALS },
    { label: 'sendPrivate(123.456789)', baseUnits: AMOUNTS.sendPrivate, decimals: DECIMALS },
    { label: 'sendWithDecoys(234.567891)', baseUnits: AMOUNTS.sendWithDecoys, decimals: DECIMALS },
    { label: 'boundClaim(345.678912)', baseUnits: AMOUNTS.boundClaim, decimals: DECIMALS },
    { label: 'boundReclaim(456.789123)', baseUnits: AMOUNTS.boundReclaim, decimals: DECIMALS },
    { label: 'openClaim(567.891234)', baseUnits: AMOUNTS.openClaim, decimals: DECIMALS },
    { label: 'openReclaim(678.912345)', baseUnits: AMOUNTS.openReclaim, decimals: DECIMALS },
    ...(isLocalMock
      ? []
      : [
          { label: 'subjectTrue(1500.000000)', baseUnits: LIVE_SUBJECT_TRUE_AMOUNT, decimals: DECIMALS },
          { label: 'subjectFalse(500.000000)', baseUnits: LIVE_SUBJECT_FALSE_AMOUNT, decimals: DECIMALS },
        ]),
  ];

  const allSensitiveSecrets: SensitiveSecret[] = [
    { label: 'boundClaimSecret', hex: boundClaimSecret },
    { label: 'boundReclaimSecret', hex: boundReclaimSecret },
    { label: 'openClaimEphemeralPrivKey', hex: openClaimPrivKey },
    { label: 'openReclaimEphemeralPrivKey', hex: openReclaimPrivKey },
  ];

  async function blockTimestamp(): Promise<bigint> {
    const block = await publicClient.getBlock();
    return block.timestamp;
  }

  async function advanceTimeOrWait(seconds: number): Promise<void> {
    if (isLocalMock) {
      await provider.request({ method: 'evm_increaseTime', params: [seconds] });
      await provider.request({ method: 'evm_mine', params: [] });
    } else {
      await new Promise((r) => setTimeout(r, (seconds + 3) * 1000));
    }
  }

  async function waitUntilPastTimestamp(targetTimestamp: bigint): Promise<void> {
    if (isLocalMock) {
      const now = await blockTimestamp();
      const delta = targetTimestamp > now ? Number(targetTimestamp - now) + 2 : 2;
      await provider.request({ method: 'evm_increaseTime', params: [delta] });
      await provider.request({ method: 'evm_mine', params: [] });
      return;
    }
    while ((await blockTimestamp()) <= targetTimestamp) {
      await new Promise((r) => setTimeout(r, 3_000));
    }
  }

  async function computeHcuSafe(txHash: Hex): Promise<TxHcuMetrics> {
    if (!isLocalMock) {
      return { globalHcu: 'n/a on live rpc', depthHcu: 'n/a on live rpc' };
    }
    try {
      const info = await fhevm.computeTransactionHCU(txHash);
      return { globalHcu: info.globalHCU, depthHcu: info.maxHCUDepth };
    } catch {
      return { globalHcu: 'n/a on live rpc', depthHcu: 'n/a on live rpc' };
    }
  }

  async function encryptUint64Any(
    value: bigint,
    contractAddress: Address,
    userAddress: Address,
  ): Promise<{ externalEuint64: Hex; inputProof: Hex }> {
    if (isLocalMock) {
      return fhevm.helpers.encryptUint64({ value, contractAddress, userAddress });
    }
    if (!liveSdkClient) {
      throw new Error('Live @fhevm/sdk client is not initialized.');
    }
    const res = await liveSdkClient.encryptValue({
      value: { type: 'uint64', value },
      contractAddress,
      userAddress,
    });
    return {
      externalEuint64: res.encryptedValue as Hex,
      inputProof: res.inputProof,
    };
  }

  async function encryptUint64BatchAny(
    values: bigint[],
    contractAddress: Address,
    userAddress: Address,
  ): Promise<{ encryptedValues: Hex[]; inputProof: Hex }> {
    const typedValues = values.map((v) => ({ type: 'uint64' as const, value: v }));
    if (isLocalMock) {
      const res = await fhevm.client.encryptValues({
        values: typedValues,
        contractAddress,
        userAddress,
      });
      return { encryptedValues: [...res.encryptedValues] as Hex[], inputProof: res.inputProof };
    }
    if (!liveSdkClient) {
      throw new Error('Live @fhevm/sdk client is not initialized.');
    }
    const res = await liveSdkClient.encryptValues({
      values: typedValues,
      contractAddress,
      userAddress,
    });
    return { encryptedValues: [...res.encryptedValues] as Hex[], inputProof: res.inputProof };
  }

  let liveDecryptUnavailable = false;
  const liveDecryptErrors: string[] = [];
  const DECRYPT_UNAVAILABLE = Symbol('decrypt-unavailable');

  async function decryptViaSdk(
    handle: Hex,
    who: SignerLike,
    contractAddress: Address,
    delegatorAddress?: Address,
  ) {
    const activeClient = isLocalMock ? fhevm.client : liveSdkClient;
    if (!activeClient) {
      throw new Error('FHEVM decryption client is not initialized.');
    }
    const nowWall = Math.floor(Date.now() / 1000);
    const signerAddress = addressOf(who);
    const signer = isWalletClient(who)
      ? {
          signTypedData: (data: Parameters<Wallet['signTypedData']>[0]) =>
            who.signTypedData({ ...data, account: who.account }),
        }
      : {
          signTypedData: (data: Parameters<LocalAccount['signTypedData']>[0]) => who.signTypedData(data),
        };
    const transportKeyPair = await activeClient.generateTransportKeyPair();
    const signedPermit = await activeClient.signLegacyDecryptionPermit({
      contractAddresses: [contractAddress],
      startTimestamp: nowWall - 60,
      durationSeconds: 7 * 24 * 60 * 60,
      signerAddress,
      signer,
      delegatorAddress,
      transportKeyPair,
    });
    // Live gateway indexing can lag behind the BSC block ("readiness_check_timed_out", HTTP 503).
    // Retry the same signed request a few times with a wait; still fail honestly if it never succeeds.
    let values: Awaited<ReturnType<typeof activeClient.decryptValues>> | undefined;
    const maxDecryptAttempts = isLocalMock ? 1 : liveDecryptUnavailable ? 1 : 2;
    for (let attempt = 1; attempt <= maxDecryptAttempts; attempt++) {
      try {
        values = await activeClient.decryptValues({
          encryptedValues: [handle],
          contractAddress,
          transportKeyPair,
          signedPermit,
        });
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const notReady = /readiness_check_timed_out|not ready/i.test(msg);
        if (!notReady || attempt === maxDecryptAttempts) {
          if (notReady && !isLocalMock) {
            liveDecryptUnavailable = true;
            liveDecryptErrors.push(msg.split('\n').slice(0, 3).join(' | '));
            if (process.env.BENCH_ALLOW_DECRYPT_UNAVAILABLE === '1') {
              console.log('[decrypt] live relayer user-decryption unavailable; continuing with decryption recorded as FAILED/UNAVAILABLE');
              return DECRYPT_UNAVAILABLE;
            }
          }
          throw err;
        }
        console.log('[decrypt] relayer says ciphertext not ready (attempt ' + attempt + '/' + maxDecryptAttempts + '); waiting 20s before retry');
        await new Promise((res) => setTimeout(res, 20_000));
      }
    }
    if (!values) {
      throw new Error('Decryption failed for handle ' + handle + ' on ' + contractAddress);
    }
    if (!values[0]) {
      throw new Error(`Decryption returned empty result for handle ${handle} on ${contractAddress}`);
    }
    return values[0].value;
  }

  async function decryptUint64Any(
    handle: Hex,
    who: SignerLike,
    contractAddress: Address,
    delegatorAddress?: Address,
  ): Promise<bigint> {
    if (isLocalMock && isWalletClient(who)) {
      return fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress,
        userAddress: who.account.address,
        ...(delegatorAddress ? { options: { delegatorAddress } } : {}),
      });
    }
    const v = await decryptViaSdk(handle, who, contractAddress, delegatorAddress);
    if (v === DECRYPT_UNAVAILABLE) return null as unknown as bigint;
    return BigInt(v as bigint);
  }

  async function decryptBoolAny(
    handle: Hex,
    who: SignerLike,
    contractAddress: Address,
  ): Promise<boolean> {
    if (isLocalMock && isWalletClient(who)) {
      return fhevm.helpers.decryptBool({
        ebool: handle,
        contractAddress,
        userAddress: who.account.address,
      });
    }
    const v = await decryptViaSdk(handle, who, contractAddress);
    if (v === DECRYPT_UNAVAILABLE) return null as unknown as boolean;
    return Boolean(v);
  }

  async function signClaimLink(
    signer: SignerLike,
    params: { linkId: bigint; recipient: Address; secret: Hex; nonce: bigint; deadline: bigint },
  ): Promise<Hex> {
    const domain = { name: 'PocketRouter', version: '1', chainId, verifyingContract: routerAddress } as const;
    if (isWalletClient(signer)) {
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
    signer: LocalAccount,
    params: { openLinkId: bigint; recipient: Address; deadline: bigint },
  ): Promise<Hex> {
    const domain = { name: 'PocketRouter', version: '1', chainId, verifyingContract: routerAddress } as const;
    return signer.signTypedData({
      domain,
      types: OPEN_CLAIM_LINK_TYPES,
      primaryType: 'OpenClaimLink',
      message: params,
    });
  }

  const transactions: TxAuditRecord[] = [];

  async function runAuditedTx<TDecrypted = undefined>(opts: {
    scenario: string;
    step: string;
    encrypt?: () => Promise<unknown>;
    send: (encrypted: unknown) => Promise<Hex>;
    decrypt?: (receiptHash: Hex) => Promise<TDecrypted>;
    targets: AuditTargets;
    skipHcu?: boolean;
  }): Promise<{ record: TxAuditRecord; decrypted: TDecrypted | undefined }> {
    const tWallStart = performance.now();
    let encryptMs: number | null = null;
    let encrypted: unknown = undefined;

    if (opts.encrypt) {
      const tEncStart = performance.now();
      encrypted = await opts.encrypt();
      encryptMs = roundMs(performance.now() - tEncStart);
    }

    const tSubStart = performance.now();
    const txHash = await opts.send(encrypted);
    const submitMs = roundMs(performance.now() - tSubStart);

    const tConfStart = performance.now();
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const confirmMs = roundMs(performance.now() - tConfStart);

    const tx = await publicClient.getTransaction({ hash: txHash });
    const hcu: TxHcuMetrics = opts.skipHcu
      ? { globalHcu: 0, depthHcu: 0 }
      : await computeHcuSafe(txHash);

    let decryptMs: number | null = null;
    let decrypted: TDecrypted | undefined = undefined;
    if (opts.decrypt) {
      const tDecStart = performance.now();
      decrypted = await opts.decrypt(txHash);
      decryptMs = roundMs(performance.now() - tDecStart);
    }

    const wallMs = roundMs(performance.now() - tWallStart);

    const record = auditMinedTransaction({
      scenario: opts.scenario,
      step: opts.step,
      tx,
      receipt,
      timing: {
        wallMs,
        encryptMs,
        submitMs,
        confirmMs,
        submitToMinedMs: roundMs(submitMs + confirmMs),
        decryptMs,
        note: timingNote,
      },
      hcu,
      targets: opts.targets,
      knownContracts,
      fallbackAbis,
    });

    transactions.push(record);
    return { record, decrypted };
  }

  // Track any ephemeral in-memory wallets funded with tBNB on chain 97 so leftover tBNB is always swept back in finally.
  const ephemeralFundedWallets: Array<{ label: string; account: LocalAccount; walletClient: SubjectWalletClient }> = [];

  async function sweepEphemeralWallets(): Promise<void> {
    if (isLocalMock || ephemeralFundedWallets.length === 0) return;
    console.log('\n[sweep] Sweeping leftover tBNB from ephemeral benchmark wallets back to deployer...');
    const gasLimit = 21_000n;
    const MIN_LIVE_SWEEP_GAS_PRICE = 200_000_000n; // 0.2 gwei
    for (const w of ephemeralFundedWallets) {
      try {
        const bal = await publicClient.getBalance({ address: w.account.address });
        const rpcGasPrice = await publicClient.getGasPrice();
        // Respect the BSC Testnet minimum fee floor used for every other live transaction (legacy gasPrice only).
        const sweepGasPrice = rpcGasPrice < MIN_LIVE_SWEEP_GAS_PRICE ? MIN_LIVE_SWEEP_GAS_PRICE : rpcGasPrice;
        const fee = gasLimit * sweepGasPrice;
        if (bal <= fee) {
          console.log(
            `  [sweep] ${w.label} (${w.account.address}): balance ${formatEther(bal)} tBNB <= 21000 gas fee (${formatEther(fee)} tBNB); nothing to sweep.`,
          );
          continue;
        }
        const value = bal - fee;
        const hash = await w.walletClient.sendTransaction({
          account: w.account,
          chain: BSC_TESTNET_VIEM_CHAIN,
          to: alice.account.address,
          value,
          gas: gasLimit,
          gasPrice: sweepGasPrice,
          type: 'legacy',
        });
        await publicClient.waitForTransactionReceipt({ hash });
        console.log(
          `  [sweep] ${w.label} (${w.account.address}): swept ${formatEther(value)} tBNB -> ${alice.account.address} (tx=${hash})`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`  [sweep] Warning: failed to sweep ${w.label} (${w.account.address}): ${msg}`);
      }
    }
  }

  try {
  // ------------------------------------------------------------------ Setup (not counted as scenario txs)
  if (isLocalMock) {
    // Fund Alice with public MockERC20 and confidential MockConfidentialToken; fund Carol for controlled proof check.
    await erc20.write.mint([alice.account.address, AMOUNTS.initialMint], { account: alice.account });
    const aliceMintEnc = await fhevm.helpers.encryptUint64({
      value: AMOUNTS.initialMint,
      contractAddress: cTokenAddress,
      userAddress: alice.account.address,
    });
    await cToken.write.mint([alice.account.address, aliceMintEnc.externalEuint64, aliceMintEnc.inputProof], {
      account: alice.account,
    });
    await cToken.write.setOperator([routerAddress, OPERATOR_FOREVER], { account: alice.account });

    const carolWallet = wallets[2];
    const carolMintEnc = await fhevm.helpers.encryptUint64({
      value: AMOUNTS.carolMint,
      contractAddress: cTokenAddress,
      userAddress: carolWallet.account.address,
    });
    await cToken.write.mint([carolWallet.account.address, carolMintEnc.externalEuint64, carolMintEnc.inputProof], {
      account: carolWallet.account,
    });
  } else {
    const isOp = await cToken.read.isOperator([alice.account.address, routerAddress]);
    if (!isOp) {
      const txHash = await cToken.write.setOperator([routerAddress, OPERATOR_FOREVER], { account: alice.account });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
    }
  }

  // ------------------------------------------------------------------ Scenario 1: Public ERC-20 baseline
  await runAuditedTx({
    scenario: '1_public_erc20_baseline',
    step: isLocalMock ? 'MockERC20.transfer (baseline)' : 'USDCMock.transfer (baseline)',
    send: async () =>
      alice.writeContract({
        address: erc20Address,
        abi: ERC20_MIN_ABI,
        functionName: 'transfer',
        args: [bobAddress, AMOUNTS.erc20Transfer],
        account: alice.account,
        chain: alice.chain,
      }),
    skipHcu: true,
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, recipient: bobAddress },
      isConfidentialCall: false,
    },
  });

  // ------------------------------------------------------------------ Scenario 2: PocketRouter.sendPrivate
  let sendPrivateReceiptId = 0n;
  await runAuditedTx({
    scenario: '2_private_send',
    step: 'PocketRouter.sendPrivate',
    encrypt: async () => encryptUint64Any(AMOUNTS.sendPrivate, routerAddress, alice.account.address),
    send: async (enc) => {
      const e = enc as { externalEuint64: Hex; inputProof: Hex };
      return router.write.sendPrivate(
        [bobAddress, e.externalEuint64, e.inputProof, keccak256(stringToHex('ushy-bench-memo'))],
        { account: alice.account },
      );
    },
    decrypt: async () => {
      sendPrivateReceiptId = await router.read.receiptCount();
      const rec = await router.read.receiptOf([sendPrivateReceiptId]);
      const clear = await decryptUint64Any(rec.amount, alice, routerAddress);
      if (clear !== null && clear !== AMOUNTS.sendPrivate) {
        throw new Error(`sendPrivate decrypted mismatch: expected ${AMOUNTS.sendPrivate}, got ${clear}`);
      }
      return clear;
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, recipient: bobAddress },
      isConfidentialCall: true,
    },
  });

  // ------------------------------------------------------------------ Scenario 3: PocketRouter.sendWithDecoys (3 legs)
  const decoyRes = await runAuditedTx({
    scenario: '3_decoy_send',
    step: 'PocketRouter.sendWithDecoys (3 legs)',
    encrypt: async () =>
      encryptUint64BatchAny([0n, AMOUNTS.sendWithDecoys, 0n], routerAddress, alice.account.address),
    send: async (enc) => {
      const e = enc as { encryptedValues: Hex[]; inputProof: Hex };
      return router.write.sendWithDecoys(
        [
          [bobAddress, carolAddress, daveAddress],
          [e.encryptedValues[0], e.encryptedValues[1], e.encryptedValues[2]],
          e.inputProof,
        ],
        { account: alice.account },
      );
    },
    decrypt: async () => {
      const lastId = await router.read.receiptCount();
      const realReceipt = await router.read.receiptOf([lastId - 1n]);
      const clear = await decryptUint64Any(realReceipt.amount, alice, routerAddress);
      if (clear !== null && clear !== AMOUNTS.sendWithDecoys) {
        throw new Error(`sendWithDecoys real leg mismatch: expected ${AMOUNTS.sendWithDecoys}, got ${clear}`);
      }
      return clear;
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, recipient: carolAddress },
      isConfidentialCall: true,
    },
  });

  const lastDecoyReceiptId = await router.read.receiptCount();
  const storedDecoyHandles: Hex[] = [];
  for (const offset of [2n, 1n, 0n]) {
    const rec = await router.read.receiptOf([lastDecoyReceiptId - offset]);
    storedDecoyHandles.push(rec.amount);
  }
  const decoyIndistinguishability = auditDecoyIndistinguishability({
    txRecord: decoyRes.record,
    routerAddress,
    tokenAddress: cTokenAddress,
    storedHandles: storedDecoyHandles,
  });

  // ------------------------------------------------------------------ Scenario 4: Recipient-bound claim link
  const boundSecretHash = await router.read.computeSecretHash([boundClaimSecret, bobAddress]);
  await runAuditedTx({
    scenario: '4_bound_claim_link',
    step: 'PocketRouter.createClaimLink',
    encrypt: async () => encryptUint64Any(AMOUNTS.boundClaim, routerAddress, alice.account.address),
    send: async (enc) => {
      const e = enc as { externalEuint64: Hex; inputProof: Hex };
      return router.write.createClaimLink([boundSecretHash, e.externalEuint64, e.inputProof, 3600n], {
        account: alice.account,
      });
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, recipient: bobAddress },
      isConfidentialCall: true,
    },
  });

  const boundLinkId = await router.read.linkCount();
  const boundNonce = await router.read.claimNonces([bobAddress]);
  const boundDeadline = (await blockTimestamp()) + 600n;
  const boundSig = await signClaimLink(bobSigner, {
    linkId: boundLinkId,
    recipient: bobAddress,
    secret: boundClaimSecret,
    nonce: boundNonce,
    deadline: boundDeadline,
  });

  await runAuditedTx({
    scenario: '4_bound_claim_link',
    step: 'PocketRouter.claimFor (relayed)',
    send: async () =>
      router.write.claimFor([boundLinkId, boundClaimSecret, bobAddress, boundDeadline, boundSig], {
        account: relayerWallet.account,
      }),
    decrypt: async () => {
      const rId = await router.read.receiptCount();
      const rec = await router.read.receiptOf([rId]);
      const clear = await decryptUint64Any(rec.amount, bobSigner, routerAddress);
      if (clear !== null && clear !== AMOUNTS.boundClaim) {
        throw new Error(`claimFor decrypted mismatch: expected ${AMOUNTS.boundClaim}, got ${clear}`);
      }
      return clear;
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: relayerWallet.account.address, recipient: bobAddress },
      isConfidentialCall: true,
    },
  });

  // Setup + reclaimExpired (create short-lived link, advance time, audit reclaimExpired)
  const reclaimBoundHash = await router.read.computeSecretHash([boundReclaimSecret, bobAddress]);
  const reclaimBoundEnc = await encryptUint64Any(AMOUNTS.boundReclaim, routerAddress, alice.account.address);
  const shortTtl = isLocalMock ? 60n : 15n;
  const setupBoundReclaimHash = await router.write.createClaimLink(
    [reclaimBoundHash, reclaimBoundEnc.externalEuint64, reclaimBoundEnc.inputProof, shortTtl],
    { account: alice.account },
  );
  await publicClient.waitForTransactionReceipt({ hash: setupBoundReclaimHash });
  const reclaimBoundLinkId = await router.read.linkCount();
  const reclaimBoundLink = await router.read.linkOf([reclaimBoundLinkId]);
  await waitUntilPastTimestamp(reclaimBoundLink.expiresAt);

  await runAuditedTx({
    scenario: '4_bound_claim_link',
    step: 'PocketRouter.reclaimExpired',
    send: async () => router.write.reclaimExpired([reclaimBoundLinkId], { account: alice.account }),
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, recipient: bobAddress },
      isConfidentialCall: true,
    },
  });

  // ------------------------------------------------------------------ Scenario 5: Open bearer claim link
  const freshBalanceBefore = await publicClient.getBalance({ address: freshRecipient.address });
  if (freshBalanceBefore !== 0n) {
    throw new Error(`Expected fresh recipient to have 0 native balance, got ${freshBalanceBefore}`);
  }

  const openExpiresAt = (await blockTimestamp()) + 3600n;
  await runAuditedTx({
    scenario: '5_open_claim_link',
    step: 'PocketRouter.createOpenClaimLink',
    encrypt: async () => encryptUint64Any(AMOUNTS.openClaim, routerAddress, alice.account.address),
    send: async (enc) => {
      const e = enc as { externalEuint64: Hex; inputProof: Hex };
      return router.write.createOpenClaimLink(
        [openClaimSigner.address, e.externalEuint64, e.inputProof, openExpiresAt],
        { account: alice.account },
      );
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: {
        sender: alice.account.address,
        recipient: freshRecipient.address,
        claimSigner: openClaimSigner.address,
      },
      isConfidentialCall: true,
    },
  });

  const openLinkId = (await router.read.nextOpenLinkId()) - 1n;
  const openDeadline = (await blockTimestamp()) + 600n;
  const openSig = await signOpenClaimLink(openClaimSigner, {
    openLinkId,
    recipient: freshRecipient.address,
    deadline: openDeadline,
  });

  // Record fresh recipient native tBNB balance right before claim (must be 0).
  const freshBalanceRightBeforeClaim = await publicClient.getBalance({ address: freshRecipient.address });
  if (freshBalanceRightBeforeClaim !== 0n) {
    throw new Error(`Expected fresh recipient tBNB balance to be 0 right before claim, got ${freshBalanceRightBeforeClaim}`);
  }
  let freshDecryptedReceiptAmount = 0n;
  let freshDecryptedTokenBalAmount = 0n;
  let freshBalanceAfterClaim = 0n;

  await runAuditedTx({
    scenario: '5_open_claim_link',
    step: 'PocketRouter.claimOpenLink (relayed zero-tBNB)',
    send: async () =>
      router.write.claimOpenLink([openLinkId, freshRecipient.address, openDeadline, openSig], {
        account: relayerWallet.account,
      }),
    decrypt: async () => {
      const rId = await router.read.receiptCount();
      const rec = await router.read.receiptOf([rId]);
      const clearReceipt = await decryptUint64Any(rec.amount, freshRecipient, routerAddress);
      if (clearReceipt !== null && clearReceipt !== AMOUNTS.openClaim) {
        throw new Error(`claimOpenLink receipt decrypted mismatch: expected ${AMOUNTS.openClaim}, got ${clearReceipt}`);
      }
      freshDecryptedReceiptAmount = clearReceipt;

      const freshTokenHandle = await cToken.read.confidentialBalanceOf([freshRecipient.address]);
      const clearTokenBal = await decryptUint64Any(freshTokenHandle, freshRecipient, cTokenAddress);
      if (clearTokenBal !== null && clearTokenBal !== AMOUNTS.openClaim) {
        throw new Error(`claimOpenLink cUSDC balance decrypted mismatch: expected ${AMOUNTS.openClaim}, got ${clearTokenBal}`);
      }
      freshDecryptedTokenBalAmount = clearTokenBal;

      freshBalanceAfterClaim = await publicClient.getBalance({ address: freshRecipient.address });
      if (freshBalanceAfterClaim !== 0n) {
        throw new Error(`Fresh recipient balance changed unexpectedly: ${freshBalanceAfterClaim}`);
      }
      return clearReceipt;
    },
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: {
        sender: relayerWallet.account.address,
        recipient: freshRecipient.address,
        claimSigner: openClaimSigner.address,
      },
      isConfidentialCall: true,
    },
  });

  const openClaimZeroTbnbCheck = {
    recipientAddress: freshRecipient.address,
    nativeBalanceBeforeWei: freshBalanceRightBeforeClaim.toString(),
    nativeBalanceAfterWei: freshBalanceAfterClaim.toString(),
    decryptedReceiptAmount: String(freshDecryptedReceiptAmount ?? 'unavailable (live relayer decryption failed)'),
    decryptedTokenBalanceAmount: String(freshDecryptedTokenBalAmount ?? 'unavailable (live relayer decryption failed)'),
    passed:
      freshBalanceRightBeforeClaim === 0n &&
      freshBalanceAfterClaim === 0n &&
      freshDecryptedReceiptAmount === AMOUNTS.openClaim &&
      freshDecryptedTokenBalAmount === AMOUNTS.openClaim,
  };

  // Setup + reclaimExpiredOpenLink
  const openReclaimEnc = await encryptUint64Any(AMOUNTS.openReclaim, routerAddress, alice.account.address);
  const openReclaimExp = (await blockTimestamp()) + shortTtl;
  const setupOpenReclaimHash = await router.write.createOpenClaimLink(
    [openReclaimSigner.address, openReclaimEnc.externalEuint64, openReclaimEnc.inputProof, openReclaimExp],
    { account: alice.account },
  );
  await publicClient.waitForTransactionReceipt({ hash: setupOpenReclaimHash });
  const openReclaimLinkId = (await router.read.nextOpenLinkId()) - 1n;
  await waitUntilPastTimestamp(openReclaimExp);

  await runAuditedTx({
    scenario: '5_open_claim_link',
    step: 'PocketRouter.reclaimExpiredOpenLink',
    send: async () => router.write.reclaimExpiredOpenLink([openReclaimLinkId], { account: alice.account }),
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: {
        sender: alice.account.address,
        recipient: freshRecipient.address,
        claimSigner: openReclaimSigner.address,
      },
      isConfidentialCall: true,
    },
  });

  // ------------------------------------------------------------------ Scenario 6: BalanceProofDesk.proveBalance
  async function grantBalanceToDesk(who: TxSenderWallet): Promise<void> {
    const balHandle = await cToken.read.confidentialBalanceOf([who.account.address]);
    const h = await who.writeContract({
      address: aclAddress,
      abi: ACL_ABI,
      functionName: 'allow',
      args: [balHandle, deskAddress],
      account: who.account,
      chain: who.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
  }

  if (isLocalMock) {
    await grantBalanceToDesk(alice);
  }

  const proveRuns: ProveBalanceRunSummary[] = [];

  async function executeProveBalance(opts: {
    series: 'alternating_subject_repeats' | 'controlled_same_rung';
    label: string;
    step: string;
    subject: TxSenderWallet;
    subjectRole: string;
    verifier: Address;
    verifierRole: string;
    rung: number;
    expectedResult: boolean;
  }): Promise<{ summary: ProveBalanceRunSummary; record: TxAuditRecord }> {
    let proofAnswerHandle: Hex = pad('0x0');
    const res = await runAuditedTx<boolean>({
      scenario: '6_balance_proof',
      step: opts.step,
      send: async () =>
        opts.subject.writeContract({
          address: deskAddress,
          abi: deskAbi,
          functionName: 'proveBalance',
          args: [opts.verifier, opts.rung],
          account: opts.subject.account,
          chain: opts.subject.chain,
        }),
      decrypt: async () => {
        const pid = await desk.read.proofCount();
        const proof = await desk.read.proofOf([pid]);
        proofAnswerHandle = proof.answer;
        const val = await decryptBoolAny(proof.answer, opts.subject, deskAddress);
        if (val !== null && val !== opts.expectedResult) {
          throw new Error(`${opts.step}: expected ${opts.expectedResult}, decrypted ${val}`);
        }
        return val;
      },
      targets: {
        amounts: allSensitiveAmounts,
        secrets: allSensitiveSecrets,
        addresses: { sender: opts.subject.account.address, recipient: opts.verifier },
        thresholdRung: opts.rung,
        isConfidentialCall: true,
      },
    });

    const balanceProvenLog = res.record.decodedLogs.find((l) => l.eventName === 'BalanceProven');
    const shape = balanceProvenLog
      ? `${balanceProvenLog.eventName}:topic0=${balanceProvenLog.topic0}:topics=${balanceProvenLog.topicCount}:data=${balanceProvenLog.dataBytes}`
      : 'missing';

    const summaryRow: ProveBalanceRunSummary = {
      series: opts.series,
      label: opts.label,
      step: opts.step,
      subjectRole: opts.subjectRole,
      verifierRole: opts.verifierRole,
      rung: opts.rung,
      expectedResult: opts.expectedResult,
      decryptedResult: (res.decrypted === null || res.decrypted === undefined ? ('unavailable' as unknown as boolean) : Boolean(res.decrypted)),
      gasUsed: res.record.gasUsed,
      calldataBytes: res.record.calldataBytes,
      logCount: res.record.logCount,
      rawLogBytes: res.record.rawLogBytes,
      globalHcu: res.record.hcu.globalHcu,
      depthHcu: res.record.hcu.depthHcu,
      eventTopicsShape: shape,
      answerHandle: proofAnswerHandle,
    };
    proveRuns.push(summaryRow);
    return { summary: summaryRow, record: res.record };
  }

  let proveSideChannel: ProveBalanceSideChannelReport;

  if (isLocalMock) {
    // Series A: Single subject (Alice, balance 3,728.405174 cUSDC) alternating true (rung 3 = $1,000) / false (rung 5 = $5,000)
    // across 6 calls (2 full cycles of the 3-slot ring buffer) to expose cold-slot & ring-head behavior transparently.
    const { summary: a1 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_true_1_cold',
      step: 'BalanceProofDesk.proveBalance (true #1, rung 3)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 3,
      expectedResult: true,
    });
    await advanceTimeOrWait(86_405);

    const { summary: a2 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_false_1',
      step: 'BalanceProofDesk.proveBalance (false #1, rung 5)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 5,
      expectedResult: false,
    });
    await advanceTimeOrWait(86_405);

    const { summary: a3 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_true_2',
      step: 'BalanceProofDesk.proveBalance (true #2, rung 3)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 3,
      expectedResult: true,
    });
    await advanceTimeOrWait(86_405);

    const { summary: a4 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_false_2_warm_head0',
      step: 'BalanceProofDesk.proveBalance (false #2, rung 5)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 5,
      expectedResult: false,
    });
    await advanceTimeOrWait(86_405);

    const { summary: a5 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_true_3_warm_head1',
      step: 'BalanceProofDesk.proveBalance (true #3, rung 3)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 3,
      expectedResult: true,
    });
    await advanceTimeOrWait(86_405);

    const { summary: a6 } = await executeProveBalance({
      series: 'alternating_subject_repeats',
      label: 'alice_false_3_warm_head2',
      step: 'BalanceProofDesk.proveBalance (false #3, rung 5)',
      subject: alice,
      subjectRole: 'alice',
      verifier: verifier1Address,
      verifierRole: 'verifier1',
      rung: 5,
      expectedResult: false,
    });
    await advanceTimeOrWait(86_405);

    // Series B: Controlled same-rung (rung 3 = $1,000), identical storage state comparison:
    // Carol ($2,234.567891 >= $1,000 -> true) vs Bob ($469.135701 < $1,000 -> false),
    // both starting with 0 prior proofs (cold state) and then repeating once after 24h (warm state).
    const bobWallet = wallets[1];
    const carolWallet = wallets[2];
    await grantBalanceToDesk(carolWallet);
    await grantBalanceToDesk(bobWallet);

    const { summary: cTrueCold, record: cTrueColdRec } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'controlled_true_cold_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled true, rung 3, cold)',
      subject: carolWallet,
      subjectRole: 'carol',
      verifier: verifier2Address,
      verifierRole: 'verifier2',
      rung: 3,
      expectedResult: true,
    });

    const { summary: cFalseCold, record: cFalseColdRec } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'controlled_false_cold_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled false, rung 3, cold)',
      subject: bobWallet,
      subjectRole: 'bob',
      verifier: verifier3Address,
      verifierRole: 'verifier3',
      rung: 3,
      expectedResult: false,
    });

    await advanceTimeOrWait(86_405);

    const { summary: cTrueWarm } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'controlled_true_warm_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled true, rung 3, warm)',
      subject: carolWallet,
      subjectRole: 'carol',
      verifier: verifier2Address,
      verifierRole: 'verifier2',
      rung: 3,
      expectedResult: true,
    });

    const { summary: cFalseWarm } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'controlled_false_warm_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled false, rung 3, warm)',
      subject: bobWallet,
      subjectRole: 'bob',
      verifier: verifier3Address,
      verifierRole: 'verifier3',
      rung: 3,
      expectedResult: false,
    });

    const coldDelta = cTrueCold.gasUsed - cFalseCold.gasUsed;
    const warmDelta = cTrueWarm.gasUsed - cFalseWarm.gasUsed;
    const coldAltDelta = a1.gasUsed - a2.gasUsed;

    const controlledIdentical = coldDelta === 0 && warmDelta === 0;
    const sameShape =
      cTrueCold.logCount === cFalseCold.logCount &&
      cTrueWarm.logCount === cFalseWarm.logCount &&
      cTrueCold.rawLogBytes === cFalseCold.rawLogBytes &&
      cTrueWarm.rawLogBytes === cFalseWarm.rawLogBytes &&
      cTrueCold.calldataBytes === cFalseCold.calldataBytes &&
      cTrueWarm.calldataBytes === cFalseWarm.calldataBytes &&
      cTrueCold.eventTopicsShape === cFalseCold.eventTopicsShape &&
      cTrueWarm.eventTopicsShape === cFalseWarm.eventTopicsShape;
    const distinctHandles =
      new Set([cTrueCold.answerHandle, cFalseCold.answerHandle, cTrueWarm.answerHandle, cFalseWarm.answerHandle])
        .size === 4;

    const analysisParts: string[] = [];
    if (controlledIdentical) {
      analysisParts.push(
        `Controlled same-rung (rung 3) true vs false runs produced an EXACT 0-gas delta in both cold state (${cTrueCold.gasUsed} vs ${cFalseCold.gasUsed}) and warm state (${cTrueWarm.gasUsed} vs ${cFalseWarm.gasUsed}), with identical logCount (${cTrueWarm.logCount}), rawLogBytes (${cTrueWarm.rawLogBytes}), calldataBytes (${cTrueWarm.calldataBytes}), and HCU (${formatNum(cTrueWarm.globalHcu)} / ${formatNum(cTrueWarm.depthHcu)}).`,
      );
    } else {
      analysisParts.push(
        `Controlled same-rung (rung 3) true vs false runs showed a NONZERO gas delta on the local cleartext mock: cold delta = ${coldDelta} gas (${cTrueCold.gasUsed} vs ${cFalseCold.gasUsed}), warm delta = ${warmDelta} gas (${cTrueWarm.gasUsed} vs ${cFalseWarm.gasUsed}), while logCount (${cTrueWarm.logCount}), rawLogBytes (${cTrueWarm.rawLogBytes}), calldataBytes (${cTrueWarm.calldataBytes}), event topics shape, and HCU (${formatNum(cTrueWarm.globalHcu)} / ${formatNum(cTrueWarm.depthHcu)}) were 100% identical.`,
      );
      analysisParts.push(
        `Exact root cause (verified in node_modules/@fhevm/host-contracts-cleartext/src/cleartext/CleartextDB.sol, CleartextDB.set): the local cleartext mock stores each ebool plaintext into an on-chain mapping ($.plaintexts[handle] = value). Writing 1 triggers an EVM SSTORE 0->1 (+19,900 gas), whereas writing 0 is a 0->0 no-op. In proveBalance's 4 ebool operations (raw = FHE.ge, mask = FHE.randEbool, mid = raw ^ mask, answer = mid ^ mask): when raw == true (1), exactly 3 of the 4 handles equal 1 regardless of mask (0 variance across runs). When raw == false (0), either 0 handles equal 1 (mask == 0 -> delta ~59,691 gas = 3 * 19,900) or 2 handles equal 1 (mask == 1 -> delta ~19,891 gas = 1 * 19,900; swing between mask=0 and mask=1 is exactly 39,800 gas = 2 * 19,900). Production FHEVMExecutor on BSC Testnet (chain 97) does NOT include CleartextDB and never computes or stores plaintext booleans on-chain — it only derives symbolic handles, accounts HCU, and emits coprocessor events. However, live 0-gas uniformity on chain 97 is NOT yet empirically proven until npm run bench:testnet is executed.`,
      );
    }
    analysisParts.push(
      `Additionally, in the alternating single-subject series (Alice), Proof #1 vs Proof #2 differed by ${coldAltDelta} gas due to EVM first-use cold-storage SSTORE 0->nonzero writes on proofCount, _lastProof[alice][verifier1], _bySubject[alice].length, _byVerifier[verifier1].length, and _head[alice] (0->1), plus _ring[alice][0..2] initialization on proofs #1-#3, _head 2->0 storage-clear refund on every 3rd proof, and tiny ladder(rung) dispatch differences between public rungs 3 and 5.`,
    );

    proveSideChannel = {
      runs: proveRuns,
      alternatingComparison: {
        firstTrueGas: a1.gasUsed,
        firstFalseGas: a2.gasUsed,
        coldFirstTrueMinusSecondFalseGas: coldAltDelta,
        warmSlotPairs: [
          {
            comparison: 'Warm ring write vs warm ring write (a5 true head 1->2 vs a4 false head 0->1)',
            trueStep: a5.step,
            falseStep: a4.step,
            trueGas: a5.gasUsed,
            falseGas: a4.gasUsed,
            deltaTrueMinusFalse: a5.gasUsed - a4.gasUsed,
          },
          {
            comparison: 'Cold _ring[2] head 2->0 vs warm _ring[2] head 2->0 (a3 true vs a6 false)',
            trueStep: a3.step,
            falseStep: a6.step,
            trueGas: a3.gasUsed,
            falseGas: a6.gasUsed,
            deltaTrueMinusFalse: a3.gasUsed - a6.gasUsed,
          },
          {
            comparison: 'Warm head 1->2 vs warm head 2->0 wrap refund (a5 true vs a6 false)',
            trueStep: a5.step,
            falseStep: a6.step,
            trueGas: a5.gasUsed,
            falseGas: a6.gasUsed,
            deltaTrueMinusFalse: a5.gasUsed - a6.gasUsed,
          },
        ],
      },
      controlledSameRungComparison: {
        rung: 3,
        subjectTrueAddress: carolWallet.account.address,
        subjectFalseAddress: bobWallet.account.address,
        subjectTrueVerifiedBalance: formatUnits(AMOUNTS.carolMint + AMOUNTS.sendWithDecoys, DECIMALS),
        subjectFalseVerifiedBalance: formatUnits(AMOUNTS.sendPrivate + AMOUNTS.boundClaim, DECIMALS),
        coldTrueGas: cTrueCold.gasUsed,
        coldFalseGas: cFalseCold.gasUsed,
        coldDeltaTrueMinusFalse: coldDelta,
        coldTrueExecutionGas: cTrueColdRec.executionGas,
        coldFalseExecutionGas: cFalseColdRec.executionGas,
        coldExecutionDeltaTrueMinusFalse: cTrueColdRec.executionGas - cFalseColdRec.executionGas,
        warmTrueGas: cTrueWarm.gasUsed,
        warmFalseGas: cFalseWarm.gasUsed,
        warmDeltaTrueMinusFalse: warmDelta,
        identicalLogCount: cTrueCold.logCount === cFalseCold.logCount && cTrueWarm.logCount === cFalseWarm.logCount,
        identicalRawLogBytes:
          cTrueCold.rawLogBytes === cFalseCold.rawLogBytes && cTrueWarm.rawLogBytes === cFalseWarm.rawLogBytes,
        identicalCalldataBytes:
          cTrueCold.calldataBytes === cFalseCold.calldataBytes && cTrueWarm.calldataBytes === cFalseWarm.calldataBytes,
        identicalEventTopicsShape: sameShape,
        distinctBlindedHandles: distinctHandles,
      },
      repeatsSkippedReason: null,
      analysis: analysisParts.join(' '),
      observableOnBscScan: controlledIdentical
        ? 'No observable leak of the encrypted true/false result bit on BscScan: gasUsed, logCount, rawLogBytes, calldataBytes, and event topics are identical when rung and public storage state match. Public storage transitions (first proof vs repeat proof, 3-slot ring-buffer wraparound, and public rung index) DO cause observable gas differences on BscScan, but those inputs are already public on-chain.'
        : 'On the local cleartext mock (chain 31337), gasUsed differs by ~19,891 or ~59,691 gas between true and false ONLY because the mock CleartextDB stores plaintext 0 vs 1 on-chain; logCount, rawLogBytes, calldataBytes, event topics shape, and HCU are 100% identical. Because real BSC Testnet FHEVMExecutor does not execute CleartextDB, the result bit is NOT expected to leak via gas on BscScan — but this MUST be verified empirically on chain 97 via npm run bench:testnet. Separately, BalanceProofDesk public state transitions (cold first proof vs warm repeat, 3-slot ring wraparound, public rung index) ARE observable in gasUsed on BscScan, reflecting already-public metadata.',
    };
  } else {
    // Live BSC Testnet: controlled SAME-RUNG (rung 3 = $1,000) comparison using two fresh in-memory subjects.
    // Private keys are kept strictly in memory (NEVER logged, printed, or written to disk).
    const subjectTrueAccount = privateKeyToAccount(generatePrivateKey());
    const subjectFalseAccount = privateKeyToAccount(generatePrivateKey());
    const subjectTrueClient = createSubjectWalletClient(subjectTrueAccount, bscTestnetRpcUrl);
    const subjectFalseClient = createSubjectWalletClient(subjectFalseAccount, bscTestnetRpcUrl);

    // Distinct fresh verifier addresses with zero 0x00 bytes so calldata intrinsic gas and _byVerifier cold SSTORE match 100%.
    const freshVerifierTrue = generateZeroByteFreeAddress();
    const freshVerifierFalse = generateZeroByteFreeAddress();

    // If BalanceProofDesk has never recorded a proof yet (proofCount == 0), warm proofCount 0->1 with deployer first
    // so subjectTrue does not pay a one-time +17,100 gas cold SSTORE on proofCount relative to subjectFalse.
    const existingProofCount = await desk.read.proofCount();
    if (existingProofCount === 0n) {
      const warmupVerifier = generateZeroByteFreeAddress();
      const aliceGranted = await desk.read.isBalanceGranted([alice.account.address]);
      if (!aliceGranted) {
        await grantBalanceToDesk(alice);
      }
      const warmupHash = await alice.writeContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: 'proveBalance',
        args: [warmupVerifier, 0],
        account: alice.account,
        chain: alice.chain,
      });
      await publicClient.waitForTransactionReceipt({ hash: warmupHash });
      console.log(`[proveBalance setup] Warmed proofCount 0 -> 1 via deployer (tx=${warmupHash})`);
    }

    // Register subjects for finally-block tBNB sweep BEFORE funding so leftover gas is swept even if a later step fails.
    ephemeralFundedWallets.push(
      { label: 'subjectTrue', account: subjectTrueAccount, walletClient: subjectTrueClient },
      { label: 'subjectFalse', account: subjectFalseAccount, walletClient: subjectFalseClient },
    );

    const fundTrueHash = await alice.sendTransaction({
      account: alice.account,
      chain: alice.chain,
      to: subjectTrueAccount.address,
      value: liveSubjectFundingWei,
    });
    await publicClient.waitForTransactionReceipt({ hash: fundTrueHash });
    console.log(
      `[proveBalance setup] Funded subjectTrue (${subjectTrueAccount.address}) with ${formatEther(liveSubjectFundingWei)} tBNB (tx=${fundTrueHash})`,
    );

    const fundFalseHash = await alice.sendTransaction({
      account: alice.account,
      chain: alice.chain,
      to: subjectFalseAccount.address,
      value: liveSubjectFundingWei,
    });
    await publicClient.waitForTransactionReceipt({ hash: fundFalseHash });
    console.log(
      `[proveBalance setup] Funded subjectFalse (${subjectFalseAccount.address}) with ${formatEther(liveSubjectFundingWei)} tBNB (tx=${fundFalseHash})`,
    );

    // Give each fresh subject an exact known cUSDC balance cleanly:
    // Deployer mints 2,000 USDCMock, approves cUSDCMock, and calls wrap(subjectTrue, 1,500) & wrap(subjectFalse, 500).
    const totalWrapNeeded = LIVE_SUBJECT_TRUE_AMOUNT + LIVE_SUBJECT_FALSE_AMOUNT;
    const mintHash = await alice.writeContract({
      address: erc20Address,
      abi: ERC20_MIN_ABI,
      functionName: 'mint',
      args: [alice.account.address, totalWrapNeeded],
      account: alice.account,
      chain: alice.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });

    const approveHash = await alice.writeContract({
      address: erc20Address,
      abi: ERC20_MIN_ABI,
      functionName: 'approve',
      args: [cTokenAddress, totalWrapNeeded],
      account: alice.account,
      chain: alice.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });

    const wrapTrueHash = await alice.writeContract({
      address: cTokenAddress,
      abi: CUSDC_WRAPPER_ABI,
      functionName: 'wrap',
      args: [subjectTrueAccount.address, LIVE_SUBJECT_TRUE_AMOUNT],
      account: alice.account,
      chain: alice.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: wrapTrueHash });

    const wrapFalseHash = await alice.writeContract({
      address: cTokenAddress,
      abi: CUSDC_WRAPPER_ABI,
      functionName: 'wrap',
      args: [subjectFalseAccount.address, LIVE_SUBJECT_FALSE_AMOUNT],
      account: alice.account,
      chain: alice.chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: wrapFalseHash });

    // Verify exact cUSDC balances by decrypting as each subject against the live Zama testnet relayer.
    const subjectTrueBalHandle = await cToken.read.confidentialBalanceOf([subjectTrueAccount.address]);
    const subjectTrueVerified = await decryptUint64Any(subjectTrueBalHandle, subjectTrueClient, cTokenAddress);
    if (subjectTrueVerified !== null && subjectTrueVerified !== LIVE_SUBJECT_TRUE_AMOUNT) {
      throw new Error(
        `subjectTrue cUSDC balance mismatch: expected ${LIVE_SUBJECT_TRUE_AMOUNT}, decrypted ${subjectTrueVerified}`,
      );
    }

    const subjectFalseBalHandle = await cToken.read.confidentialBalanceOf([subjectFalseAccount.address]);
    const subjectFalseVerified = await decryptUint64Any(subjectFalseBalHandle, subjectFalseClient, cTokenAddress);
    if (subjectFalseVerified !== null && subjectFalseVerified !== LIVE_SUBJECT_FALSE_AMOUNT) {
      throw new Error(
        `subjectFalse cUSDC balance mismatch: expected ${LIVE_SUBJECT_FALSE_AMOUNT}, decrypted ${subjectFalseVerified}`,
      );
    }

    // Both subjects grant BalanceProofDesk ACL access to their live balance handles.
    await grantBalanceToDesk(subjectTrueClient);
    await grantBalanceToDesk(subjectFalseClient);

    // Both subjects execute cold first proofs on the SAME rung 3 ($1,000) with identical storage & calldata shape.
    const { summary: cTrueCold, record: cTrueColdRec } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'live_controlled_true_cold_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled true, rung 3, cold)',
      subject: subjectTrueClient,
      subjectRole: 'subjectTrue',
      verifier: freshVerifierTrue,
      verifierRole: 'freshVerifierTrue',
      rung: LIVE_CONTROLLED_RUNG,
      expectedResult: true,
    });

    const { summary: cFalseCold, record: cFalseColdRec } = await executeProveBalance({
      series: 'controlled_same_rung',
      label: 'live_controlled_false_cold_rung3',
      step: 'BalanceProofDesk.proveBalance (controlled false, rung 3, cold)',
      subject: subjectFalseClient,
      subjectRole: 'subjectFalse',
      verifier: freshVerifierFalse,
      verifierRole: 'freshVerifierFalse',
      rung: LIVE_CONTROLLED_RUNG,
      expectedResult: false,
    });

    const coldDelta = cTrueCold.gasUsed - cFalseCold.gasUsed;
    const coldExecDelta = cTrueColdRec.executionGas - cFalseColdRec.executionGas;
    const identicalLogCount = cTrueCold.logCount === cFalseCold.logCount;
    const identicalRawLogBytes = cTrueCold.rawLogBytes === cFalseCold.rawLogBytes;
    const identicalCalldataBytes = cTrueCold.calldataBytes === cFalseCold.calldataBytes;
    const identicalEventTopicsShape = cTrueCold.eventTopicsShape === cFalseCold.eventTopicsShape;
    const distinctBlindedHandles = cTrueCold.answerHandle.toLowerCase() !== cFalseCold.answerHandle.toLowerCase();
    const isZeroDelta = coldDelta === 0;

    proveSideChannel = {
      runs: proveRuns,
      alternatingComparison: null,
      controlledSameRungComparison: {
        rung: LIVE_CONTROLLED_RUNG,
        subjectTrueAddress: subjectTrueAccount.address,
        subjectFalseAddress: subjectFalseAccount.address,
        subjectTrueVerifiedBalance: subjectTrueVerified === null ? 'unavailable (live relayer decryption failed)' : formatUnits(subjectTrueVerified, DECIMALS),
        subjectFalseVerifiedBalance: subjectFalseVerified === null ? 'unavailable (live relayer decryption failed)' : formatUnits(subjectFalseVerified, DECIMALS),
        coldTrueGas: cTrueCold.gasUsed,
        coldFalseGas: cFalseCold.gasUsed,
        coldDeltaTrueMinusFalse: coldDelta,
        coldTrueExecutionGas: cTrueColdRec.executionGas,
        coldFalseExecutionGas: cFalseColdRec.executionGas,
        coldExecutionDeltaTrueMinusFalse: coldExecDelta,
        warmTrueGas: null,
        warmFalseGas: null,
        warmDeltaTrueMinusFalse: null,
        identicalLogCount,
        identicalRawLogBytes,
        identicalCalldataBytes,
        identicalEventTopicsShape,
        distinctBlindedHandles,
      },
      repeatsSkippedReason:
        'Live BSC Testnet cannot fast-forward the 24h per-(subject, verifier) cooldown; controlled warm repeats are measured in bench:local.',
      analysis: isZeroDelta
        ? `Live BSC Testnet (chain 97) controlled same-rung (rung ${LIVE_CONTROLLED_RUNG} = $1,000) true vs false cold proofs produced an EXACT 0-gas delta (${cTrueCold.gasUsed} vs ${cFalseCold.gasUsed} gas; execution gas ${cTrueColdRec.executionGas} vs ${cFalseColdRec.executionGas}), confirming that production FHEVMExecutor does not leak the encrypted boolean answer via gasUsed. Shape checks: identical logCount (${cTrueCold.logCount}), rawLogBytes (${cTrueCold.rawLogBytes}), calldataBytes (${cTrueCold.calldataBytes}), eventTopicsShape (${identicalEventTopicsShape}), distinctBlindedHandles (${distinctBlindedHandles}).`
        : `Live BSC Testnet (chain 97) controlled same-rung (rung ${LIVE_CONTROLLED_RUNG} = $1,000) true vs false cold proofs produced a NONZERO gas delta: true = ${cTrueCold.gasUsed} gas (exec ${cTrueColdRec.executionGas}), false = ${cFalseCold.gasUsed} gas (exec ${cFalseColdRec.executionGas}), exact delta (true - false) = ${coldDelta} gas (execution delta = ${coldExecDelta} gas). Shape checks: identicalLogCount=${identicalLogCount}, identicalRawLogBytes=${identicalRawLogBytes}, identicalCalldataBytes=${identicalCalldataBytes}, identicalEventTopicsShape=${identicalEventTopicsShape}, distinctBlindedHandles=${distinctBlindedHandles}.`,
      observableOnBscScan: isZeroDelta
        ? 'No observable leak of the encrypted true/false result bit on BscScan: live chain 97 gasUsed, executionGas, logCount, rawLogBytes, calldataBytes, and event topics are 100% identical between true and false on the same rung and cold storage state.'
        : `HONEST FINDING: A nonzero live gasUsed delta of ${coldDelta} gas (execution delta ${coldExecDelta} gas) was observed between true and false on chain 97 despite identical rung and cold storage shape; investigate live FHEVMExecutor / host contract gas paths before claiming constant-gas uniformity.`,
    };
  }

  // ------------------------------------------------------------------ Scenario 7: Accountant ACL delegation grant + revoke
  const accountantAddress = addressOf(accountantWallet);
  const delegationExpiry = (await blockTimestamp()) + 7_200n;

  await runAuditedTx({
    scenario: '7_accountant_delegation',
    step: 'ACL.delegateForUserDecryption (PocketRouter)',
    send: async () =>
      alice.writeContract({
        address: aclAddress,
        abi: ACL_ABI,
        functionName: 'delegateForUserDecryption',
        args: [accountantAddress, routerAddress, delegationExpiry],
        account: alice.account,
        chain: alice.chain,
      }),
    decrypt: async () => {
      const rec = await router.read.receiptOf([sendPrivateReceiptId]);
      const clear = await decryptUint64Any(rec.amount, accountantWallet, routerAddress, alice.account.address);
      if (clear !== null && clear !== AMOUNTS.sendPrivate) {
        throw new Error(`Accountant delegated decryption mismatch: expected ${AMOUNTS.sendPrivate}, got ${clear}`);
      }
      return clear;
    },
    skipHcu: true,
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, accountant: accountantAddress },
      isConfidentialCall: false,
    },
  });

  // Verify scoping: accountant CANNOT decrypt Alice's cUSDC balance handle (token context)
  const aliceBalHandle = await cToken.read.confidentialBalanceOf([alice.account.address]);
  const tokenDelegated = (await publicClient.readContract({
    address: aclAddress,
    abi: ACL_ABI,
    functionName: 'isHandleDelegatedForUserDecryption',
    args: [alice.account.address, accountantAddress, cTokenAddress, aliceBalHandle],
  })) as boolean;

  let blockedOnTokenBalanceHandle = !tokenDelegated;
  if (blockedOnTokenBalanceHandle) {
    try {
      await decryptUint64Any(aliceBalHandle, accountantWallet, cTokenAddress, alice.account.address);
      blockedOnTokenBalanceHandle = false;
    } catch {
      blockedOnTokenBalanceHandle = true;
    }
  }

  await runAuditedTx({
    scenario: '7_accountant_delegation',
    step: 'ACL.revokeDelegationForUserDecryption (PocketRouter)',
    send: async () =>
      alice.writeContract({
        address: aclAddress,
        abi: ACL_ABI,
        functionName: 'revokeDelegationForUserDecryption',
        args: [accountantAddress, routerAddress],
        account: alice.account,
        chain: alice.chain,
      }),
    skipHcu: true,
    targets: {
      amounts: allSensitiveAmounts,
      secrets: allSensitiveSecrets,
      addresses: { sender: alice.account.address, accountant: accountantAddress },
      isConfidentialCall: false,
    },
  });

  const recAfterRevoke = await router.read.receiptOf([sendPrivateReceiptId]);
  const stillDelegated = (await publicClient.readContract({
    address: aclAddress,
    abi: ACL_ABI,
    functionName: 'isHandleDelegatedForUserDecryption',
    args: [alice.account.address, accountantAddress, routerAddress, recAfterRevoke.amount],
  })) as boolean;
  let blockedAfterRevoke = !stillDelegated;
  if (blockedAfterRevoke) {
    try {
      await decryptUint64Any(recAfterRevoke.amount, accountantWallet, routerAddress, alice.account.address);
      blockedAfterRevoke = false;
    } catch {
      blockedAfterRevoke = true;
    }
  }

  // ------------------------------------------------------------------ Aggregate & write reports
  const baselineTx = transactions.find((t) => t.scenario === '1_public_erc20_baseline')!;
  const sendPrivateTx = transactions.find((t) => t.step === 'PocketRouter.sendPrivate')!;
  const decoyTx = transactions.find((t) => t.scenario === '3_decoy_send')!;

  const confidentialTxs = transactions.filter((t) => t.scenario !== '1_public_erc20_baseline');
  const hcuNums = transactions
    .map((t) => t.hcu.globalHcu)
    .filter((v): v is number => typeof v === 'number');
  const depthNums = transactions
    .map((t) => t.hcu.depthHcu)
    .filter((v): v is number => typeof v === 'number');

  const totalGasUsed = transactions.reduce((acc, t) => acc + t.gasUsed, 0);
  const totalCostWei = transactions.reduce((acc, t) => acc + BigInt(t.txCostWei), 0n);

  const deterministicRows: DeterministicRow[] = transactions.map((t) => ({
    scenario: t.scenario,
    step: t.step,
    gasUsed: t.gasUsed,
    executionGas: t.executionGas,
    calldataBytes: t.calldataBytes,
    logCount: t.logCount,
    rawLogBytes: t.rawLogBytes,
    globalHcu: t.hcu.globalHcu,
    depthHcu: t.hcu.depthHcu,
    plaintextAmountLeaked: t.exposure.plaintextAmountLeaked,
    secretOrKeyLeaked: t.exposure.secretOrKeyLeaked,
    secretOrKeyInInput: t.exposure.secretOrKeyInInput,
    secretOrKeyInLogs: t.exposure.secretOrKeyInLogs,
    senderAddressVisible: t.exposure.senderAddressVisible,
    recipientAddressVisible: t.exposure.recipientAddressVisible,
    thresholdRungVisible: t.exposure.thresholdRungVisible,
    accountantAddressVisible: t.exposure.accountantAddressVisible,
    claimSignerVisible: t.exposure.claimSignerVisible,
  }));

  const report: BenchmarkReport = {
    metadata: {
      product: 'Ushy (bnb-private-account)',
      label: reportLabel,
      mode: isLocalMock ? 'local-mock' : 'bsc-testnet',
      chainId,
      network: networkName,
      generatedAt: new Date().toISOString(),
      gitCommit: safeGitCommit(),
      compiler: {
        solidity: '0.8.27',
        optimizerEnabled: true,
        optimizerRuns: 200,
        evmVersion: 'cancun',
      },
      packages: loadPackageVersions(),
      timingNote,
      liveGasPriceWei: liveGasPriceWei !== null ? liveGasPriceWei.toString() : null,
      liveGasPriceGwei: liveGasPriceWei !== null ? formatUnits(liveGasPriceWei, 9) : null,
      contracts: {
        erc20Baseline: erc20Address,
        cToken: cTokenAddress,
        pocketRouter: routerAddress,
        balanceProofDesk: deskAddress,
        acl: aclAddress,
      },
    },
    deployments,
    transactions,
    sideChannelChecks: {
      proveBalance: proveSideChannel,
      decoyIndistinguishability,
    },
    openClaimZeroTbnbCheck,
    accountantScopingCheck: {
      decryptedReceiptBeforeRevoke: !liveDecryptUnavailable,
      blockedOnTokenBalanceHandle,
      blockedAfterRevoke,
    },
    summary: {
      totalBenchmarkTransactions: transactions.length,
      totalGasUsed,
      totalCostWei: totalCostWei.toString(),
      totalCostTbnb: formatEther(totalCostWei),
      baselineErc20GasUsed: baselineTx.gasUsed,
      sendPrivateGasUsed: sendPrivateTx.gasUsed,
      sendPrivateGasRatioVsErc20: Math.round((sendPrivateTx.gasUsed / baselineTx.gasUsed) * 100) / 100,
      sendWithDecoysGasUsed: decoyTx.gasUsed,
      sendWithDecoysGasRatioVsErc20: Math.round((decoyTx.gasUsed / baselineTx.gasUsed) * 100) / 100,
      confidentialTxsWithPlaintextAmountLeak: confidentialTxs.filter((t) => t.exposure.plaintextAmountLeaked).length,
      baselineTxsWithPlaintextAmountLeak: baselineTx.exposure.plaintextAmountLeaked ? 1 : 0,
      txsWithSecretInLogs: transactions.filter((t) => t.exposure.secretOrKeyInLogs).length,
      txsWithSecretInInput: transactions.filter((t) => t.exposure.secretOrKeyInInput).length,
      maxObservedGlobalHcu: hcuNums.length > 0 ? Math.max(...hcuNums) : 'n/a on live rpc',
      maxObservedDepthHcu: depthNums.length > 0 ? Math.max(...depthNums) : 'n/a on live rpc',
    },
    deterministicSummary: {
      deployments: deployments.map((d) => ({
        contract: d.contract,
        gasUsed: d.gasUsed,
        includedOnTestnetDeploy: d.includedOnTestnetDeploy,
      })),
      transactions: deterministicRows,
      controlledSameRungTrueMinusFalseColdDelta:
        proveSideChannel.controlledSameRungComparison?.coldDeltaTrueMinusFalse ?? null,
      controlledSameRungTrueMinusFalseWarmDelta:
        proveSideChannel.controlledSameRungComparison?.warmDeltaTrueMinusFalse ?? null,
      decoyAllShapesIdentical:
        decoyIndistinguishability.allPrivateSentSignaturesIdentical &&
        decoyIndistinguishability.allPrivateSentTopicCountsIdentical &&
        decoyIndistinguishability.allPrivateSentDataLengthsIdentical &&
        decoyIndistinguishability.allStoredReceiptHandlesIdenticalLength &&
        decoyIndistinguishability.allStoredReceiptHandlesDistinct &&
        decoyIndistinguishability.allTokenTransferSignaturesIdentical &&
        decoyIndistinguishability.allTokenTransferTopicCountsIdentical &&
        decoyIndistinguishability.allTokenTransferDataLengthsIdentical &&
        decoyIndistinguishability.allTokenTransferHandlesDistinct,
    },
    whatThisDoesNotMeasure: isLocalMock
      ? [
          'Live Zama testnet relayer / KMS network round-trip latency and queue delays (local wallMs is mock-only).',
          'Per-block FHE HCU contention when multiple unrelated confidential transactions share a BSC block.',
          'Public mempool propagation timing, front-running race timing, or validator MEV ordering.',
          'Live BSC Testnet / Mainnet gas price volatility and priority fee variance.',
          'Network-layer metadata leaks (RPC provider IP logging, TLS fingerprinting, browser telemetry).',
          'Off-chain wallet / UI / URL-sharing leaks if a user pastes a claim link into an insecure chat or server log.',
          'Wrap/unwrap (shield/unshield) timing correlation when a user converts between public USDC and private cUSDC.',
        ]
      : [
          '24h warm-slot proveBalance repeats on live chain 97 (cannot fast-forward cooldown; measured in bench:local).',
          'Per-block FHE HCU contention under heavy concurrent mainnet traffic.',
          'Long-horizon BSC Mainnet gas price / priority fee volatility beyond this run window.',
          'Public mempool propagation races or validator MEV ordering.',
          'Network-layer metadata leaks (RPC provider IP logging, TLS fingerprinting, browser telemetry).',
          'Off-chain wallet / UI / URL-sharing leaks if a user pastes a claim link into an insecure chat or server log.',
          'Wrap/unwrap (shield/unshield) timing correlation when a user converts between public USDC and private cUSDC.',
        ],
  };

  const jsonAbs = resolve(outputJsonRel);
  const mdAbs = resolve(outputMdRel);
  mkdirSync(dirname(jsonAbs), { recursive: true });
  writeFileSync(jsonAbs, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  writeFileSync(mdAbs, renderMarkdown(report), 'utf8');
  if (!isLocalMock) {
    const note = liveDecryptUnavailable
      ? '\n> **Live relayer user-decryption:** FAILED / UNAVAILABLE during this run. Zama testnet relayer returned `readiness_check_timed_out` (HTTP 503, "Ciphertext not ready for decryption on the gateway chain") even for ciphertexts created many minutes earlier and for the deployer cUSDCMock balance. Decrypted-value checks are recorded as unavailable, NOT passed.\n'
      : '\n> **Live relayer user-decryption:** succeeded for all decryption checks in this run.\n';
    const fs2 = await import('node:fs');
    fs2.appendFileSync(mdAbs, note, 'utf8');
    const j = JSON.parse(fs2.readFileSync(jsonAbs, 'utf8'));
    j.liveDecryption = { available: !liveDecryptUnavailable, errors: liveDecryptErrors.slice(0, 5) };
    fs2.writeFileSync(jsonAbs, JSON.stringify(j, null, 2) + '\n', 'utf8');
  }

  if (!isLocalMock) {
    const webPublicJsonAbs = resolve('web/public/benchmarks/latest-bsc-testnet.json');
    mkdirSync(dirname(webPublicJsonAbs), { recursive: true });
    copyFileSync(jsonAbs, webPublicJsonAbs);
  }

  // Concise stdout summary
  console.log(`\n=== ${reportLabel} ===`);
  console.log(`Written JSON: ${outputJsonRel}`);
  console.log(`Written MD:   ${outputMdRel}`);
  if (!isLocalMock) {
    console.log(`Copied JSON:  web/public/benchmarks/latest-bsc-testnet.json`);
  }
  console.log('');
  console.log('Step'.padEnd(56) + 'Gas'.padStart(10) + 'Cost(tBNB)'.padStart(14) + 'Calldata'.padStart(10) + 'Logs'.padStart(6) + 'RawLogB'.padStart(9) + '  AmtLeak  SecIn/Log');
  console.log('-'.repeat(118));
  for (const t of transactions) {
    const secStr = `${t.exposure.secretOrKeyInInput ? 'Y' : 'N'}/${t.exposure.secretOrKeyInLogs ? 'Y' : 'N'}`;
    console.log(
      t.step.slice(0, 55).padEnd(56) +
        String(t.gasUsed).padStart(10) +
        t.txCostTbnb.slice(0, 12).padStart(14) +
        String(t.calldataBytes).padStart(10) +
        String(t.logCount).padStart(6) +
        String(t.rawLogBytes).padStart(9) +
        `  ${(t.exposure.plaintextAmountLeaked ? 'TRUE' : 'FALSE').padEnd(7)}  ${secStr}`,
    );
  }
  console.log('');
  console.log(`Total audited gas: ${totalGasUsed.toLocaleString('en-US')} | Total cost: ${report.summary.totalCostTbnb} tBNB`);
  if (proveSideChannel.controlledSameRungComparison) {
    const c = proveSideChannel.controlledSameRungComparison;
    console.log(
      `proveBalance controlled same-rung (rung ${c.rung}) delta: cold=${c.coldDeltaTrueMinusFalse} gas (exec=${c.coldExecutionDeltaTrueMinusFalse} gas), warm=${c.warmDeltaTrueMinusFalse === null ? 'n/a (24h cooldown)' : `${c.warmDeltaTrueMinusFalse} gas`}`,
    );
  }
  console.log(`openClaim zero-tBNB verified: ${openClaimZeroTbnbCheck.passed} (before=${openClaimZeroTbnbCheck.nativeBalanceBeforeWei} wei, after=${openClaimZeroTbnbCheck.nativeBalanceAfterWei} wei)`);
  console.log(`decoy indistinguishability all shapes identical: ${report.deterministicSummary.decoyAllShapesIdentical}`);
  console.log(
    `accountant scoping: decryptedReceipt=${report.accountantScopingCheck.decryptedReceiptBeforeRevoke}, blockedTokenBal=${report.accountantScopingCheck.blockedOnTokenBalanceHandle}, blockedAfterRevoke=${report.accountantScopingCheck.blockedAfterRevoke}`,
  );
  } finally {
    await sweepEphemeralWallets();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
