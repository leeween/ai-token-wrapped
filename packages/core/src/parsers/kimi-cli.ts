import type { UsageEvent } from '../types.js';

function toNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

function parseTimestamp(raw: unknown): string | null {
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Kimi wire.jsonl typically logs Unix epoch seconds as floats (e.g. 1765001234.567)
    const ms = raw < 1e11 ? Math.round(raw * 1000) : Math.round(raw);
    return new Date(ms).toISOString();
  }
  return null;
}

export interface KimiParseOptions {
  isSubagent?: boolean;
}

/**
 * Pure parser for Kimi CLI / Kimi Code CLI wire event stream logs
 * (`~/.kimi/sessions/**\/wire.jsonl` and `~/.kimi-code/sessions/**\/wire.jsonl`).
 *
 * Handles `StatusUpdate` and `usage.record` events in both snake_case
 * (`token_usage.input_other`, `input_cache_read`, `input_cache_creation`, `output`)
 * and camelCase (`inputOther`, `inputCacheRead`, `inputCacheCreation`, `output`).
 */
export function parseKimiWireJsonlText(
  text: string,
  fallbackSessionId?: string,
  options?: KimiParseOptions,
): { events: UsageEvent[]; skippedLines: number } {
  const byMessageId = new Map<string, UsageEvent>();
  const anonymous: UsageEvent[] = [];
  let skippedLines = 0;

  let currentModel = 'kimi';
  let currentProvider: string | undefined;
  let currentSessionId = fallbackSessionId;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;

    if (
      !trimmed.includes('token_usage') &&
      !trimmed.includes('tokenUsage') &&
      !trimmed.includes('StatusUpdate') &&
      !trimmed.includes('usage.record') &&
      !trimmed.includes('"model"') &&
      !trimmed.includes('"session_id"') &&
      !trimmed.includes('"sessionId"')
    ) {
      continue;
    }

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    // Unwrap wire envelope `{ timestamp, message: { type, payload } }` or flat `{ timestamp, type, payload }`
    const inner = (obj.message && typeof obj.message === 'object'
      ? obj.message
      : obj) as Record<string, unknown>;
    const payload = (inner.payload && typeof inner.payload === 'object'
      ? inner.payload
      : inner.data && typeof inner.data === 'object'
        ? inner.data
        : inner) as Record<string, unknown>;

    const sessCandidate =
      (typeof obj.session_id === 'string' && obj.session_id) ||
      (typeof obj.sessionId === 'string' && obj.sessionId) ||
      (typeof payload.session_id === 'string' && payload.session_id) ||
      (typeof payload.sessionId === 'string' && payload.sessionId);
    if (sessCandidate) currentSessionId = sessCandidate;

    const modelCandidate =
      (typeof payload.model === 'string' && payload.model.trim()) ||
      (typeof payload.model_name === 'string' && payload.model_name.trim()) ||
      (typeof inner.model === 'string' && inner.model.trim()) ||
      (typeof obj.model === 'string' && obj.model.trim());
    if (modelCandidate) currentModel = modelCandidate;

    const providerCandidate =
      (typeof payload.provider === 'string' && payload.provider.trim()) ||
      (typeof inner.provider === 'string' && inner.provider.trim()) ||
      (typeof obj.provider === 'string' && obj.provider.trim());
    if (providerCandidate) currentProvider = providerCandidate;

    const eventType = typeof inner.type === 'string' ? inner.type : typeof obj.type === 'string' ? obj.type : '';
    const usage = (payload.token_usage ??
      payload.tokenUsage ??
      (eventType === 'StatusUpdate' || eventType === 'usage.record' ? payload.usage : undefined) ??
      obj.token_usage ??
      obj.tokenUsage) as Record<string, unknown> | undefined;

    if (!usage || typeof usage !== 'object') continue;

    // Skip session-level aggregate summaries if explicitly marked as cumulative
    if (payload.scope === 'session' || payload.cumulative === true) continue;

    const ts = parseTimestamp(obj.timestamp ?? inner.timestamp ?? payload.timestamp ?? obj.time);
    if (!ts) continue;

    const inputTokens = toNum(
      usage.input_other ??
        usage.inputOther ??
        usage.input_tokens ??
        usage.inputTokens ??
        usage.prompt_tokens,
    );
    const outputTokens = toNum(
      usage.output ?? usage.output_tokens ?? usage.outputTokens ?? usage.completion_tokens,
    );
    const cacheReadTokens = toNum(
      usage.input_cache_read ??
        usage.inputCacheRead ??
        usage.cache_read_input_tokens ??
        usage.cacheReadTokens,
    );
    const cacheWriteTokens = toNum(
      usage.input_cache_creation ??
        usage.inputCacheCreation ??
        usage.cache_creation_input_tokens ??
        usage.cacheWriteTokens,
    );
    const outDetails = usage.output_tokens_details as Record<string, unknown> | undefined;
    const reasoningTokens = toNum(
      usage.reasoning ??
        usage.reasoning_tokens ??
        usage.reasoningTokens ??
        outDetails?.reasoning_tokens,
    );

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens === 0) {
      skippedLines++;
      continue;
    }

    const messageId =
      (typeof payload.message_id === 'string' && payload.message_id) ||
      (typeof payload.messageId === 'string' && payload.messageId) ||
      (typeof payload.request_id === 'string' && payload.request_id) ||
      (typeof inner.id === 'string' && inner.id) ||
      undefined;

    const isSubagent =
      options?.isSubagent === true ||
      payload.is_subagent === true ||
      payload.isSubagent === true
        ? true
        : undefined;

    const ev: UsageEvent = {
      timestamp: ts,
      source: 'kimi-cli',
      agent: 'Kimi CLI',
      provider: currentProvider,
      model: modelCandidate || currentModel,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      status: 200,
      sessionId: currentSessionId,
      messageId,
      isSubagent,
    };

    if (messageId) {
      const existing = byMessageId.get(messageId);
      if (!existing) {
        byMessageId.set(messageId, ev);
      } else {
        existing.inputTokens = Math.max(existing.inputTokens, ev.inputTokens);
        existing.outputTokens = Math.max(existing.outputTokens, ev.outputTokens);
        existing.cacheReadTokens = Math.max(existing.cacheReadTokens, ev.cacheReadTokens);
        existing.cacheWriteTokens = Math.max(existing.cacheWriteTokens, ev.cacheWriteTokens);
        existing.reasoningTokens = Math.max(existing.reasoningTokens, ev.reasoningTokens);
        if (ev.model !== 'kimi') existing.model = ev.model;
      }
    } else {
      anonymous.push(ev);
    }
  }

  return { events: [...byMessageId.values(), ...anonymous], skippedLines };
}
