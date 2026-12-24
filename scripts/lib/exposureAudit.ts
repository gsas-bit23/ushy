import {
  type Abi,
  type Address,
  type Hex,
  type Log,
  type Transaction,
  type TransactionReceipt,
  decodeEventLog,
  formatEther,
  formatUnits,
} from 'viem';

export interface SensitiveAmount {
  label: string;
  baseUnits: bigint;
  decimals: number;
}

export interface SensitiveSecret {
  label: string;
  hex: Hex;
}

export interface AddressExpectations {
  sender: Address;
  recipient?: Address;
  accountant?: Address;
  claimSigner?: Address;
}

export interface AuditTargets {
  amounts: SensitiveAmount[];
  secrets: SensitiveSecret[];
  addresses: AddressExpectations;
  thresholdRung?: number;
  isConfidentialCall: boolean;
}

export interface KnownContractAbi {
  label: string;
  address: Address;
  abi: Abi;
}

export interface DecodedLogSummary {
  logIndex: number;
  address: Address;
  contractLabel: string;
  eventName: string;
  topic0: Hex | null;
  topicCount: number;
  dataBytes: number;
  rawBytes: number;
  args: Record<string, string>;
  matchedPlaintextAmounts: string[];
  matchedSecrets: string[];
}

export interface ExposureFindings {
  plaintextAmountLeaked: boolean;
  plaintextAmountInInput: boolean;
  plaintextAmountInLogs: boolean;
  plaintextAmountInDecodedArgs: boolean;
  plaintextAmountMatches: string[];
  secretOrKeyLeaked: boolean;
  secretOrKeyInInput: boolean;
  secretOrKeyInLogs: boolean;
  secretOrKeyMatches: string[];
  senderAddressVisible: boolean;
  recipientAddressVisible: boolean | null;
  thresholdRungVisible: boolean | null;
  accountantAddressVisible: boolean | null;
  claimSignerVisible: boolean | null;
  encryptedInputHandlesNote: string;
}

export interface TxTimingMetrics {
  wallMs: number;
  encryptMs: number | null;
  submitMs: number;
  confirmMs: number;
  submitToMinedMs: number;
  decryptMs: number | null;
  note: string;
}

export interface TxHcuMetrics {
  globalHcu: number | 'n/a on live rpc';
  depthHcu: number | 'n/a on live rpc';
}

export interface TxAuditRecord {
  scenario: string;
  step: string;
  txHash: Hex;
  blockNumber: number;
  from: Address;
  to: Address | null;
  gasUsed: number;
  effectiveGasPriceWei: string;
  effectiveGasPriceGwei: string;
  txCostWei: string;
  txCostTbnb: string;
  calldataBytes: number;
  calldataZeroBytes: number;
  calldataNonZeroBytes: number;
  intrinsicGas: number;
  executionGas: number;
  logCount: number;
  rawLogBytes: number;
  timing: TxTimingMetrics;
  hcu: TxHcuMetrics;
  exposure: ExposureFindings;
  decodedLogs: DecodedLogSummary[];
}

export interface DecoyLegShape {
  legIndex: number;
  receiptId: string;
  privateSentTopic0: Hex | null;
  privateSentTopicCount: number;
  privateSentDataBytes: number;
  privateSentRawBytes: number;
  storedHandleHexLength: number;
  tokenTransferTopic0: Hex | null;
  tokenTransferTopicCount: number;
  tokenTransferDataBytes: number;
  tokenTransferRawBytes: number;
}

export interface DecoyIndistinguishabilityReport {
  txHash: Hex;
  legCount: number;
  privateSentLogCount: number;
  confidentialTransferLogCount: number;
  decoyBatchSentLogCount: number;
  allPrivateSentSignaturesIdentical: boolean;
  allPrivateSentTopicCountsIdentical: boolean;
  allPrivateSentDataLengthsIdentical: boolean;
  allStoredReceiptHandlesIdenticalLength: boolean;
  allStoredReceiptHandlesDistinct: boolean;
  allTokenTransferSignaturesIdentical: boolean;
  allTokenTransferTopicCountsIdentical: boolean;
  allTokenTransferDataLengthsIdentical: boolean;
  allTokenTransferHandlesDistinct: boolean;
  legs: DecoyLegShape[];
  honestNote: string;
}

