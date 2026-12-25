import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  encodeAbiParameters,
  encodeEventTopics,
  getAddress,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { POCKET_ROUTER_ABI } from '../src/lib/abis';
import { DEPLOYED_POCKET_ROUTER_ADDRESS } from '../src/lib/config';
import {
  GAS_CAP,
  MIN_LIVE_FEE_WEI,
  createRelayHandlers,
  parseRelayerPrivateKey,
  type OpenClaimLinkRecord,
  type RelayChainClient,
  type SubmitClaimTxParams,
} from '../src/server/claimRelay';

const SAMPLE_RECIPIENT: Address = getAddress('0x1111111111111111111111111111111111111111');
const SAMPLE_SENDER: Address = getAddress('0x2222222222222222222222222222222222222222');
const SAMPLE_SIGNER: Address = getAddress('0x3333333333333333333333333333333333333333');
const SAMPLE_SIG_65: Hex = `0x${'ab'.repeat(64)}1b`;
const SAMPLE_SIG_64: Hex = `0x${'cd'.repeat(64)}`;
const SAMPLE_TX_HASH: Hex = `0x${'12'.repeat(32)}`;
const BASE_NOW_MS = 1_760_000_000_000;
const BASE_NOW_SEC = BigInt(Math.floor(BASE_NOW_MS / 1000));

function makeOpenClaimLog(
  routerAddress: Address,
  openLinkId: bigint,
  recipient: Address,
  relayer: Address,
  receiptId: bigint,
) {
  const topics = encodeEventTopics({
    abi: POCKET_ROUTER_ABI,
    eventName: 'OpenClaimLinkClaimed',
    args: {
      openLinkId,
      recipient,
      relayer,
    },
  });
  const data = encodeAbiParameters([{ type: 'uint256' }], [receiptId]);
  return { address: routerAddress, topics: topics as readonly Hex[], data };
}

interface FakeChainState {
  balance: bigint;
  gasPrice: bigint;
  blockTimestamp: bigint;
  pendingNonce: number;
  link: OpenClaimLinkRecord | Error;
  simulateError?: Error;
  simulatedReceiptId?: bigint;
  estimatedGas: bigint;
  txHash: Hex;
  receiptStatus: 'success' | 'reverted';
  receiptError?: Error;
  receiptIdInLog?: bigint;
  balanceCalls: number;
  submittedTxs: SubmitClaimTxParams[];
  onSend?: (params: SubmitClaimTxParams) => Promise<Hex>;
}

function createFakeChain(
  relayerAddress: Address,
  overrides: Partial<FakeChainState> = {},
): { client: RelayChainClient; state: FakeChainState } {
  const state: FakeChainState = {
    balance: 10_000_000_000_000_000n, // 0.01 tBNB
    gasPrice: 50_000_000n, // 0.05 gwei (below BSC Testnet 0.2 gwei floor)
    blockTimestamp: BASE_NOW_SEC,
    pendingNonce: 7,
    link: {
      sender: SAMPLE_SENDER,
      claimSigner: SAMPLE_SIGNER,
      expiresAt: BASE_NOW_SEC + 3600n,
      claimed: false,
      reclaimed: false,
    },
    estimatedGas: 645_756n,
    txHash: SAMPLE_TX_HASH,
    receiptStatus: 'success',
    receiptIdInLog: 42n,
    balanceCalls: 0,
    submittedTxs: [],
    ...overrides,
  };

  const client: RelayChainClient = {
    async getBalance() {
      state.balanceCalls += 1;
      return state.balance;
    },
    async getGasPrice() {
      return state.gasPrice;
    },
    async getBlockTimestamp() {
      return state.blockTimestamp;
    },
    async getTransactionCount() {
      return state.pendingNonce;
    },
    async getOpenClaimLink() {
      if (state.link instanceof Error) throw state.link;
      return state.link;
    },
    async simulateClaimOpenLink() {
      if (state.simulateError) throw state.simulateError;
      return { receiptId: state.simulatedReceiptId };
    },
    async estimateClaimOpenLinkGas() {
      return state.estimatedGas;
    },
    async sendClaimOpenLinkTx(params) {
      state.submittedTxs.push(params);
      if (state.onSend) {
        return state.onSend(params);
      }
      return state.txHash;
    },
    async waitForReceipt() {
      if (state.receiptError) throw state.receiptError;
      const last = state.submittedTxs[state.submittedTxs.length - 1];
      const logs =
        state.receiptStatus === 'success' && state.receiptIdInLog !== undefined && last
          ? [
              makeOpenClaimLog(
                last.routerAddress,
                last.openLinkId,
                last.recipient,
                relayerAddress,
                state.receiptIdInLog,
              ),
            ]
          : [];
      return { status: state.receiptStatus, logs };
    },
  };

  return { client, state };
}

function validPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    openLinkId: '1',
    recipient: SAMPLE_RECIPIENT,
    deadline: (BASE_NOW_SEC + 600n).toString(),
    signature: SAMPLE_SIG_65,
    chainId: 97,
    ...overrides,
  };
}

function makePostRequest(
  body: unknown,
  headers: Record<string, string> = {},
  url = 'https://ushy.example/api/claim-relay',
): Request {
  const isRawString = typeof body === 'string';
  const serialized = isRawString ? body : JSON.stringify(body);
  return new Request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: 'ushy.example',
      'x-forwarded-for': '203.0.113.10',
      ...headers,
    },
    body: serialized,
  });
}

function makeGetRequest(url = 'https://ushy.example/api/claim-relay'): Request {
  return new Request(url, { method: 'GET' });
}

describe('claimRelay server handlers', () => {
  const testPrivateKey = generatePrivateKey();
  const testAccount = privateKeyToAccount(testPrivateKey);

  it('parseRelayerPrivateKey accepts valid keys and rejects invalid/zero keys', () => {
    assert.equal(parseRelayerPrivateKey(undefined), null);
    assert.equal(parseRelayerPrivateKey(''), null);
    assert.equal(parseRelayerPrivateKey('not-a-key'), null);
    assert.equal(parseRelayerPrivateKey(`0x${'0'.repeat(64)}`), null);
    assert.equal(parseRelayerPrivateKey(testPrivateKey)?.address, testAccount.address);
    assert.equal(parseRelayerPrivateKey(testPrivateKey.slice(2))?.address, testAccount.address);
  });

  it('returns 503 on POST and available=false on GET when relay is disabled', async () => {
    const handlers = createRelayHandlers({
      relayerAddress: null,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: null,
      now: () => BASE_NOW_MS,
    });

    const getRes = await handlers.GET(makeGetRequest());
    assert.equal(getRes.status, 200);
    const getBody = (await getRes.json()) as Record<string, unknown>;
    assert.equal(getBody.available, false);
    assert.equal(getBody.chainId, 97);
    assert.equal(getBody.minFeeGwei, '0.2');
    assert.equal(getBody.relayerAddress, undefined);

    const postRes = await handlers.POST(makePostRequest(validPayload()));
    assert.equal(postRes.status, 503);
    const postBody = (await postRes.json()) as Record<string, unknown>;
    assert.equal(postBody.code, 'RELAY_DISABLED');
  });

  it('GET status never leaks private key and caches balance checks for 15s', async () => {
    let clock = BASE_NOW_MS;
    const { client, state } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => clock,
      statusCacheTtlMs: 15_000,
    });

    const res1 = await handlers.GET(makeGetRequest());
    assert.equal(res1.status, 200);
    const rawText = await res1.text();
    assert.equal(rawText.includes(testPrivateKey), false);
    assert.equal(rawText.includes(testPrivateKey.slice(2)), false);
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    assert.equal(parsed.available, true);
    assert.equal(parsed.relayerAddress, testAccount.address);
    assert.equal(parsed.chainId, 97);
    assert.equal(parsed.minFeeGwei, '0.2');
    assert.equal(parsed.gasCap, GAS_CAP.toString());
    assert.equal(state.balanceCalls, 1);

    // Within 15s -> served from cache.
    clock += 10_000;
    const res2 = await handlers.GET(makeGetRequest());
    assert.equal(res2.status, 200);
    assert.equal(state.balanceCalls, 1);

    // After 15s -> refreshes balance; simulate low balance now.
    clock += 6_000;
    state.balance = 1n;
    const res3 = await handlers.GET(makeGetRequest());
    const parsed3 = (await res3.json()) as Record<string, unknown>;
    assert.equal(parsed3.available, false);
    assert.equal(state.balanceCalls, 2);
  });

  it('rejects non-JSON Content-Type (400), malformed JSON (400), and oversized body (413)', async () => {
    const { client } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const nonJsonRes = await handlers.POST(
      makePostRequest('hello', { 'content-type': 'text/plain' }),
    );
    assert.equal(nonJsonRes.status, 400);

    const malformedRes = await handlers.POST(makePostRequest('{not valid json'));
    assert.equal(malformedRes.status, 400);

    const oversizedBody = JSON.stringify({ ...validPayload(), signature: `0x${'a'.repeat(3000)}` });
    const oversizedWithHeader = await handlers.POST(
      makePostRequest(oversizedBody, { 'content-length': String(oversizedBody.length) }),
    );
    assert.equal(oversizedWithHeader.status, 413);

    const oversizedStream = await handlers.POST(makePostRequest(oversizedBody));
    assert.equal(oversizedStream.status, 413);
  });

  it('rejects invalid recipient, zero address, bad signature, bad deadline, wrong chainId, and extra fields with 400', async () => {
    const { client, state } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
      rateLimits: { ipMax: 100, linkMax: 100, globalMax: 100 },
    });

    const badCases: Array<[string, Record<string, unknown>]> = [
      ['invalid recipient', validPayload({ recipient: 'not-an-address' })],
      ['zero recipient', validPayload({ recipient: zeroAddress })],
      ['short signature', validPayload({ signature: '0x1234' })],
      ['non-hex signature', validPayload({ signature: `0x${'zz'.repeat(65)}` })],
      ['past deadline', validPayload({ deadline: (BASE_NOW_SEC - 10n).toString() })],
      ['too-far deadline', validPayload({ deadline: (BASE_NOW_SEC + 200_000n).toString() })],
      ['negative openLinkId', validPayload({ openLinkId: '-1' })],
      ['wrong chainId', validPayload({ chainId: 56 })],
      ['unexpected field', validPayload({ routerAddress: SAMPLE_SENDER })],
    ];

    for (const [label, body] of badCases) {
      const res = await handlers.POST(makePostRequest(body));
      assert.equal(res.status, 400, `expected 400 for ${label}`);
    }

    // 64-byte compact signature should pass input validation and succeed.
    const compactRes = await handlers.POST(makePostRequest(validPayload({ signature: SAMPLE_SIG_64 })));
    assert.equal(compactRes.status, 200);
    assert.equal(state.submittedTxs.length, 1);
  });

  it('enforces same-origin Origin / Referer checks with 403', async () => {
    const { client } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const crossOriginRes = await handlers.POST(
      makePostRequest(validPayload(), { origin: 'https://evil.example' }),
    );
    assert.equal(crossOriginRes.status, 403);

    const crossRefererRes = await handlers.POST(
      makePostRequest(validPayload(), { referer: 'https://evil.example/claim' }),
    );
    assert.equal(crossRefererRes.status, 403);

    const sameOriginRes = await handlers.POST(
      makePostRequest(validPayload(), {
        origin: 'https://app.ushy.example',
        'x-forwarded-host': 'app.ushy.example',
      }),
    );
    assert.equal(sameOriginRes.status, 200);
  });

  it('enforces per-IP, per-openLinkId, and global rate limits with 429 and Retry-After', async () => {
    let clock = BASE_NOW_MS;
    const { client } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => clock,
      rateLimits: {
        ipMax: 2,
        ipWindowMs: 60_000,
        linkMax: 2,
        linkWindowMs: 60_000,
        globalMax: 4,
        globalWindowMs: 60_000,
      },
    });

    // 2 requests from IP 1.1.1.1 on link 10 & 11 succeed; 3rd from same IP fails (per-IP limit).
    assert.equal(
      (await handlers.POST(makePostRequest(validPayload({ openLinkId: '10' }), { 'x-forwarded-for': '1.1.1.1' }))).status,
      200,
    );
    assert.equal(
      (await handlers.POST(makePostRequest(validPayload({ openLinkId: '11' }), { 'x-forwarded-for': '1.1.1.1' }))).status,
      200,
    );
    const ipLimited = await handlers.POST(
      makePostRequest(validPayload({ openLinkId: '12' }), { 'x-forwarded-for': '1.1.1.1' }),
    );
    assert.equal(ipLimited.status, 429);
    assert.ok(Number(ipLimited.headers.get('retry-after')) >= 1);

    // Link 10 already hit once; 2nd from another IP succeeds; 3rd on link 10 hits per-link limit.
    assert.equal(
      (await handlers.POST(makePostRequest(validPayload({ openLinkId: '10' }), { 'x-forwarded-for': '2.2.2.2' }))).status,
      200,
    );
    const linkLimited = await handlers.POST(
      makePostRequest(validPayload({ openLinkId: '10' }), { 'x-forwarded-for': '3.3.3.3' }),
    );
    assert.equal(linkLimited.status, 429);
    assert.ok(Number(linkLimited.headers.get('retry-after')) >= 1);

    // 4th total request succeeds, 5th hits global burst cap.
    assert.equal(
      (await handlers.POST(makePostRequest(validPayload({ openLinkId: '99' }), { 'x-forwarded-for': '4.4.4.4' }))).status,
      200,
    );
    const globalLimited = await handlers.POST(
      makePostRequest(validPayload({ openLinkId: '100' }), { 'x-forwarded-for': '5.5.5.5' }),
    );
    assert.equal(globalLimited.status, 429);

    // After window elapses, requests are allowed again.
    clock += 61_000;
    assert.equal(
      (await handlers.POST(makePostRequest(validPayload({ openLinkId: '10' }), { 'x-forwarded-for': '1.1.1.1' }))).status,
      200,
    );
  });

  it('junk signatures for a public link ID do not lock that link for the real recipient', async () => {
    const { client, state } = createFakeChain(testAccount.address);
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
      rateLimits: { linkMax: 1 },
    });
    state.simulateError = Object.assign(new Error('InvalidSignature'), { data: { errorName: 'InvalidSignature' } });
    for (let i = 0; i < 3; i++) {
      const res = await handlers.POST(
        makePostRequest(validPayload({ openLinkId: '55' }), { 'x-forwarded-for': `198.51.100.${i + 1}` }),
      );
      assert.equal(res.status, 400);
    }
    assert.equal(state.submittedTxs.length, 0);
    state.simulateError = undefined;
    const ok = await handlers.POST(
      makePostRequest(validPayload({ openLinkId: '55' }), { 'x-forwarded-for': '198.51.100.50' }),
    );
    assert.equal(ok.status, 200);
    assert.equal(state.submittedTxs.length, 1);
  });

  it('rejects a second concurrent claim for the same link with 409 CLAIM_IN_PROGRESS and sends one tx', async () => {
    const { client, state } = createFakeChain(testAccount.address);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    state.onSend = async () => {
      await gate;
      return SAMPLE_TX_HASH;
    };
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });
    const first = handlers.POST(makePostRequest(validPayload({ openLinkId: '77' }), { 'x-forwarded-for': '1.1.1.1' }));
    await new Promise((r) => setTimeout(r, 20));
    const second = await handlers.POST(
      makePostRequest(validPayload({ openLinkId: '77' }), { 'x-forwarded-for': '2.2.2.2' }),
    );
    assert.equal(second.status, 409);
    assert.equal(((await second.json()) as { code: string }).code, 'CLAIM_IN_PROGRESS');
    release();
    assert.equal((await first).status, 200);
    assert.equal(state.submittedTxs.length, 1);
  });

  it('returns 404 for unknown link, 409 for claimed/reclaimed, and 410 for expired without spending gas', async () => {
    const unknownErr = Object.assign(new Error('UnknownLink'), { data: { errorName: 'UnknownLink' } });

    const cases: Array<{
      name: string;
      link: OpenClaimLinkRecord | Error;
      expectedStatus: number;
      expectedCode: string;
    }> = [
      { name: 'unknown', link: unknownErr, expectedStatus: 404, expectedCode: 'LINK_NOT_FOUND' },
      {
        name: 'claimed',
        link: { sender: SAMPLE_SENDER, claimSigner: SAMPLE_SIGNER, expiresAt: BASE_NOW_SEC + 3600n, claimed: true, reclaimed: false },
        expectedStatus: 409,
        expectedCode: 'LINK_ALREADY_CLAIMED',
      },
      {
        name: 'reclaimed',
        link: { sender: SAMPLE_SENDER, claimSigner: SAMPLE_SIGNER, expiresAt: BASE_NOW_SEC + 3600n, claimed: false, reclaimed: true },
        expectedStatus: 409,
        expectedCode: 'LINK_RETURNED',
      },
      {
        name: 'expired',
        link: { sender: SAMPLE_SENDER, claimSigner: SAMPLE_SIGNER, expiresAt: BASE_NOW_SEC - 1n, claimed: false, reclaimed: false },
        expectedStatus: 410,
        expectedCode: 'LINK_EXPIRED',
      },
    ];

    for (const c of cases) {
      const { client, state } = createFakeChain(testAccount.address, { link: c.link });
      const handlers = createRelayHandlers({
        relayerAddress: testAccount.address,
        routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
        chainClient: client,
        now: () => BASE_NOW_MS,
      });

      const res = await handlers.POST(makePostRequest(validPayload()));
      assert.equal(res.status, c.expectedStatus, c.name);
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal(body.code, c.expectedCode, c.name);
      assert.equal(state.submittedTxs.length, 0, `${c.name} must not submit tx`);
    }
  });

  it('returns 400 CLAIM_REJECTED when simulation reverts', async () => {
    const revertErr = Object.assign(new Error('ContractFunctionExecutionError'), {
      name: 'ContractFunctionExecutionError',
      cause: Object.assign(new Error('reverted'), {
        name: 'ContractFunctionRevertedError',
        data: { errorName: 'InvalidSignature' },
      }),
    });

    const { client, state } = createFakeChain(testAccount.address, { simulateError: revertErr });
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const res = await handlers.POST(makePostRequest(validPayload()));
    assert.equal(res.status, 400);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.code, 'CLAIM_REJECTED');
    assert.equal(state.submittedTxs.length, 0);
  });

  it('returns 503 RELAY_LOW_BALANCE when relayer balance is below gasCap * gasPrice', async () => {
    const { client, state } = createFakeChain(testAccount.address, {
      balance: GAS_CAP * MIN_LIVE_FEE_WEI - 1n,
      gasPrice: 50_000_000n,
    });
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const res = await handlers.POST(makePostRequest(validPayload()));
    assert.equal(res.status, 503);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.code, 'RELAY_LOW_BALANCE');
    assert.equal(state.submittedTxs.length, 0);
  });

  it('happy path submits legacy tx with gasPrice >= 0.2 gwei and gas <= 950000 and returns confirmed payload', async () => {
    const { client, state } = createFakeChain(testAccount.address, {
      gasPrice: 50_000_000n, // 0.05 gwei -> must floor to 0.2 gwei
      estimatedGas: 645_756n,
      receiptIdInLog: 88n,
    });
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const res = await handlers.POST(makePostRequest(validPayload({ openLinkId: '7' })));
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal(body.txHash, SAMPLE_TX_HASH);
    assert.equal(body.openLinkId, '7');
    assert.equal(body.recipient, SAMPLE_RECIPIENT);
    assert.equal(body.receiptId, '88');
    assert.equal(body.gasPaidByRelay, true);
    assert.equal(body.status, 'confirmed');
    assert.equal(body.explorerUrl, `https://testnet.bscscan.com/tx/${SAMPLE_TX_HASH}`);

    assert.equal(state.submittedTxs.length, 1);
    const tx = state.submittedTxs[0];
    assert.equal(tx.type, 'legacy');
    assert.equal(tx.routerAddress, DEPLOYED_POCKET_ROUTER_ADDRESS);
    assert.ok(tx.gasPrice >= MIN_LIVE_FEE_WEI);
    assert.equal(tx.gasPrice, MIN_LIVE_FEE_WEI);
    assert.ok(tx.gas >= 645_756n && tx.gas <= GAS_CAP);
  });

  it('clamps buffered gas limit to 950000 while keeping >= estimate and preserves higher network gasPrice', async () => {
    const { client, state } = createFakeChain(testAccount.address, {
      gasPrice: 500_000_000n, // 0.5 gwei > 0.2 gwei floor
      estimatedGas: 850_000n, // * 1.2 = 1,020,000 -> clamps to 950,000
    });
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const res = await handlers.POST(makePostRequest(validPayload()));
    assert.equal(res.status, 200);
    assert.equal(state.submittedTxs[0].gasPrice, 500_000_000n);
    assert.equal(state.submittedTxs[0].gas, GAS_CAP);
  });

  it('returns 202 pending on receipt timeout and 409 on reverted mined tx', async () => {
    const timeoutErr = Object.assign(new Error('Timed out waiting for receipt'), {
      name: 'WaitForTransactionReceiptTimeoutError',
    });
    const { client: timeoutClient } = createFakeChain(testAccount.address, {
      receiptError: timeoutErr,
    });
    const timeoutHandlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: timeoutClient,
      now: () => BASE_NOW_MS,
    });

    const pendingRes = await timeoutHandlers.POST(makePostRequest(validPayload()));
    assert.equal(pendingRes.status, 202);
    const pendingBody = (await pendingRes.json()) as Record<string, unknown>;
    assert.equal(pendingBody.ok, true);
    assert.equal(pendingBody.txHash, SAMPLE_TX_HASH);
    assert.equal(pendingBody.status, 'pending');

    const { client: revertClient } = createFakeChain(testAccount.address, {
      receiptStatus: 'reverted',
    });
    const revertHandlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: revertClient,
      now: () => BASE_NOW_MS,
    });

    const revertedRes = await revertHandlers.POST(makePostRequest(validPayload()));
    assert.equal(revertedRes.status, 409);
    const revertedBody = (await revertedRes.json()) as Record<string, unknown>;
    assert.equal(revertedBody.code, 'TX_REVERTED');
  });

  it('serializes concurrent submissions with monotonically increasing nonces', async () => {
    let txCounter = 0;
    const { client, state } = createFakeChain(testAccount.address, {
      pendingNonce: 10,
      onSend: async () => {
        txCounter += 1;
        await new Promise((r) => setTimeout(r, 15));
        return `0x${String(txCounter).padStart(64, '0')}` as Hex;
      },
    });
    const handlers = createRelayHandlers({
      relayerAddress: testAccount.address,
      routerAddress: DEPLOYED_POCKET_ROUTER_ADDRESS,
      chainClient: client,
      now: () => BASE_NOW_MS,
    });

    const [r1, r2] = await Promise.all([
      handlers.POST(makePostRequest(validPayload({ openLinkId: '1' }), { 'x-forwarded-for': '10.0.0.1' })),
      handlers.POST(makePostRequest(validPayload({ openLinkId: '2' }), { 'x-forwarded-for': '10.0.0.2' })),
    ]);

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.deepEqual(
      state.submittedTxs.map((t) => t.nonce),
      [10, 11],
    );
  });
});
