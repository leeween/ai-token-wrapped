import type { StopReasonKind, UsageEvent } from '../types.js';

interface ClaudePartialRecord {
  timestamp: string;
  sessionId?: string;
  messageId?: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  stopReason?: StopReasonKind;
  isSubagent?: boolean;
}

function normalizeClaudeStopReason(raw: unknown): StopReasonKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'tool_use') return 'tool_use';
  if (s === 'max_tokens') return 'max_tokens';
  if (s === 'end_turn' || s === 'stop_sequence') return 'end_turn';
  return 'other';
}

/**
 * Pure parser for Claude Code session JSONL text (`~/.claude/projects/<project>/<session>.jsonl`).
 *
 * Important detail: Claude Code emits multiple streaming assistant entries sharing the same
 * `message.id`. We coalesce entries by `message.id` taking the maximum token counts per message
 * to prevent 2x-5x overcounting.
 */
export function parseClaudeCodeJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const byMessageId = new Map<string, ClaudePartialRecord>();
  const anonymous: ClaudePartialRecord[] = [];
  let skippedLines = 0;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line || !line.includes('"usage"')) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    const msg = obj.message as Record<string, unknown> | undefined;
    const usage = (msg?.usage ?? obj.usage) as Record<string, unknown> | undefined;
    if (!usage || typeof usage !== 'object') continue;

    const ts =
      (typeof obj.timestamp === 'string' && obj.timestamp) ||
      (typeof msg?.timestamp === 'string' && msg.timestamp) ||
      '';
    if (!ts || !Number.isFinite(Date.parse(ts))) continue;

    const inputTokens = typeof usage.input_tokens === 'number' ? usage.input_tokens : 0;
    const outputTokens = typeof usage.output_tokens === 'number' ? usage.output_tokens : 0;
    const cacheReadTokens =
      typeof usage.cache_read_input_tokens === 'number' ? usage.cache_read_input_tokens : 0;
    const cacheWriteTokens =
      typeof usage.cache_creation_input_tokens === 'number' ? usage.cache_creation_input_tokens : 0;

    const outDetails = usage.output_tokens_details as Record<string, unknown> | undefined;
    const reasoningTokens =
      typeof outDetails?.thinking_tokens === 'number'
        ? outDetails.thinking_tokens
        : typeof outDetails?.reasoning_tokens === 'number'
          ? outDetails.reasoning_tokens
          : 0;

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) continue;

    const model =
      (typeof msg?.model === 'string' && msg.model) ||
      (typeof obj.model === 'string' && obj.model) ||
      'claude';
    const messageId = typeof msg?.id === 'string' && msg.id ? msg.id : undefined;
    const sessionId =
      (typeof obj.sessionId === 'string' && obj.sessionId) || fallbackSessionId || undefined;
    const stopReason = normalizeClaudeStopReason(msg?.stop_reason ?? obj.stop_reason);
    const isSubagent = obj.isSidechain === true ? true : undefined;

    const rec: ClaudePartialRecord = {
      timestamp: ts,
      sessionId,
      messageId,
      model,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      stopReason,
      isSubagent,
    };

    if (messageId) {
      const existing = byMessageId.get(messageId);
      if (!existing) {
        byMessageId.set(messageId, rec);
      } else {
        existing.inputTokens = Math.max(existing.inputTokens, rec.inputTokens);
        existing.outputTokens = Math.max(existing.outputTokens, rec.outputTokens);
        existing.cacheReadTokens = Math.max(existing.cacheReadTokens, rec.cacheReadTokens);
        existing.cacheWriteTokens = Math.max(existing.cacheWriteTokens, rec.cacheWriteTokens);
        existing.reasoningTokens = Math.max(existing.reasoningTokens, rec.reasoningTokens);
        if (rec.model !== 'claude') existing.model = rec.model;
        if (rec.stopReason) existing.stopReason = rec.stopReason;
        if (rec.isSubagent) existing.isSubagent = true;
      }
    } else {
      anonymous.push(rec);
    }
  }

  const all = [...byMessageId.values(), ...anonymous];
  const events: UsageEvent[] = all.map((r) => ({
    timestamp: r.timestamp,
    source: 'claude-code',
    agent: 'Claude Code',
    model: r.model,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    cacheReadTokens: r.cacheReadTokens,
    cacheWriteTokens: r.cacheWriteTokens,
    reasoningTokens: r.reasoningTokens,
    status: 200,
    sessionId: r.sessionId,
    messageId: r.messageId,
    stopReason: r.stopReason,
    isSubagent: r.isSubagent,
  }));

  return { events, skippedLines };
}