const MIN_DISTINCTIVE_AMOUNT = 10_000n;

function strip0x(hex: Hex): string {
  return hex.startsWith('0x') ? hex.slice(2).toLowerCase() : hex.toLowerCase();
}

function byteLengthOfHex(hex: Hex): number {
  const clean = strip0x(hex);
  return clean.length / 2;
}

function countCalldataBytes(hex: Hex): { total: number; zero: number; nonZero: number } {
  const clean = strip0x(hex);
  let zero = 0;
  let nonZero = 0;
  for (let i = 0; i + 2 <= clean.length; i += 2) {
    if (clean[i] === '0' && clean[i + 1] === '0') {
      zero += 1;
    } else {
      nonZero += 1;
    }
  }
  return { total: zero + nonZero, zero, nonZero };
}

function splitAbiWords(hexWithout0x: string): string[] {
  const words: string[] = [];
  for (let i = 0; i + 64 <= hexWithout0x.length; i += 64) {
    words.push(hexWithout0x.slice(i, i + 64));
  }
  return words;
}

function extractInputWords(inputHex: Hex): string[] {
  const clean = strip0x(inputHex);
  if (clean.length <= 8) return [];
  // Skip 4-byte function selector before slicing 32-byte ABI words.
  return splitAbiWords(clean.slice(8));
}

function asciiHex(text: string): string {
  return Buffer.from(text, 'utf8').toString('hex').toLowerCase();
}

function formatArgValue(val: unknown): string {
  if (typeof val === 'bigint') return val.toString(10);
  if (Array.isArray(val)) return `[${val.map((item) => formatArgValue(item)).join(',')}]`;
  if (val && typeof val === 'object') return JSON.stringify(val, (_, v) => (typeof v === 'bigint' ? v.toString(10) : v));
  return String(val);
}

function addressHex20(addr: Address): string {
  return addr.slice(2).toLowerCase();
}

function addressPresentInHex(hex: Hex, addr: Address): boolean {
  const needle = addressHex20(addr);
  return strip0x(hex).includes(needle);
}

function buildAmountEncodings(target: SensitiveAmount): {
  word32Hex: string;
  baseUnitsDecimal: string;
  humanDecimal: string;
  asciiBaseUnitsHex: string;
  asciiHumanHex: string;
} {
  const baseUnitsDecimal = target.baseUnits.toString(10);
  const humanDecimal = formatUnits(target.baseUnits, target.decimals);
  return {
    word32Hex: target.baseUnits.toString(16).padStart(64, '0').toLowerCase(),
    baseUnitsDecimal,
    humanDecimal,
    asciiBaseUnitsHex: asciiHex(baseUnitsDecimal),
    asciiHumanHex: asciiHex(humanDecimal),
  };
}

function amountMatchesHexWordsOrAscii(
  rawHex: Hex,
  words: string[],
  target: SensitiveAmount,
): boolean {
  if (target.baseUnits < MIN_DISTINCTIVE_AMOUNT) {
    return false;
  }
  const enc = buildAmountEncodings(target);
  if (words.includes(enc.word32Hex)) {
    return true;
  }
  const clean = strip0x(rawHex);
  // Require at least 6 decimal digits before checking ASCII-encoded decimal substrings.
  if (enc.baseUnitsDecimal.length >= 6 && clean.includes(enc.asciiBaseUnitsHex)) {
    return true;
  }
  if (enc.humanDecimal.length >= 6 && clean.includes(enc.asciiHumanHex)) {
    return true;
  }
  return false;
}

function amountMatchesDecodedArgs(args: Record<string, string>, target: SensitiveAmount): boolean {
  if (target.baseUnits < MIN_DISTINCTIVE_AMOUNT) {
    return false;
  }
  const enc = buildAmountEncodings(target);
  for (const val of Object.values(args)) {
    if (val === enc.baseUnitsDecimal || val === enc.humanDecimal) {
      return true;
    }
  }
  return false;
}

function secretMatchesHex(rawHex: Hex, secret: SensitiveSecret): boolean {
  const needle = strip0x(secret.hex);
  if (needle.length < 32) return false;
  return strip0x(rawHex).includes(needle);
}

