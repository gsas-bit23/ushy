import type { Hex } from 'viem';

export type ParsedClaimFragment =
  | {
      type: 'open';
      openLinkId: bigint;
      ephemeralKey: Hex;
    }
  | {
      type: 'bound';
      linkId: bigint;
      secret: Hex;
    };

const HEX_32_BYTES_RE = /^0x[0-9a-fA-F]{64}$/;

/**
 * Builds a shareable URL where the ephemeral key or secret lives strictly inside `#fragment`.
 * Browsers never transmit `#fragment` to servers, proxies, or Referer headers.
 */
export function buildOpenClaimUrl(origin: string, openLinkId: bigint, ephemeralKey: Hex): string {
  const fragment = new URLSearchParams({
    type: 'open',
    id: openLinkId.toString(),
    k: ephemeralKey,
  }).toString();
  return `${origin}/claim#${fragment}`;
}

export function buildBoundClaimUrl(origin: string, linkId: bigint, secret: Hex): string {
  const fragment = new URLSearchParams({
    type: 'bound',
    id: linkId.toString(),
    s: secret,
  }).toString();
  return `${origin}/claim#${fragment}`;
}

/**
 * Parses `window.location.hash` strictly on the client.
 * Returns null if the fragment is missing or malformed.
 */
export function parseClaimHash(hash: string): ParsedClaimFragment | null {
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed) return null;

  const params = new URLSearchParams(trimmed);
  const type = params.get('type');
  const idRaw = params.get('id');
  if (!idRaw || !/^\d+$/.test(idRaw)) return null;

  if (type === 'open') {
    const k = params.get('k');
    if (!k || !HEX_32_BYTES_RE.test(k)) return null;
    return {
      type: 'open',
      openLinkId: BigInt(idRaw),
      ephemeralKey: k as Hex,
    };
  }

  if (type === 'bound') {
    const s = params.get('s');
    if (!s || !HEX_32_BYTES_RE.test(s)) return null;
    return {
      type: 'bound',
      linkId: BigInt(idRaw),
      secret: s as Hex,
    };
  }

  return null;
}
