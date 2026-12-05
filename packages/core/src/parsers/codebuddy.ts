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
  if (s === 'end_turn' || s === 'stop' || s === 'stop_sequence') return 'end_turn';
  if (s === 'max_tokens' || s === 'length') return 'max_tokens';
  return 'other';
}

function extractUsageNumbers(usage: Record<string, unknown>): {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
} {
  const promptDetails = usage.prompt_tokens_details as Record<string, unknown> | undefined;
  const outDetails = (usage.output_tokens_details ?? usage.completion_tokens_details) as
    | Record<string, unknown>
    | undefined;

  const cacheReadTokens = toNum(
    usage.cache_read_input_tokens ??
      usage.cacheReadInputTokens ??
      usage.cacheReadTokens ??
      usage.cache_read ??
      promptDetails?.cached_tokens,
  );
  const cacheWriteTokens = toNum(
    usage.cache_creation_input_tokens ??
      usage.cacheCreationInputTokens ??
      usage.cacheWriteTokens ??
      usage.cache_write,
  );
  const rawInput = toNum(usage.input_tokens ?? usage.inputTokens);
  const rawPrompt = toNum(usage.prompt_tokens ?? usage.promptTokens);
  const inputTokens =
    rawInput > 0
      ? rawInput
      : cacheReadTokens > 0 && rawPrompt >= cacheReadTokens
        ? rawPrompt - cacheReadTokens
        : rawPrompt;
  const outputTokens = toNum(
    usage.output_tokens ?? usage.outputTokens ?? usage.completion_tokens ?? usage.completionTokens,
  );
  const reasoningTokens = toNum(
    usage.reasoning_tokens ??
      usage.reasoningTokens ??
      outDetails?.thinking_tokens ??
      outDetails?.reasoning_tokens,
  );

  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens };
}

/**
 * Pure parser for Tencent CodeBuddy CLI (`@tencent-ai/codebuddy-code`) JSONL logs
 * (`~/.codebuddy/projects/**\/*.jsonl` and `~/.codebuddy/sessions/**\/*.jsonl`).
 *
 * Handles both:
 * - Anthropic/Claude-style streaming assistant message records (coalesced by `message.id` / `requestId`)
 * - CodeBuddy `usage_update` telemetry events with `model_calls` metrics
 */
