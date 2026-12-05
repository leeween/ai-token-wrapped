import type { ReasoningEffortLevel, StopReasonKind, UsageEvent } from '../types.js';

function normalizeStopReason(raw: unknown): StopReasonKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'tool_use' || s === 'tool_calls' || s === 'function_call') return 'tool_use';
  if (s === 'max_tokens' || s === 'length' || s === 'max_output_tokens') return 'max_tokens';
  if (s === 'end_turn' || s === 'stop' || s === 'completed') return 'end_turn';
  return 'other';
}

function normalizeEffort(raw: unknown): ReasoningEffortLevel | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'low' || s === 'medium' || s === 'high' || s === 'xhigh') return s;
  if (s === 'minimal') return 'low';
  if (s === 'max') return 'xhigh';
  return undefined;
}

const IGNORED_KINDS = new Set([
  'model_list',
  'api_detect',
  'connection_check',
  'provider_test',
]);

/**
 * Pure parser for a single line of Magpie's `~/.config/magpie/usage.jsonl`.
 * Excludes locally rejected requests and probe/healthcheck records to match Magpie UI totals.
 */
export function parseMagpieLine(line: string): UsageEvent | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed[0] !== '{') return null;

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (obj.rejected === true) return null;
  if (obj.handed_on === true) return null;
  if (obj.source === 'probe') return null;
  if (typeof obj.kind === 'string' && IGNORED_KINDS.has(obj.kind)) return null;

  const t = typeof obj.t === 'string' ? obj.t : '';
  if (!t || !Number.isFinite(Date.parse(t))) return null;

  const inputTokens = typeof obj.in === 'number' ? obj.in : 0;
  const outputTokens = typeof obj.out === 'number' ? obj.out : 0;
  const cacheReadTokens = typeof obj.cache_read === 'number' ? obj.cache_read : 0;
  const cacheWriteTokens = typeof obj.cache_write === 'number' ? obj.cache_write : 0;
  const reasoningTokens = typeof obj.reasoning === 'number' ? obj.reasoning : 0;

  const model =
    (typeof obj.model === 'string' && obj.model.trim()) ||
    (typeof obj.served === 'string' && obj.served.trim()) ||
    (typeof obj.req === 'string' && obj.req.trim()) ||
    '';

  const status = typeof obj.status === 'number' ? obj.status : undefined;
  const total = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens;

  // Skip empty metadata calls with no model and no tokens
  if (!model && total === 0) return null;

  const tries = typeof obj.tries === 'number' ? obj.tries : 1;
  const retriedSuccess = tries > 1 && status !== undefined && status >= 200 && status < 300;

  const sessionId =
    (typeof obj.native_session === 'string' && obj.native_session) ||
    (typeof obj.session === 'string' && obj.session) ||
    undefined;

  const messageId =
    (typeof obj.response_id === 'string' && obj.response_id) || undefined;
  const requestId =
    (typeof obj.route_id === 'number' && Number.isFinite(obj.route_id)
      ? String(obj.route_id)
      : typeof obj.route_id === 'string' && obj.route_id
        ? obj.route_id
        : typeof obj.rid === 'string' && obj.rid
          ? obj.rid
          : undefined);

  const costUsd =
    typeof obj.cost_usd === 'number' && Number.isFinite(obj.cost_usd) ? obj.cost_usd : undefined;

  const stopReason = normalizeStopReason(obj.stop);
  const isSubagent =
    obj.subagent === true ||
    (typeof obj.subagent === 'string' && obj.subagent.trim().length > 0)
      ? true
      : undefined;
  const effort = normalizeEffort(obj.effort);
  const upBytes = typeof obj.up_bytes === 'number' && obj.up_bytes > 0 ? obj.up_bytes : undefined;
  const downBytes = typeof obj.down_bytes === 'number' && obj.down_bytes > 0 ? obj.down_bytes : undefined;

  return {
    timestamp: t,
    source: 'magpie',
    agent: typeof obj.agent === 'string' && obj.agent ? obj.agent : 'magpie',
    provider: typeof obj.provider === 'string' ? obj.provider : undefined,
    model: model || 'unknown',
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    latencyMs: typeof obj.ms === 'number' && obj.ms > 0 ? obj.ms : undefined,
    ttftMs: typeof obj.ttft_ms === 'number' && obj.ttft_ms > 0 ? obj.ttft_ms : undefined,
    status,
    retriedSuccess,
    costUsd,
    sessionId,
    messageId,
    requestId,
    stopReason,
    isSubagent,
    effort,
    upBytes,
    downBytes,
  };
}

export function parseMagpieJsonlText(text: string): { events: UsageEvent[]; skippedLines: number } {
  const events: UsageEvent[] = [];
  let skippedLines = 0;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const ev = parseMagpieLine(line);
    if (ev) events.push(ev);
    else skippedLines++;
  }
  return { events, skippedLines };
}
