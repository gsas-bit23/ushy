// Opt-in Nym mixnet routing for requests made by the Ushy website itself.
// Default OFF. When ON, matching requests go through @nymproject/mix-fetch and
// NEVER silently fall back to a direct request: if the mixnet is unavailable the
// request fails and the UI says so.

export type NymStatus = 'off' | 'connecting' | 'on' | 'error';

export interface NymState {
  status: NymStatus;
  message: string | null;
  setupMs: number | null;
  lastCheckMs: number | null;
}

type MixFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const STORAGE_KEY = 'ushy.nym.v1';
const BSC_RPC_HOSTS = new Set([
  'data-seed-prebsc-1-s1.bnbchain.org',
  'data-seed-prebsc-2-s1.bnbchain.org',
  'bsc-testnet-dataseed.bnbchain.org',
]);
const ZAMA_RELAYER_HOST = 'relayer.testnet.zama.org';

let state: NymState = { status: 'off', message: null, setupMs: null, lastCheckMs: null };
const listeners = new Set<() => void>();
let mixFetchFn: MixFetch | null = null;
let disconnectFn: (() => Promise<void>) | null = null;
let connectPromise: Promise<void> | null = null;
let nativeFetch: typeof fetch | null = null;
let installed = false;

function emit() {
  for (const l of listeners) l();
}

function setState(next: Partial<NymState>) {
  state = { ...state, ...next };
  emit();
}

export function getNymState(): NymState {
  return state;
}

export function subscribeNym(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function urlOf(input: RequestInfo | URL): URL | null {
  try {
    if (typeof input === 'string') return new URL(input, window.location.href);
    if (input instanceof URL) return input;
    return new URL(input.url, window.location.href);
  } catch {
    return null;
  }
}

/** Requests the website makes that reveal the user's IP to an RPC, the Zama relayer, or our own API. */
export function shouldRouteThroughNym(input: RequestInfo | URL): boolean {
  const url = urlOf(input);
  if (!url) return false;
  if (BSC_RPC_HOSTS.has(url.hostname)) return true;
  if (url.hostname === ZAMA_RELAYER_HOST) return true;
  if (url.origin === window.location.origin && url.pathname.startsWith('/api/')) return true;
  return false;
}

function installFetchWrapper() {
  if (installed || typeof window === 'undefined') return;
  nativeFetch = window.fetch.bind(window);
  const wrapped: typeof fetch = async (input, init) => {
    if (state.status === 'off' || !shouldRouteThroughNym(input)) {
      return nativeFetch!(input, init);
    }
    if (state.status !== 'on' || !mixFetchFn) {
      throw new TypeError(
        state.status === 'connecting'
          ? 'Nym mixnet is still connecting. Please wait.'
          : 'Nym mixnet is unavailable. Turn off Hide IP to use a direct connection.',
      );
    }
    // mix-fetch ignores browser-only fields such as mode/credentials; CORS does not apply inside the tunnel.
    const req = input instanceof Request ? input : null;
    const method = init?.method ?? req?.method ?? 'GET';
    const headers = init?.headers ?? req?.headers;
    let body = init?.body ?? undefined;
    if (body === undefined && req && method !== 'GET' && method !== 'HEAD') {
      body = await req.clone().text();
    }
    const url = urlOf(input)!.toString();
    return mixFetchFn(url, { method, headers, body, signal: init?.signal ?? req?.signal ?? undefined });
  };
  window.fetch = wrapped;
  installed = true;
}

async function connect(): Promise<void> {
  if (connectPromise) return connectPromise;
  connectPromise = (async () => {
    setState({ status: 'connecting', message: null });
    const t0 = performance.now();
    try {
      const mod = await import('@nymproject/mix-fetch');
      await mod.setupMixTunnel();
      mixFetchFn = mod.mixFetch as MixFetch;
      disconnectFn = mod.disconnectMixTunnel as () => Promise<void>;
      // Real connection test through the mixnet against the BSC Testnet RPC.
      const t1 = performance.now();
      const res = await mixFetchFn('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
        signal: AbortSignal.timeout(90_000),
      });
      const json = (await res.json()) as { result?: string };
      if (!res.ok || json.result !== '0x61') throw new Error('Mixnet test request did not reach BSC Testnet.');
      setState({
        status: 'on',
        message: null,
        setupMs: Math.round(performance.now() - t0),
        lastCheckMs: Math.round(performance.now() - t1),
      });
    } catch (err) {
      mixFetchFn = null;
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Could not connect to the Nym mixnet.',
      });
    } finally {
      connectPromise = null;
    }
  })();
  return connectPromise;
}

export async function enableNym(): Promise<void> {
  installFetchWrapper();
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // ignore storage failures
  }
  await connect();
}

export async function disableNym(): Promise<void> {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  mixFetchFn = null;
  setState({ status: 'off', message: null });
  if (disconnectFn) {
    try {
      await disconnectFn();
    } catch {
      // ignore
    }
    disconnectFn = null;
  }
}

export async function retryNym(): Promise<void> {
  installFetchWrapper();
  await connect();
}

/** Called once on the client at startup: restores the saved opt-in. */
export function initNymFromStorage(): void {
  if (typeof window === 'undefined') return;
  installFetchWrapper();
  let saved = false;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    saved = false;
  }
  if (saved && state.status === 'off') void connect();
}