function tryDecodeLog(
  log: Log,
  knownContracts: KnownContractAbi[],
  fallbackAbis: Abi[],
): { contractLabel: string; eventName: string; args: Record<string, string> } {
  const lowerAddr = log.address.toLowerCase();
  const matchedContract = knownContracts.find((c) => c.address.toLowerCase() === lowerAddr);
  const contractLabel = matchedContract?.label ?? 'Coprocessor/Other';

  const abisToTry: Abi[] = matchedContract ? [matchedContract.abi, ...fallbackAbis] : fallbackAbis;
  for (const abi of abisToTry) {
    try {
      const decoded = decodeEventLog({
        abi,
        data: log.data,
        topics: log.topics,
      });
      const argsObj: Record<string, string> = {};
      if (decoded.args && typeof decoded.args === 'object' && !Array.isArray(decoded.args)) {
        for (const [k, v] of Object.entries(decoded.args as unknown as Record<string, unknown>)) {
          argsObj[k] = formatArgValue(v);
        }
      } else if (Array.isArray(decoded.args)) {
        decoded.args.forEach((v, idx) => {
          argsObj[`arg${idx}`] = formatArgValue(v);
        });
      }
      return {
        contractLabel,
        eventName: decoded.eventName ?? 'Unknown',
        args: argsObj,
      };
    } catch {
      // Try next ABI
    }
  }

  return {
    contractLabel,
    eventName: 'Unknown/Unparsed',
    args: {},
  };
}

