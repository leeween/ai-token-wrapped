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
    const ms = raw < 1e11 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  return null;
}

function normalizeStopReason(raw: unknown): StopReasonKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'tool_use' || s === 'tool_calls' || s === 'function_call') return 'tool_use';
  if (s === 'stop' || s === 'end_turn' || s === 'stop_sequence') return 'end_turn';
  if (s === 'max_tokens' || s === 'length') return 'max_tokens';
  return 'other';
}

function extractQwenTokens(record: Record<string, unknown>): {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
} | null {
  const meta = (record.usageMetadata ?? record.usage_metadata) as Record<string, unknown> | undefined;
  if (meta && typeof meta === 'object') {
    const rawIn = toNum(meta.promptTokenCount ?? meta.prompt_token_count ?? meta.inputTokenCount);
    const out = toNum(meta.candidatesTokenCount ?? meta.candidates_token_count ?? meta.outputTokenCount);
    const cached = toNum(meta.cachedContentTokenCount ?? meta.cached_content_token_count);
    const thoughts = toNum(meta.thoughtsTokenCount ?? meta.thoughts_token_count);
    const tool = toNum(meta.toolUsePromptTokenCount ?? meta.tool_use_prompt_token_count);
    const uncachedIn = cached > 0 && rawIn >= cached ? rawIn - cached : rawIn;
    return {
      inputTokens: uncachedIn,
      outputTokens: out + tool,
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
      reasoningTokens: thoughts,
    };
  }

  const tokens = record.tokens as Record<string, unknown> | undefined;
  if (tokens && typeof tokens === 'object') {
    const rawIn = toNum(tokens.input ?? tokens.prompt);
    const out = toNum(tokens.output ?? tokens.completion);
    const cached = toNum(tokens.cached ?? tokens.cacheRead ?? tokens.cache_read);
    const cacheWrite = toNum(tokens.cacheWrite ?? tokens.cache_write);
    const thoughts = toNum(tokens.thoughts ?? tokens.reasoning);
    const tool = toNum(tokens.tool);
    const uncachedIn = cached > 0 && rawIn >= cached ? rawIn - cached : rawIn;
    return {
      inputTokens: uncachedIn,
      outputTokens: out + tool,
      cacheReadTokens: cached,
      cacheWriteTokens: cacheWrite,
      reasoningTokens: thoughts,
    };
  }

  const msg = record.message as Record<string, unknown> | undefined;
  const usage = (msg?.usage ?? record.usage) as Record<string, unknown> | undefined;
  if (usage && typeof usage === 'object') {
    const promptDetails = usage.prompt_tokens_details as Record<string, unknown> | undefined;
    const completionDetails = (usage.completion_tokens_details ?? usage.output_tokens_details) as
      | Record<string, unknown>
      | undefined;

    const cached = toNum(
      usage.cache_read_input_tokens ??
        usage.cached_tokens ??
        usage.cacheReadTokens ??
        promptDetails?.cached_tokens,
    );
    const cacheWrite = toNum(usage.cache_creation_input_tokens ?? usage.cacheWriteTokens);
    const rawPrompt = toNum(usage.prompt_tokens);
    const rawInput = toNum(usage.input_tokens ?? usage.inputTokens);
    const inputTokens =
      rawInput > 0
        ? rawInput
        : cached > 0 && rawPrompt >= cached
          ? rawPrompt - cached
          : rawPrompt;
    const outputTokens = toNum(usage.output_tokens ?? usage.completion_tokens ?? usage.outputTokens);
    const reasoningTokens = toNum(
      usage.reasoning_tokens ??
        usage.reasoningTokens ??
        completionDetails?.reasoning_tokens ??
        completionDetails?.thinking_tokens,
    );
    return {
      inputTokens,
      outputTokens,
      cacheReadTokens: cached,
      cacheWriteTokens: cacheWrite,
      reasoningTokens,
    };
  }

  return null;
}

/**
 * Pure parser for Qwen Code (`@qwen-code/qwen-code`) session logs:
 * - Modern JSONL chat transcripts (`~/.qwen/projects/<project>/chats/<chat-id>.jsonl`)
 * - Legacy Gemini-forked session JSON (`~/.qwen/tmp/<project>/chats/session-*.json`)
 */