export function parseCodeBuddyJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const byMessageId = new Map<string, UsageEvent>();
  const anonymous: UsageEvent[] = [];
  let skippedLines = 0;

  let currentModel = 'unknown';
  let currentSessionId = fallbackSessionId;

  const upsert = (ev: UsageEvent) => {
    if (ev.messageId) {
      const existing = byMessageId.get(ev.messageId);
      if (!existing) {
        byMessageId.set(ev.messageId, ev);
      } else {
        existing.inputTokens = Math.max(existing.inputTokens, ev.inputTokens);
        existing.outputTokens = Math.max(existing.outputTokens, ev.outputTokens);
        existing.cacheReadTokens = Math.max(existing.cacheReadTokens, ev.cacheReadTokens);
        existing.cacheWriteTokens = Math.max(existing.cacheWriteTokens, ev.cacheWriteTokens);
        existing.reasoningTokens = Math.max(existing.reasoningTokens, ev.reasoningTokens);
        if (ev.model !== 'unknown') existing.model = ev.model;
        if (ev.stopReason) existing.stopReason = ev.stopReason;
        if (ev.latencyMs && (!existing.latencyMs || ev.latencyMs > existing.latencyMs)) {
          existing.latencyMs = ev.latencyMs;
        }
        if (ev.ttftMs && !existing.ttftMs) existing.ttftMs = ev.ttftMs;
        if (ev.costUsd && (!existing.costUsd || ev.costUsd > existing.costUsd)) {
          existing.costUsd = ev.costUsd;
        }
        if (ev.isSubagent) existing.isSubagent = true;
      }
    } else {
      anonymous.push(ev);
    }
  };

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;
    if (
      !trimmed.includes('"usage"') &&
      !trimmed.includes('"usage_update"') &&
      !trimmed.includes('"model_calls"') &&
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

    const sessCandidate =
      (typeof obj.sessionId === 'string' && obj.sessionId) ||
      (typeof obj.session_id === 'string' && obj.session_id);
    if (sessCandidate) currentSessionId = sessCandidate;

    const msg = obj.message as Record<string, unknown> | undefined;
    const modelCandidate =
      (typeof msg?.model === 'string' && msg.model.trim()) ||
      (typeof obj.model === 'string' && obj.model.trim());
    if (modelCandidate) currentModel = modelCandidate;

    // Case 1: CodeBuddy `usage_update` event with `model_calls` array
    if (obj.type === 'usage_update' && Array.isArray(obj.model_calls)) {
      const baseTs = parseTimestamp(obj.timestamp ?? obj.time);
      for (const rawCall of obj.model_calls) {
        if (!rawCall || typeof rawCall !== 'object') continue;
        const call = rawCall as Record<string, unknown>;
        const usageObj = (call.usage && typeof call.usage === 'object' ? call.usage : call) as Record<
          string,
          unknown
        >;
        const tok = extractUsageNumbers(usageObj);
        if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
          skippedLines++;
          continue;
        }
        const ts = parseTimestamp(call.timestamp ?? call.time) || baseTs;
        if (!ts) continue;

        const callModel =
          (typeof call.model === 'string' && call.model.trim()) || currentModel || 'unknown';
        const latencyMs = toNum(call.duration_ms ?? call.latency_ms ?? call.durationMs) || undefined;
        const ttftMs = toNum(call.ttft_ms ?? call.first_token_ms ?? call.ttftMs) || undefined;
        const messageId =
          (typeof call.id === 'string' && call.id) ||
          (typeof call.call_id === 'string' && call.call_id) ||
          (typeof call.request_id === 'string' && call.request_id) ||
          undefined;
        const rawCost = call.cost_usd ?? call.costUsd ?? call.cost;
        const costUsd = typeof rawCost === 'number' && Number.isFinite(rawCost) && rawCost > 0 ? rawCost : undefined;

        upsert({
          timestamp: ts,
          source: 'codebuddy',
          agent: 'CodeBuddy CLI',
          model: callModel,
          inputTokens: tok.inputTokens,
          outputTokens: tok.outputTokens,
          cacheReadTokens: tok.cacheReadTokens,
          cacheWriteTokens: tok.cacheWriteTokens,
          reasoningTokens: tok.reasoningTokens,
          latencyMs,
          ttftMs,
          status: 200,
          costUsd,
          sessionId: currentSessionId,
          messageId,
          stopReason: normalizeStopReason(call.stop_reason ?? call.stopReason ?? call.finish_reason),
        });
      }
      continue;
    }

    // Skip non-final stage snapshots in usage_update to avoid double counting
    if (obj.type === 'usage_update' && obj.kind === 'snapshot' && obj.stage && obj.stage !== 'final') {
      continue;
    }

    // Case 2: Standard assistant message or top-level usage object
    const usage = (msg?.usage ?? obj.usage) as Record<string, unknown> | undefined;
    if (!usage || typeof usage !== 'object') continue;

    const ts = parseTimestamp(obj.timestamp ?? msg?.timestamp ?? obj.time);
    if (!ts) continue;

    const tok = extractUsageNumbers(usage);
    if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
      skippedLines++;
      continue;
    }

    const messageId =
      (typeof msg?.id === 'string' && msg.id) ||
      (typeof obj.requestId === 'string' && obj.requestId) ||
      (typeof obj.request_id === 'string' && obj.request_id) ||
      undefined;
    const rawCost = obj.costUSD ?? obj.cost_usd ?? usage.cost;
    const costUsd = typeof rawCost === 'number' && Number.isFinite(rawCost) && rawCost > 0 ? rawCost : undefined;

    upsert({
      timestamp: ts,
      source: 'codebuddy',
      agent: 'CodeBuddy CLI',
      model: modelCandidate || currentModel || 'unknown',
      inputTokens: tok.inputTokens,
      outputTokens: tok.outputTokens,
      cacheReadTokens: tok.cacheReadTokens,
      cacheWriteTokens: tok.cacheWriteTokens,
      reasoningTokens: tok.reasoningTokens,
      latencyMs: toNum(obj.durationMs ?? obj.duration_ms) || undefined,
      ttftMs: toNum(obj.ttftMs ?? obj.ttft_ms) || undefined,
      status: 200,
      costUsd,
      sessionId: currentSessionId,
      messageId,
      stopReason: normalizeStopReason(msg?.stop_reason ?? obj.stop_reason ?? obj.finish_reason),
      isSubagent: obj.isSidechain === true ? true : undefined,
    });
  }

  return { events: [...byMessageId.values(), ...anonymous], skippedLines };
}