export function auditMinedTransaction(params: {
  scenario: string;
  step: string;
  tx: Transaction;
  receipt: TransactionReceipt;
  timing: TxTimingMetrics;
  hcu: TxHcuMetrics;
  targets: AuditTargets;
  knownContracts: KnownContractAbi[];
  fallbackAbis: Abi[];
}): TxAuditRecord {
  const { scenario, step, tx, receipt, timing, hcu, targets, knownContracts, fallbackAbis } = params;

  const inputHex = tx.input;
  const cdCounts = countCalldataBytes(inputHex);
  const calldataBytes = cdCounts.total;
  const intrinsicGas = 21_000 + 4 * cdCounts.zero + 16 * cdCounts.nonZero;
  const gasUsedNum = Number(receipt.gasUsed);
  const executionGas = gasUsedNum - intrinsicGas;
  const effectiveGasPrice = receipt.effectiveGasPrice ?? tx.gasPrice ?? 0n;
  const txCostWei = receipt.gasUsed * effectiveGasPrice;
  const inputWords = extractInputWords(inputHex);

  const plaintextAmountMatchesSet = new Set<string>();
  let plaintextAmountInInput = false;
  let plaintextAmountInLogs = false;
  let plaintextAmountInDecodedArgs = false;

  for (const amt of targets.amounts) {
    if (amountMatchesHexWordsOrAscii(inputHex, inputWords, amt)) {
      plaintextAmountInInput = true;
      plaintextAmountMatchesSet.add(`${amt.label} (tx.input)`);
    }
  }

  const secretMatchesSet = new Set<string>();
  let secretOrKeyInInput = false;
  let secretOrKeyInLogs = false;

  for (const secret of targets.secrets) {
    if (secretMatchesHex(inputHex, secret)) {
      secretOrKeyInInput = true;
      secretMatchesSet.add(`${secret.label} (tx.input)`);
    }
  }

  const decodedLogs: DecodedLogSummary[] = [];
  let rawLogBytes = 0;

  for (let idx = 0; idx < receipt.logs.length; idx++) {
    const log = receipt.logs[idx];
    const dataBytes = byteLengthOfHex(log.data);
    const topicCount = log.topics.length;
    const rawBytes = dataBytes + 32 * topicCount;
    rawLogBytes += rawBytes;

    const decoded = tryDecodeLog(log, knownContracts, fallbackAbis);
    const dataWords = splitAbiWords(strip0x(log.data));
    const topicWords = log.topics.map((t) => strip0x(t));
    const allLogWords = [...dataWords, ...topicWords];

    const logMatchedAmounts: string[] = [];
    for (const amt of targets.amounts) {
      const inRaw =
        amountMatchesHexWordsOrAscii(log.data, allLogWords, amt) ||
        log.topics.some((t) => amountMatchesHexWordsOrAscii(t, [strip0x(t)], amt));
      const inDecoded = amountMatchesDecodedArgs(decoded.args, amt);
      if (inRaw) {
        plaintextAmountInLogs = true;
        logMatchedAmounts.push(`${amt.label}:raw`);
        plaintextAmountMatchesSet.add(`${amt.label} (log#${idx}:${decoded.eventName}:raw)`);
      }
      if (inDecoded) {
        plaintextAmountInDecodedArgs = true;
        logMatchedAmounts.push(`${amt.label}:decoded`);
        plaintextAmountMatchesSet.add(`${amt.label} (log#${idx}:${decoded.eventName}:decoded)`);
      }
    }

    const logMatchedSecrets: string[] = [];
    for (const secret of targets.secrets) {
      const inRaw =
        secretMatchesHex(log.data, secret) ||
        log.topics.some((t) => secretMatchesHex(t, secret)) ||
        Object.values(decoded.args).some((v) => v.toLowerCase().includes(strip0x(secret.hex)));
      if (inRaw) {
        secretOrKeyInLogs = true;
        logMatchedSecrets.push(secret.label);
        secretMatchesSet.add(`${secret.label} (log#${idx}:${decoded.eventName})`);
      }
    }

    decodedLogs.push({
      logIndex: idx,
      address: log.address,
      contractLabel: decoded.contractLabel,
      eventName: decoded.eventName,
      topic0: log.topics[0] ?? null,
      topicCount,
      dataBytes,
      rawBytes,
      args: decoded.args,
      matchedPlaintextAmounts: logMatchedAmounts,
      matchedSecrets: logMatchedSecrets,
    });
  }

  const checkAddressVisible = (addr: Address | undefined): boolean | null => {
    if (!addr) return null;
    const lower = addr.toLowerCase();
    if (tx.from.toLowerCase() === lower) return true;
    if (tx.to && tx.to.toLowerCase() === lower) return true;
    if (addressPresentInHex(inputHex, addr)) return true;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() === lower) return true;
      if (addressPresentInHex(log.data, addr)) return true;
      if (log.topics.some((t) => addressPresentInHex(t, addr))) return true;
    }
    return false;
  };

  let thresholdRungVisible: boolean | null = null;
  if (targets.thresholdRung !== undefined) {
    const rungWord = BigInt(targets.thresholdRung).toString(16).padStart(64, '0');
    const inInput = inputWords.includes(rungWord);
    const inDecoded = decodedLogs.some(
      (l) => l.eventName === 'BalanceProven' && l.args.rung === String(targets.thresholdRung),
    );
    thresholdRungVisible = inInput || inDecoded;
  }

  const exposure: ExposureFindings = {
    plaintextAmountLeaked: plaintextAmountInInput || plaintextAmountInLogs || plaintextAmountInDecodedArgs,
    plaintextAmountInInput,
    plaintextAmountInLogs,
    plaintextAmountInDecodedArgs,
    plaintextAmountMatches: [...plaintextAmountMatchesSet],
    secretOrKeyLeaked: secretOrKeyInInput || secretOrKeyInLogs,
    secretOrKeyInInput,
    secretOrKeyInLogs,
    secretOrKeyMatches: [...secretMatchesSet],
    senderAddressVisible: Boolean(checkAddressVisible(targets.addresses.sender)),
    recipientAddressVisible: checkAddressVisible(targets.addresses.recipient),
    thresholdRungVisible,
    accountantAddressVisible: checkAddressVisible(targets.addresses.accountant),
    claimSignerVisible: checkAddressVisible(targets.addresses.claimSigner),
    encryptedInputHandlesNote: targets.isConfidentialCall
      ? 'Encrypted input handles and ZK input proofs in calldata are expected ciphertext artifacts, not plaintext leaks; calldataBytes includes them.'
      : 'Plaintext EVM transaction (no FHE input handles or proofs).',
  };

  return {
    scenario,
    step,
    txHash: tx.hash,
    blockNumber: Number(receipt.blockNumber),
    from: tx.from,
    to: tx.to,
    gasUsed: gasUsedNum,
    effectiveGasPriceWei: effectiveGasPrice.toString(),
    effectiveGasPriceGwei: formatUnits(effectiveGasPrice, 9),
    txCostWei: txCostWei.toString(),
    txCostTbnb: formatEther(txCostWei),
    calldataBytes,
    calldataZeroBytes: cdCounts.zero,
    calldataNonZeroBytes: cdCounts.nonZero,
    intrinsicGas,
    executionGas,
    logCount: receipt.logs.length,
    rawLogBytes,
    timing,
    hcu,
    exposure,
    decodedLogs,
  };
}