export function parseQwenCodeText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const trimmed = text.trim();
  if (!trimmed) return { events: [], skippedLines: 0 };

  // 1. Legacy single-JSON session format ({ sessionId, startTime, messages: [...] })
  if (trimmed.startsWith('{') && trimmed.endsWith('}') && !trimmed.includes('\n{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (Array.isArray(obj.messages)) {
        const sessionId =
          (typeof obj.sessionId === 'string' && obj.sessionId) || fallbackSessionId || undefined;
        const fallbackStart = parseTimestamp(obj.startTime);
        const events: UsageEvent[] = [];

        for (const rawMsg of obj.messages) {
          if (!rawMsg || typeof rawMsg !== 'object') continue;
          const msg = rawMsg as Record<string, unknown>;
          const tok = extractQwenTokens(msg);
          if (!tok) continue;
          if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
            continue;
          }
          const ts = parseTimestamp(msg.timestamp) || fallbackStart;
          if (!ts) continue;

          events.push({
            timestamp: ts,
            source: 'qwen-code',
            agent: 'Qwen Code',
            model: (typeof msg.model === 'string' && msg.model.trim()) || 'qwen',
            inputTokens: tok.inputTokens,
            outputTokens: tok.outputTokens,
            cacheReadTokens: tok.cacheReadTokens,
            cacheWriteTokens: tok.cacheWriteTokens,
            reasoningTokens: tok.reasoningTokens,
            status: 200,
            sessionId,
            messageId: typeof msg.id === 'string' && msg.id ? msg.id : undefined,
          });
        }
        return { events, skippedLines: 0 };
      }
    } catch {
      // Fall through to JSONL parsing
    }
  }

  // 2. Modern JSONL chat transcript format
  const byMessageId = new Map<string, UsageEvent>();
  const anonymous: UsageEvent[] = [];
  let skippedLines = 0;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (!t || t[0] !== '{') continue;
    if (
      !t.includes('"usageMetadata"') &&
      !t.includes('"usage_metadata"') &&
      !t.includes('"tokens"') &&
      !t.includes('"usage"')
    ) {
      continue;
    }

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(t) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    const tok = extractQwenTokens(obj);
    if (!tok) continue;
    if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
      continue;
    }

    const msg = obj.message as Record<string, unknown> | undefined;
    const ts = parseTimestamp(obj.timestamp ?? msg?.timestamp ?? obj.time);
    if (!ts) continue;

    const model =
      (typeof obj.model === 'string' && obj.model.trim()) ||
      (typeof msg?.model === 'string' && msg.model.trim()) ||
      'qwen';
    const sessionId =
      (typeof obj.sessionId === 'string' && obj.sessionId) ||
      (typeof obj.session_id === 'string' && obj.session_id) ||
      fallbackSessionId ||
      undefined;
    const messageId =
      (typeof obj.uuid === 'string' && obj.uuid) ||
      (typeof msg?.id === 'string' && msg.id) ||
      (typeof obj.id === 'string' && obj.id) ||
      undefined;
    const stopReason = normalizeStopReason(msg?.stop_reason ?? obj.stopReason ?? obj.finishReason);

    const ev: UsageEvent = {
      timestamp: ts,
      source: 'qwen-code',
      agent: 'Qwen Code',
      model,
      inputTokens: tok.inputTokens,
      outputTokens: tok.outputTokens,
      cacheReadTokens: tok.cacheReadTokens,
      cacheWriteTokens: tok.cacheWriteTokens,
      reasoningTokens: tok.reasoningTokens,
      status: 200,
      sessionId,
      messageId,
      stopReason,
      isSubagent: obj.isSidechain === true ? true : undefined,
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
        if (ev.model !== 'qwen') existing.model = ev.model;
        if (ev.stopReason) existing.stopReason = ev.stopReason;
      }
    } else {
      anonymous.push(ev);
    }
  }

  return { events: [...byMessageId.values(), ...anonymous], skippedLines };
}
