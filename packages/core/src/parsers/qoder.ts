import type { StopReasonKind, UsageEvent } from '../types.js';

function toNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

function parseTimestamp(raw: unknown): string | null {
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw < 1e11 ? Math.round(raw * 1000) : Math.round(raw);
    return new Date(ms).toISOString();
  }
  return null;
}

function normalizeStopReason(raw: unknown): StopReasonKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'tool_use' || s === 'tool_calls') return 'tool_use';
  if (s === 'end_turn' || s === 'stop' || s === 'completed') return 'end_turn';
  if (s === 'max_tokens' || s === 'length') return 'max_tokens';
  return 'other';
}

function extractUsage(u: Record<string, unknown>): {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
} {
  const promptDetails = u.prompt_tokens_details as Record<string, unknown> | undefined;
  const outDetails = (u.output_tokens_details ?? u.completion_tokens_details) as
    | Record<string, unknown>
    | undefined;

  const cacheReadTokens = toNum(
    u.cache_read_input_tokens ??
      u.cacheReadInputTokens ??
      u.cacheReadTokens ??
      promptDetails?.cached_tokens,
  );
  const cacheWriteTokens = toNum(
    u.cache_creation_input_tokens ?? u.cacheCreationInputTokens ?? u.cacheWriteTokens,
  );
  const rawInput = toNum(u.input_tokens ?? u.inputTokens);
  const rawPrompt = toNum(u.prompt_tokens ?? u.promptTokens);
  const inputTokens =
    rawInput > 0
      ? rawInput
      : cacheReadTokens > 0 && rawPrompt >= cacheReadTokens
        ? rawPrompt - cacheReadTokens
        : rawPrompt;
  const outputTokens = toNum(u.output_tokens ?? u.outputTokens ?? u.completion_tokens);
  const reasoningTokens = toNum(
    u.reasoning_tokens ??
      u.reasoningTokens ??
      outDetails?.thinking_tokens ??
      outDetails?.reasoning_tokens,
  );

  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens };
}

/**
 * Pure parser for Alibaba Qoder CLI JSONL session & segment logs:
 * - `~/.qoder/projects/<project>/<session-id>.jsonl`
 * - `~/.qoder/logs/sessions/<session-id>/segments/*.jsonl`
 *
 * Strict non-zero policy: Qoder CLI local `model.response.completed` events sometimes log
 * zeroed-out token counts in cloud-billed mode. Those records are skipped and counted in
 * `zeroTokenEvents` / `skippedLines` so averages and cost estimates are never polluted.
 */
export function parseQoderJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number; zeroTokenEvents: number } {
  const byMessageId = new Map<string, UsageEvent>();
  const anonymous: UsageEvent[] = [];
  let skippedLines = 0;
  let zeroTokenEvents = 0;

  let currentModel = 'qoder';
  let currentSessionId = fallbackSessionId;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;
    if (
      !trimmed.includes('model.response.completed') &&
      !trimmed.includes('"input_tokens"') &&
      !trimmed.includes('"inputTokens"') &&
      !trimmed.includes('"usage"') &&
      !trimmed.includes('"model"')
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

    const data = (obj.data && typeof obj.data === 'object' ? obj.data : undefined) as
      | Record<string, unknown>
      | undefined;
    const msg = (obj.message && typeof obj.message === 'object' ? obj.message : undefined) as
      | Record<string, unknown>
      | undefined;

    const sessCandidate =
      (typeof obj.session_id === 'string' && obj.session_id) ||
      (typeof obj.sessionId === 'string' && obj.sessionId) ||
      (typeof data?.session_id === 'string' && data.session_id) ||
      (typeof data?.sessionId === 'string' && data.sessionId);
    if (sessCandidate) currentSessionId = sessCandidate;

    const modelCandidate =
      (typeof data?.model === 'string' && data.model.trim()) ||
      (typeof msg?.model === 'string' && msg.model.trim()) ||
      (typeof obj.model === 'string' && obj.model.trim());
    if (modelCandidate) currentModel = modelCandidate;

    // Locate usage block
    let usageObj: Record<string, unknown> | undefined;
    if (obj.type === 'model.response.completed' && data) {
      usageObj = (data.usage && typeof data.usage === 'object' ? data.usage : data) as Record<
        string,
        unknown
      >;
    } else if (msg?.usage && typeof msg.usage === 'object') {
      usageObj = msg.usage as Record<string, unknown>;
    } else if (data?.usage && typeof data.usage === 'object') {
      usageObj = data.usage as Record<string, unknown>;
    } else if (obj.usage && typeof obj.usage === 'object') {
      usageObj = obj.usage as Record<string, unknown>;
    }

    if (!usageObj) continue;

    const tok = extractUsage(usageObj);
    const total =
      tok.inputTokens +
      tok.outputTokens +
      tok.cacheReadTokens +
      tok.cacheWriteTokens +
      tok.reasoningTokens;

    if (total === 0) {
      zeroTokenEvents++;
      skippedLines++;
      continue;
    }

    const ts = parseTimestamp(obj.timestamp ?? obj.time ?? data?.timestamp ?? msg?.timestamp);
    if (!ts) continue;

    const messageId =
      (typeof data?.response_id === 'string' && data.response_id) ||
      (typeof data?.id === 'string' && data.id) ||
      (typeof msg?.id === 'string' && msg.id) ||
      (typeof obj.request_id === 'string' && obj.request_id) ||
      undefined;

    const ev: UsageEvent = {
      timestamp: ts,
      source: 'qoder',
      agent: 'Qoder CLI',
      model: modelCandidate || currentModel,
      inputTokens: tok.inputTokens,
      outputTokens: tok.outputTokens,
      cacheReadTokens: tok.cacheReadTokens,
      cacheWriteTokens: tok.cacheWriteTokens,
      reasoningTokens: tok.reasoningTokens,
      latencyMs: toNum(data?.duration_ms ?? data?.latency_ms ?? obj.duration_ms) || undefined,
      status: 200,
      sessionId: currentSessionId,
      messageId,
      stopReason: normalizeStopReason(data?.stop_reason ?? data?.finish_reason ?? msg?.stop_reason),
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
        if (ev.model !== 'qoder') existing.model = ev.model;
        if (ev.stopReason) existing.stopReason = ev.stopReason;
      }
    } else {
      anonymous.push(ev);
    }
  }

  return { events: [...byMessageId.values(), ...anonymous], skippedLines, zeroTokenEvents };
}
