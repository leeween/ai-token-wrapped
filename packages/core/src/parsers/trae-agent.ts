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
  if (s === 'stop' || s === 'end_turn' || s === 'completed') return 'end_turn';
  if (s === 'max_tokens' || s === 'length') return 'max_tokens';
  return 'other';
}

function extractTraeUsage(u: Record<string, unknown>): {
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
      u.cache_read_tokens ??
      u.cacheReadTokens ??
      promptDetails?.cached_tokens,
  );
  const cacheWriteTokens = toNum(
    u.cache_creation_input_tokens ??
      u.cacheCreationInputTokens ??
      u.cache_write_tokens ??
      u.cacheWriteTokens,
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
      outDetails?.reasoning_tokens ??
      outDetails?.thinking_tokens,
  );

  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens };
}

/**
 * Pure parser for ByteDance Trae Agent / Trae CLI (`trae-agent` / `trae-cli`):
 * - Trajectory JSON (`trajectories/trajectory_YYYYMMDD_HHMMSS.json` or `~/.trae/**\/*.json`)
 *   containing `llm_interactions[]` (preferred) or `agent_steps[]`
 * - JSONL session fallback if individual lines carry `usage` / `token_usage`
 */
export function parseTraeAgentText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const trimmed = text.trim();
  if (!trimmed) return { events: [], skippedLines: 0 };

  // 1. Trajectory JSON object
  if (trimmed.startsWith('{') && trimmed.endsWith('}') && !trimmed.includes('\n{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const hasInteractions = Array.isArray(obj.llm_interactions);
      const hasSteps = Array.isArray(obj.agent_steps);
      if (hasInteractions || hasSteps) {
        const rootModel = (typeof obj.model === 'string' && obj.model.trim()) || 'unknown';
        const rootProvider = (typeof obj.provider === 'string' && obj.provider.trim()) || undefined;
        const rootTs = parseTimestamp(obj.start_time ?? obj.created_at ?? obj.timestamp);
        const sessionId =
          (typeof obj.session_id === 'string' && obj.session_id) ||
          (typeof obj.task_id === 'string' && obj.task_id) ||
          fallbackSessionId ||
          undefined;

        const events: UsageEvent[] = [];
        let skippedLines = 0;

        // Prefer llm_interactions (most accurate per-LLM-call granularity)
        if (hasInteractions) {
          const list = obj.llm_interactions as unknown[];
          for (let i = 0; i < list.length; i++) {
            const raw = list[i];
            if (!raw || typeof raw !== 'object') continue;
            const inter = raw as Record<string, unknown>;
            const resp = (inter.response && typeof inter.response === 'object'
              ? inter.response
              : undefined) as Record<string, unknown> | undefined;
            const usageObj = (resp?.usage ??
              inter.usage ??
              inter.token_usage ??
              resp?.token_usage) as Record<string, unknown> | undefined;
            if (!usageObj || typeof usageObj !== 'object') continue;

            const tok = extractTraeUsage(usageObj);
            if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
              skippedLines++;
              continue;
            }

            const ts = parseTimestamp(inter.timestamp ?? resp?.timestamp) || rootTs;
            if (!ts) continue;

            const model =
              (typeof inter.model === 'string' && inter.model.trim()) ||
              (typeof resp?.model === 'string' && resp.model.trim()) ||
              rootModel;
            const provider =
              (typeof inter.provider === 'string' && inter.provider.trim()) || rootProvider;

            const messageId =
              (typeof resp?.id === 'string' && resp.id) ||
              (typeof inter.id === 'string' && inter.id) ||
              (sessionId ? `${sessionId}:llm:${i}` : undefined);

            events.push({
              timestamp: ts,
              source: 'trae-agent',
              agent: 'Trae Agent',
              provider,
              model,
              inputTokens: tok.inputTokens,
              outputTokens: tok.outputTokens,
              cacheReadTokens: tok.cacheReadTokens,
              cacheWriteTokens: tok.cacheWriteTokens,
              reasoningTokens: tok.reasoningTokens,
              latencyMs: toNum(inter.duration_ms ?? inter.latency_ms) || undefined,
              status: inter.error ? 500 : 200,
              sessionId,
              messageId,
              stopReason: normalizeStopReason(resp?.finish_reason ?? resp?.stop_reason),
            });
          }
        }

        // Fallback to agent_steps only if llm_interactions produced no events
        if (events.length === 0 && hasSteps) {
          const steps = obj.agent_steps as unknown[];
          for (let i = 0; i < steps.length; i++) {
            const raw = steps[i];
            if (!raw || typeof raw !== 'object') continue;
            const step = raw as Record<string, unknown>;
            const usageObj = (step.llm_usage ?? step.usage ?? step.token_usage) as
              | Record<string, unknown>
              | undefined;
            if (!usageObj || typeof usageObj !== 'object') continue;

            const tok = extractTraeUsage(usageObj);
            if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
              skippedLines++;
              continue;
            }

            const ts = parseTimestamp(step.timestamp ?? step.start_time) || rootTs;
            if (!ts) continue;

            const model = (typeof step.model === 'string' && step.model.trim()) || rootModel;
            events.push({
              timestamp: ts,
              source: 'trae-agent',
              agent: 'Trae Agent',
              provider: rootProvider,
              model,
              inputTokens: tok.inputTokens,
              outputTokens: tok.outputTokens,
              cacheReadTokens: tok.cacheReadTokens,
              cacheWriteTokens: tok.cacheWriteTokens,
              reasoningTokens: tok.reasoningTokens,
              status: step.state === 'error' ? 500 : 200,
              sessionId,
              messageId: sessionId ? `${sessionId}:step:${i}` : undefined,
              stopReason: Array.isArray(step.tool_calls) && step.tool_calls.length > 0 ? 'tool_use' : 'end_turn',
            });
          }
        }

        return { events, skippedLines };
      }
    } catch {
      // Fall through to JSONL
    }
  }

  // 2. JSONL fallback
  const events: UsageEvent[] = [];
  let skippedLines = 0;
  let currentModel = 'unknown';

  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t[0] !== '{') continue;
    if (!t.includes('"usage"') && !t.includes('"token_usage"') && !t.includes('"llm_usage"')) {
      continue;
    }
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(t) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }
    if (typeof obj.model === 'string' && obj.model.trim()) currentModel = obj.model.trim();
    const usageObj = (obj.usage ?? obj.token_usage ?? obj.llm_usage) as
      | Record<string, unknown>
      | undefined;
    if (!usageObj || typeof usageObj !== 'object') continue;

    const tok = extractTraeUsage(usageObj);
    if (tok.inputTokens + tok.outputTokens + tok.cacheReadTokens + tok.cacheWriteTokens + tok.reasoningTokens === 0) {
      skippedLines++;
      continue;
    }

    const ts = parseTimestamp(obj.timestamp ?? obj.time);
    if (!ts) continue;

    events.push({
      timestamp: ts,
      source: 'trae-agent',
      agent: 'Trae Agent',
      provider: typeof obj.provider === 'string' && obj.provider.trim() ? obj.provider.trim() : undefined,
      model: currentModel,
      inputTokens: tok.inputTokens,
      outputTokens: tok.outputTokens,
      cacheReadTokens: tok.cacheReadTokens,
      cacheWriteTokens: tok.cacheWriteTokens,
      reasoningTokens: tok.reasoningTokens,
      status: 200,
      sessionId:
        (typeof obj.session_id === 'string' && obj.session_id) ||
        (typeof obj.sessionId === 'string' && obj.sessionId) ||
        fallbackSessionId ||
        undefined,
      messageId: typeof obj.id === 'string' && obj.id ? obj.id : undefined,
    });
  }

  return { events, skippedLines };
}
