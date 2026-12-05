import type { UsageEvent } from '../types.js';

interface CodexUsageSnap {
  input_tokens?: number;
  cached_input_tokens?: number;
  cache_write_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
  total_tokens?: number;
}

/**
 * Pure parser for Codex CLI / Desktop rollout JSONL (`~/.codex/sessions/.../*.jsonl`).
 *
 * Important details:
 * - Tracks `session_meta.payload.session_id` and `turn_context.payload.model`.
 * - Codex emits `event_msg` with `payload.type === "token_count"` containing both cumulative
 *   `total_token_usage` and per-turn `last_token_usage`, sometimes emitting duplicate consecutive
 *   snapshots with the exact same `total_token_usage`. We deduplicate consecutive snapshots using
 *   `total_token_usage` deltas (falling back to `last_token_usage`).
 * - In OpenAI/Codex format, `cached_input_tokens` is included inside `input_tokens`, so uncached
 *   input tokens = `Math.max(0, input_tokens - cached_input_tokens)`.
 */
function resolveCodexAgent(originator: unknown, source: unknown): string {
  const orig = typeof originator === 'string' ? originator.trim().toLowerCase() : '';
  const src = typeof source === 'string' ? source.trim().toLowerCase() : '';
  if (orig.includes('desktop')) return 'Codex Desktop';
  if (orig.includes('vscode') || orig.includes('cursor') || orig.includes('windsurf') || orig.includes('ide') || src === 'vscode') {
    return 'Codex IDE';
  }
  if (orig.includes('cli') || src === 'cli') return 'Codex CLI';
  return 'Codex';
}

export function parseCodexJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const events: UsageEvent[] = [];
  let skippedLines = 0;

  let currentModel = 'codex';
  let currentSessionId = fallbackSessionId;
  let currentAgent = 'Codex';

  let prevTotalKey = '';
  let hasSeenTotal = false;
  let prevTotalIn = 0;
  let prevTotalCached = 0;
  let prevTotalCacheWrite = 0;
  let prevTotalOut = 0;
  let prevTotalReasoning = 0;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line || line[0] !== '{') continue;
    // Fast pre-filter before JSON.parse
    if (
      !line.includes('"token_count"') &&
      !line.includes('"turn_context"') &&
      !line.includes('"session_meta"')
    ) {
      continue;
    }

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    const type = obj.type;
    const payload = obj.payload as Record<string, unknown> | undefined;
    if (!payload) continue;

    if (type === 'session_meta') {
      if (typeof payload.session_id === 'string' && payload.session_id) {
        currentSessionId = payload.session_id;
      } else if (typeof payload.id === 'string' && payload.id) {
        currentSessionId = payload.id;
      }
      if (typeof payload.model === 'string' && payload.model) {
        currentModel = payload.model;
      }
      if (payload.originator || payload.source) {
        currentAgent = resolveCodexAgent(payload.originator, payload.source);
      }
      continue;
    }

    if (type === 'turn_context') {
      if (typeof payload.model === 'string' && payload.model) {
        currentModel = payload.model;
      }
      continue;
    }

    if (type === 'event_msg' && payload.type === 'token_count') {
      const info = payload.info as Record<string, unknown> | undefined;
      if (!info) continue;

      const ts = typeof obj.timestamp === 'string' ? obj.timestamp : '';
      if (!ts || !Number.isFinite(Date.parse(ts))) continue;

      const totalUsage = info.total_token_usage as CodexUsageSnap | undefined;
      const lastUsage = info.last_token_usage as CodexUsageSnap | undefined;

      let rawIn = 0;
      let cached = 0;
      let cacheWrite = 0;
      let out = 0;
      let reasoning = 0;

      if (totalUsage && typeof totalUsage.total_tokens === 'number') {
        const key = `${totalUsage.input_tokens ?? 0}|${totalUsage.cached_input_tokens ?? 0}|${totalUsage.output_tokens ?? 0}|${totalUsage.total_tokens}`;
        if (key === prevTotalKey) {
          continue; // duplicate consecutive snapshot
        }
        prevTotalKey = key;

        const tIn = totalUsage.input_tokens ?? 0;
        const tCached = totalUsage.cached_input_tokens ?? 0;
        const tCacheWrite = totalUsage.cache_write_input_tokens ?? 0;
        const tOut = totalUsage.output_tokens ?? 0;
        const tReasoning = totalUsage.reasoning_output_tokens ?? 0;

        // Forked or resumed rollouts start with cumulative parent totals on their
        // very first `token_count` event; use `last_token_usage` for that turn and
        // establish the baseline from `total_token_usage` to prevent huge overcounts.
        const isInheritedBaseline =
          !hasSeenTotal &&
          lastUsage !== undefined &&
          typeof lastUsage.total_tokens === 'number' &&
          totalUsage.total_tokens > lastUsage.total_tokens;

        if (isInheritedBaseline && lastUsage) {
          rawIn = lastUsage.input_tokens ?? 0;
          cached = lastUsage.cached_input_tokens ?? 0;
          cacheWrite = lastUsage.cache_write_input_tokens ?? 0;
          out = lastUsage.output_tokens ?? 0;
          reasoning = lastUsage.reasoning_output_tokens ?? 0;
        } else if (tIn >= prevTotalIn && tOut >= prevTotalOut) {
          rawIn = tIn - prevTotalIn;
          cached = Math.max(0, tCached - prevTotalCached);
          cacheWrite = Math.max(0, tCacheWrite - prevTotalCacheWrite);
          out = tOut - prevTotalOut;
          reasoning = Math.max(0, tReasoning - prevTotalReasoning);
        } else if (lastUsage) {
          rawIn = lastUsage.input_tokens ?? 0;
          cached = lastUsage.cached_input_tokens ?? 0;
          cacheWrite = lastUsage.cache_write_input_tokens ?? 0;
          out = lastUsage.output_tokens ?? 0;
          reasoning = lastUsage.reasoning_output_tokens ?? 0;
        }

        hasSeenTotal = true;
        prevTotalIn = tIn;
        prevTotalCached = tCached;
        prevTotalCacheWrite = tCacheWrite;
        prevTotalOut = tOut;
        prevTotalReasoning = tReasoning;
      } else if (lastUsage) {
        rawIn = lastUsage.input_tokens ?? 0;
        cached = lastUsage.cached_input_tokens ?? 0;
        cacheWrite = lastUsage.cache_write_input_tokens ?? 0;
        out = lastUsage.output_tokens ?? 0;
        reasoning = lastUsage.reasoning_output_tokens ?? 0;
      } else {
        continue;
      }

      const uncachedIn = Math.max(0, rawIn - cached);
      if (uncachedIn + out + cached + cacheWrite === 0) continue;

      events.push({
        timestamp: ts,
        source: 'codex',
        agent: currentAgent,
        model: currentModel,
        inputTokens: uncachedIn,
        outputTokens: out,
        cacheReadTokens: cached,
        cacheWriteTokens: cacheWrite,
        reasoningTokens: reasoning,
        status: 200,
        sessionId: currentSessionId,
      });
    }
  }

  return { events, skippedLines };
}