export function auditDecoyIndistinguishability(params: {
  txRecord: TxAuditRecord;
  routerAddress: Address;
  tokenAddress: Address;
  storedHandles: Hex[];
}): DecoyIndistinguishabilityReport {
  const { txRecord, routerAddress, tokenAddress, storedHandles } = params;

  const privateSentLogs = txRecord.decodedLogs.filter(
    (l) => l.address.toLowerCase() === routerAddress.toLowerCase() && l.eventName === 'PrivateSent',
  );
  const decoyBatchLogs = txRecord.decodedLogs.filter(
    (l) => l.address.toLowerCase() === routerAddress.toLowerCase() && l.eventName === 'DecoyBatchSent',
  );
  const tokenTransferLogs = txRecord.decodedLogs.filter(
    (l) => l.address.toLowerCase() === tokenAddress.toLowerCase() && l.eventName === 'ConfidentialTransfer',
  );

  const allEqual = <T>(items: T[]): boolean => items.length > 0 && items.every((x) => x === items[0]);
  const allDistinct = (items: string[]): boolean => new Set(items.map((x) => x.toLowerCase())).size === items.length;

  const tokenTransferHandles = tokenTransferLogs
    .map((l) => l.args.amount ?? l.args.encryptedAmount ?? '')
    .filter((h) => h.length > 0);

  const legs: DecoyLegShape[] = [0, 1, 2].map((i) => {
    const ps = privateSentLogs[i];
    const ct = tokenTransferLogs[i];
    return {
      legIndex: i,
      receiptId: ps?.args.receiptId ?? 'missing',
      privateSentTopic0: ps?.topic0 ?? null,
      privateSentTopicCount: ps?.topicCount ?? 0,
      privateSentDataBytes: ps?.dataBytes ?? 0,
      privateSentRawBytes: ps?.rawBytes ?? 0,
      storedHandleHexLength: storedHandles[i] ? byteLengthOfHex(storedHandles[i]) : 0,
      tokenTransferTopic0: ct?.topic0 ?? null,
      tokenTransferTopicCount: ct?.topicCount ?? 0,
      tokenTransferDataBytes: ct?.dataBytes ?? 0,
      tokenTransferRawBytes: ct?.rawBytes ?? 0,
    };
  });

  return {
    txHash: txRecord.txHash,
    legCount: 3,
    privateSentLogCount: privateSentLogs.length,
    confidentialTransferLogCount: tokenTransferLogs.length,
    decoyBatchSentLogCount: decoyBatchLogs.length,
    allPrivateSentSignaturesIdentical:
      privateSentLogs.length === 3 && allEqual(privateSentLogs.map((l) => l.topic0)),
    allPrivateSentTopicCountsIdentical:
      privateSentLogs.length === 3 && allEqual(privateSentLogs.map((l) => l.topicCount)),
    allPrivateSentDataLengthsIdentical:
      privateSentLogs.length === 3 && allEqual(privateSentLogs.map((l) => l.dataBytes)),
    allStoredReceiptHandlesIdenticalLength:
      storedHandles.length === 3 && allEqual(storedHandles.map((h) => byteLengthOfHex(h))),
    allStoredReceiptHandlesDistinct: storedHandles.length === 3 && allDistinct(storedHandles),
    allTokenTransferSignaturesIdentical:
      tokenTransferLogs.length === 3 && allEqual(tokenTransferLogs.map((l) => l.topic0)),
    allTokenTransferTopicCountsIdentical:
      tokenTransferLogs.length === 3 && allEqual(tokenTransferLogs.map((l) => l.topicCount)),
    allTokenTransferDataLengthsIdentical:
      tokenTransferLogs.length === 3 && allEqual(tokenTransferLogs.map((l) => l.dataBytes)),
    allTokenTransferHandlesDistinct:
      tokenTransferHandles.length === 3 && allDistinct(tokenTransferHandles),
    legs,
    honestNote:
      'All 3 legs emit identical-shape PrivateSent and ERC-7984 ConfidentialTransfer logs with 32-byte encrypted handles; however, DecoyBatchSent publicly signals a 3-leg batch, all 3 recipient addresses are public, and each decoy recipient can decrypt their own 0-value receipt.',
  };
}
