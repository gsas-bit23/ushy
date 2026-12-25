'use client';

import { ShieldCheck } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import {
  disableNym,
  enableNym,
  getNymState,
  initNymFromStorage,
  retryNym,
  subscribeNym,
  type NymState,
} from '@/lib/nymMix';

const SERVER_STATE: NymState = { status: 'off', message: null, setupMs: null, lastCheckMs: null };

export function NymPrivacyToggle() {
  const state = useSyncExternalStore(subscribeNym, getNymState, () => SERVER_STATE);

  useEffect(() => {
    initNymFromStorage();
  }, []);

  const enabled = state.status !== 'off';

  let statusText = 'Off. Your browser connects directly.';
  if (state.status === 'connecting') statusText = 'Connecting to the Nym mixnet…';
  if (state.status === 'on') {
    statusText = `On. Test request reached BSC Testnet in ${((state.lastCheckMs ?? 0) / 1000).toFixed(1)}s.`;
  }
  if (state.status === 'error') statusText = 'Could not connect. Requests are paused, not sent directly.';

  return (
    <section
      aria-label="Hide IP with Nym"
      className="mt-10 rounded-[24px] border border-border-soft bg-surface p-5 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-dark">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Hide IP (Nym mixnet)</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
              Routes this site&apos;s network requests through Nym so servers don&apos;t see your IP. Slower. Your wallet
              app still uses its own connection.
            </p>
            <p
              className={`mt-1.5 text-xs font-medium ${
                state.status === 'on' ? 'text-sage-dark' : state.status === 'error' ? 'text-red-700' : 'text-ink-muted'
              }`}
              role="status"
            >
              {statusText}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Hide IP (Nym mixnet)"
          onClick={() => {
            if (enabled) void disableNym();
            else void enableNym();
          }}
          className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors ${
            enabled ? 'bg-sage' : 'bg-surface-muted'
          }`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-xs transition-all ${
              enabled ? 'left-6' : 'left-1'
            }`}
          />
        </button>
      </div>
      {state.status === 'error' && (
        <button
          type="button"
          onClick={() => void retryNym()}
          className="mt-3 rounded-full border border-border-soft bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:border-ink/30"
        >
          Try again
        </button>
      )}
    </section>
  );
}
