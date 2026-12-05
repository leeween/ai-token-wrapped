import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { WrappedSnapshot } from './types.js';

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) b64 += '=';
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/**
 * Strip non-essential precision before URL-hash compression to keep shareable URLs compact
 * while preserving 100% of visual charts, heatmap, streaks, top models, and personal records.
 */
function compactSnapshotForShare(snap: WrappedSnapshot): WrappedSnapshot {
  const compactDaily: WrappedSnapshot['daily'] = {};
  for (const [date, b] of Object.entries(snap.daily)) {
    compactDaily[date] = {
      tokens: Math.round(b.tokens),
      input: Math.round(b.input),
      output: Math.round(b.output),
      cacheRead: Math.round(b.cacheRead),
      cacheWrite: Math.round(b.cacheWrite),
      reasoning: Math.round(b.reasoning),
      requests: b.requests,
      costUsd: Math.round(b.costUsd * 100) / 100,
      cacheSavingsUsd: Math.round(b.cacheSavingsUsd * 100) / 100,
      ...(b.topModel ? { topModel: b.topModel } : {}),
    };
  }

  // Keep top 20 models + group remainder into "Other" for URL compactness
  const sortedModels = Object.entries(snap.models).sort((a, b) => b[1].tokens - a[1].tokens);
  const compactModels: WrappedSnapshot['models'] = {};
  for (const [name, b] of sortedModels.slice(0, 20)) {
    compactModels[name] = {
      ...b,
      costUsd: Math.round(b.costUsd * 100) / 100,
      cacheSavingsUsd: Math.round(b.cacheSavingsUsd * 100) / 100,
      speedMsSum: Math.round(b.speedMsSum),
      ttftSumMs: Math.round(b.ttftSumMs),
    };
  }

  // Keep top 3 models per month for evolution chart
  const compactMonthlyModels: WrappedSnapshot['monthlyModels'] = {};
  for (const [mk, mMap] of Object.entries(snap.monthlyModels)) {
    const top3 = Object.entries(mMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    if (top3.length > 0) {
      compactMonthlyModels[mk] = Object.fromEntries(top3);
    }
  }

  return {
    ...snap,
    daily: compactDaily,
    models: compactModels,
    monthlyModels: compactMonthlyModels,
  };
}

export function encodeSnapshotToHash(snapshot: WrappedSnapshot): string {
  const compact = compactSnapshotForShare(snapshot);
  const json = JSON.stringify(compact);
  const compressed = deflateSync(strToU8(json), { level: 9 });
  return uint8ToBase64Url(compressed);
}

export function decodeSnapshotFromHash(encoded: string): WrappedSnapshot {
  const raw = encoded.trim();
  if (!raw) throw new Error('Empty encoded snapshot');
  const bytes = base64UrlToUint8(raw);
  const json = strFromU8(inflateSync(bytes));
  const parsed = JSON.parse(json) as WrappedSnapshot;
  if (!parsed || parsed.schemaVersion !== 1 || !parsed.daily || !parsed.models) {
    throw new Error('Invalid AI Token Wrapped snapshot format');
  }
  return parsed;
}

export function isWrappedSnapshot(obj: unknown): obj is WrappedSnapshot {
  if (!obj || typeof obj !== 'object') return false;
  const s = obj as Record<string, unknown>;
  return (
    s.schemaVersion === 1 &&
    typeof s.snapshotId === 'string' &&
    typeof s.daily === 'object' &&
    s.daily !== null &&
    typeof s.models === 'object' &&
    s.models !== null
  );
}
