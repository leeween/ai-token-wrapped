import type { StopReasonKind, UsageEvent } from '../types.js';

function normalizePiStopReason(raw: unknown): StopReasonKind | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === 'tooluse' || s === 'tool_use' || s === 'tool_calls') return 'tool_use';
  if (s === 'stop' || s === 'end_turn' || s === 'completed') return 'end_turn';
  if (s === 'length' || s === 'max_tokens') return 'max_tokens';
  return 'other';
}

/**
 * Pure parser for Pi coding agent session JSONL (`~/.pi/agent/sessions/**\/*.jsonl`).
 */
export function parsePiJsonlText(
  text: string,
  fallbackSessionId?: string,
): { events: UsageEvent[]; skippedLines: number } {
  const events: UsageEvent[] = [];
  let skippedLines = 0;

  let currentSessionId = fallbackSessionId;
  let currentModel = 'unknown';
  let currentProvider: string | undefined;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;

    if (
      !trimmed.includes('"usage"') &&
      !trimmed.includes('"session"') &&
      !trimmed.includes('"model_change"')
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

    const type = obj.type;
    if (type === 'session') {
      if (typeof obj.id === 'string' && obj.id) currentSessionId = obj.id;
      continue;
    }
    if (type === 'model_change') {
      if (typeof obj.modelId === 'string' && obj.modelId) currentModel = obj.modelId;
      else if (typeof obj.model === 'string' && obj.model) currentModel = obj.model;
      if (typeof obj.provider === 'string' && obj.provider) currentProvider = obj.provider;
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

    const inputTokens =
      typeof usage.input === 'number'
        ? usage.input
        : typeof usage.inputTokens === 'number'
          ? usage.inputTokens
          : typeof usage.input_tokens === 'number'
            ? usage.input_tokens
            : 0;
    const outputTokens =
      typeof usage.output === 'number'
        ? usage.output
        : typeof usage.outputTokens === 'number'
          ? usage.outputTokens
          : typeof usage.output_tokens === 'number'
            ? usage.output_tokens
            : 0;
    const cacheReadTokens =
      typeof usage.cacheRead === 'number'
        ? usage.cacheRead
        : typeof usage.cacheReadTokens === 'number'
          ? usage.cacheReadTokens
          : typeof usage.cache_read_input_tokens === 'number'
            ? usage.cache_read_input_tokens
            : 0;
    const cacheWriteTokens =
      typeof usage.cacheWrite === 'number'
        ? usage.cacheWrite
        : typeof usage.cacheWriteTokens === 'number'
          ? usage.cacheWriteTokens
          : typeof usage.cache_creation_input_tokens === 'number'
            ? usage.cache_creation_input_tokens
            : 0;
    const reasoningTokens =
      typeof usage.reasoning === 'number'
        ? usage.reasoning
        : typeof usage.reasoningTokens === 'number'
          ? usage.reasoningTokens
          : 0;

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) continue;

    const model =
      (typeof msg?.model === 'string' && msg.model.trim()) ||
      (typeof obj.model === 'string' && obj.model.trim()) ||
      currentModel;
    const provider =
      (typeof msg?.provider === 'string' && msg.provider.trim()) ||
      (typeof obj.provider === 'string' && obj.provider.trim()) ||
      currentProvider;

    const costObj = usage.cost as Record<string, unknown> | undefined;
    const explicitCost =
      typeof costObj?.total === 'number' && Number.isFinite(costObj.total) && costObj.total > 0
        ? costObj.total
        : undefined;

    const messageId =
      (typeof msg?.responseId === 'string' && msg.responseId) ||
      (typeof msg?.id === 'string' && msg.id) ||
      (typeof obj.id === 'string' && obj.id) ||
      undefined;

    const stopReason = normalizePiStopReason(msg?.stopReason ?? obj.stopReason);

    events.push({
      timestamp: ts,
      source: 'pi',
      agent: 'Pi',
      provider,
      model: model || 'unknown',
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      status: 200,
      costUsd: explicitCost,
      sessionId: currentSessionId,
      messageId,
      stopReason,
    });
  }

  return { events, skippedLines };
}
