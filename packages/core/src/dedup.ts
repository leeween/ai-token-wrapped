import type { UsageEvent } from './types.js';

interface GatewaySessionSlot {
  ms: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  used: boolean;
}

/**
 * Single-machine cross-source deduplication.
 *
 * Strategy (matching Magpie's own gateway + native session semantics):
 * 1. Gateway events (Magpie / CSV) are authoritative because they carry full
 *    timing (latencyMs, ttftMs), status codes, and actual served models.
 *    Gateway self-dedup uses `messageId` (`response_id`), then `requestId` (`rid`),
 *    so rapid same-second 429s without a `response_id` are never falsely dropped.
 * 2. Native session events (Antigravity, Pi, Claude Code, Codex, Gemini CLI,
 *    OpenCode, Cline/Roo) are skipped if:
 *    - their `messageId` already appeared in Magpie (`response_id`), OR
 *    - within the same `sessionId`, an unconsumed gateway event matches this call
 *      (exact token triple within ±10 min, or matching output + near-total tokens
 *      within ±3 min, or timestamp within ±30s). This avoids dropping direct
 *      (non-gateway) calls that happen to share a session with gateway calls.
 * 3. Remaining native events fill in all historical and non-gateway usage cleanly.
 */
export function deduplicateEvents(events: UsageEvent[]): {
  events: UsageEvent[];
  removedDuplicates: number;
} {
  if (events.length === 0) return { events: [], removedDuplicates: 0 };

  const gatewayMessageIds = new Set<string>();
  const gatewaySessionSlots = new Map<string, GatewaySessionSlot[]>();

  const gatewayEvents: UsageEvent[] = [];
  const nativeEvents: UsageEvent[] = [];

  for (const ev of events) {
    if (ev.source === 'magpie' || ev.source === 'csv') {
      gatewayEvents.push(ev);
    } else {
      nativeEvents.push(ev);
    }
  }

  // Deduplicate gateway events themselves if both Magpie usage.jsonl and CSV were loaded
  const seenGatewayKeys = new Set<string>();
  const uniqueGateway: UsageEvent[] = [];
  let removedDuplicates = 0;

  for (const ev of gatewayEvents) {
    const key = ev.messageId
      ? `msg:${ev.messageId}`
      : ev.requestId
        ? `req:${ev.requestId}`
        : `gw:${ev.timestamp}|${ev.model}|${ev.inputTokens}|${ev.outputTokens}|${ev.cacheReadTokens}`;
    if (seenGatewayKeys.has(key)) {
      removedDuplicates++;
      continue;
    }
    seenGatewayKeys.add(key);
    uniqueGateway.push(ev);

    if (ev.messageId) {
      gatewayMessageIds.add(ev.messageId);
    }
    if (ev.sessionId) {
      const ts = Date.parse(ev.timestamp);
      if (Number.isFinite(ts)) {
        const total =
          ev.inputTokens + ev.outputTokens + ev.cacheReadTokens + ev.cacheWriteTokens;
        let list = gatewaySessionSlots.get(ev.sessionId);
        if (!list) {
          list = [];
          gatewaySessionSlots.set(ev.sessionId, list);
        }
        list.push({
          ms: ts,
          inputTokens: ev.inputTokens,
          outputTokens: ev.outputTokens,
          cacheReadTokens: ev.cacheReadTokens,
          totalTokens: total,
          used: false,
        });
      }
    }
  }

  const EXACT_WINDOW_MS = 10 * 60 * 1000;
  const FUZZY_WINDOW_MS = 3 * 60 * 1000;
  const TIGHT_TS_WINDOW_MS = 30 * 1000;

  const consumeMatchingGatewaySlot = (ev: UsageEvent): boolean => {
    if (!ev.sessionId) return false;
    const slots = gatewaySessionSlots.get(ev.sessionId);
    if (!slots || slots.length === 0) return false;
    const ts = Date.parse(ev.timestamp);
    if (!Number.isFinite(ts)) return false;

    const total =
      ev.inputTokens + ev.outputTokens + ev.cacheReadTokens + ev.cacheWriteTokens;

    // Pass 1: exact token triple match within ±10 min (closest timestamp wins)
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]!;
      if (s.used) continue;
      const dist = Math.abs(ts - s.ms);
      if (dist > EXACT_WINDOW_MS) continue;
      if (
        s.inputTokens === ev.inputTokens &&
        s.outputTokens === ev.outputTokens &&
        s.cacheReadTokens === ev.cacheReadTokens &&
        dist < bestDist
      ) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      slots[bestIdx]!.used = true;
      return true;
    }

    // Pass 2: same outputTokens (>0) & close total tokens (within 5%) within ±3 min,
    // or tight timestamp proximity (±30s) when both carry tokens
    bestIdx = -1;
    bestDist = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]!;
      if (s.used || s.totalTokens === 0) continue;
      const dist = Math.abs(ts - s.ms);
      if (dist > FUZZY_WINDOW_MS) continue;
      const closeTokens =
        ev.outputTokens > 0 &&
        s.outputTokens === ev.outputTokens &&
        Math.abs(s.totalTokens - total) <= Math.max(500, total * 0.05);
      const tightTs = dist <= TIGHT_TS_WINDOW_MS;
      if ((closeTokens || tightTs) && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      slots[bestIdx]!.used = true;
      return true;
    }

    return false;
  };

  // Filter native events against gateway coverage + internal native duplicates
  const seenNativeKeys = new Set<string>();
  const uniqueNative: UsageEvent[] = [];

  for (const ev of nativeEvents) {
    if (ev.messageId && gatewayMessageIds.has(ev.messageId)) {
      removedDuplicates++;
      continue;
    }
    if (consumeMatchingGatewaySlot(ev)) {
      removedDuplicates++;
      continue;
    }

    const nativeKey = ev.messageId
      ? `nat:${ev.source}:${ev.messageId}`
      : `nat:${ev.source}:${ev.timestamp}|${ev.model}|${ev.inputTokens}|${ev.outputTokens}|${ev.cacheReadTokens}`;
    if (seenNativeKeys.has(nativeKey)) {
      removedDuplicates++;
      continue;
    }
    seenNativeKeys.add(nativeKey);
    uniqueNative.push(ev);
  }

  return {
    events: [...uniqueGateway, ...uniqueNative],
    removedDuplicates,
  };
}
