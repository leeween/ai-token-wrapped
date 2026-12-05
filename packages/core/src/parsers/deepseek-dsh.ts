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
  if (s === 'stop' || s === 'end_turn' || s === 'stop_sequence') return 'end_turn';
  if (s === 'max_tokens' || s === 'length') return 'max_tokens';
  return 'other';
}

/**
 * Pure parser for DeepSeek Harness (`dsh` / `@deepseek-ai/dsh-session-persistence-jsonl`)
 * session event streams (`~/.dsh/sessions/<workspace>/<session>/session.v*.jsonl[.zstd|.zst|.gz]`).
 *
 * Event envelope:
 * `{ type: "assistant/message", seq: 42, time: 1793037920033, data: { message, usage: { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } } }`
 */
export function parseDeepSeekDshJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const byMessageId = new Map<string, UsageEvent>();
  const anonymous: UsageEvent[] = [];
  let skippedLines = 0;

  let currentModel = 'deepseek';
  let currentProvider: string | undefined;
  let currentSessionId = fallbackSessionId;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;
    if (
      !trimmed.includes('"usage"') &&
      !trimmed.includes('"tokenUsage"') &&
      !trimmed.includes('"model"') &&
      !trimmed.includes('"session')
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
    const msg = (data?.message && typeof data.message === 'object'
      ? data.message
      : obj.message && typeof obj.message === 'object'
        ? obj.message
        : undefined) as Record<string, unknown> | undefined;

    const sessCandidate =
      (typeof data?.sessionId === 'string' && data.sessionId) ||
      (typeof data?.session_id === 'string' && data.session_id) ||
      (typeof obj.sessionId === 'string' && obj.sessionId) ||
      (typeof obj.session_id === 'string' && obj.session_id);
    if (sessCandidate) currentSessionId = sessCandidate;

    const modelCandidate =
      (typeof msg?.model === 'string' && msg.model.trim()) ||
      (typeof data?.model === 'string' && data.model.trim()) ||
      (typeof data?.modelId === 'string' && data.modelId.trim()) ||
      (typeof obj.model === 'string' && obj.model.trim());
    if (modelCandidate) currentModel = modelCandidate;

    const providerCandidate =
      (typeof data?.provider === 'string' && data.provider.trim()) ||
      (typeof obj.provider === 'string' && obj.provider.trim());
    if (providerCandidate) currentProvider = providerCandidate;

    const usage = (data?.usage ??
      msg?.usage ??
      data?.tokenUsage ??
      obj.usage ??
      obj.tokenUsage) as Record<string, unknown> | undefined;
    if (!usage || typeof usage !== 'object') continue;

    const promptDetails = usage.prompt_tokens_details as Record<string, unknown> | undefined;
    const completionDetails = (usage.completion_tokens_details ?? usage.output_tokens_details) as
      | Record<string, unknown>
      | undefined;

    const cacheReadTokens = toNum(
      usage.cacheReadTokens ??
        usage.cache_read_input_tokens ??
        usage.prompt_cache_hit_tokens ??
        promptDetails?.cached_tokens,
    );
    const cacheWriteTokens = toNum(
      usage.cacheWriteTokens ?? usage.cache_creation_input_tokens,
    );
    const rawUncached = toNum(
      usage.uncachedInputTokens ??
        usage.prompt_cache_miss_tokens ??
        usage.inputTokens ??
        usage.input_tokens,
    );
    const rawPrompt = toNum(usage.prompt_tokens ?? usage.promptTokens);
    const inputTokens =
      rawUncached > 0
        ? rawUncached
        : cacheReadTokens > 0 && rawPrompt >= cacheReadTokens
          ? rawPrompt - cacheReadTokens
          : rawPrompt;
    const outputTokens = toNum(
      usage.outputTokens ?? usage.output_tokens ?? usage.completion_tokens ?? usage.completionTokens,
    );
    const reasoningTokens = toNum(
      usage.reasoningTokens ??
        usage.reasoning_tokens ??
        completionDetails?.reasoning_tokens ??
        completionDetails?.thinking_tokens,
    );

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens === 0) {
      skippedLines++;
      continue;
    }

    const ts = parseTimestamp(obj.time ?? obj.timestamp ?? data?.timestamp ?? msg?.timestamp);
    if (!ts) continue;

    const seqId =
      typeof obj.seq === 'number' && Number.isFinite(obj.seq) && currentSessionId
        ? `${currentSessionId}:seq:${obj.seq}`
        : undefined;
    const messageId =
      (typeof msg?.id === 'string' && msg.id) ||
      (typeof data?.messageId === 'string' && data.messageId) ||
      (typeof data?.responseId === 'string' && data.responseId) ||
      seqId;

    const ev: UsageEvent = {
      timestamp: ts,
      source: 'deepseek-dsh',
      agent: 'DeepSeek Harness',
      provider: providerCandidate || currentProvider,
      model: modelCandidate || currentModel,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      latencyMs: toNum(data?.durationMs ?? data?.duration_ms ?? obj.durationMs) || undefined,
      ttftMs: toNum(data?.ttftMs ?? data?.ttft_ms) || undefined,
      status: 200,
      sessionId: currentSessionId,
      messageId,
      stopReason: normalizeStopReason(
        msg?.stopReason ?? msg?.stop_reason ?? data?.stopReason ?? data?.finish_reason,
      ),
      isSubagent: data?.isSubagent === true || obj.isSubagent === true ? true : undefined,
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
        if (ev.model !== 'deepseek') existing.model = ev.model;
        if (ev.stopReason) existing.stopReason = ev.stopReason;
      }
    } else {
      anonymous.push(ev);
    }
  }

  return { events: [...byMessageId.values(), ...anonymous], skippedLines };
}
