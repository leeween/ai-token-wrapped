import type { UsageEvent } from '../types.js';

/**
 * Pure parser for Aider analytics JSONL (`.aider.analytics.jsonl`) or generic Aider log lines.
 */
export function parseAiderJsonlText(text: string): { events: UsageEvent[]; skippedLines: number } {
  const events: UsageEvent[] = [];
  let skippedLines = 0;

  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') continue;

    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    const props = (obj.properties as Record<string, unknown> | undefined) ?? obj;
    const rawTs =
      (typeof obj.timestamp === 'string' && obj.timestamp) ||
      (typeof obj.time === 'string' && obj.time) ||
      (typeof props.timestamp === 'string' && props.timestamp) ||
      (typeof obj.time === 'number' ? new Date(obj.time * 1000).toISOString() : '');
    if (!rawTs || !Number.isFinite(Date.parse(rawTs))) continue;

    const inputTokens =
      typeof props.prompt_tokens === 'number'
        ? props.prompt_tokens
        : typeof props.input_tokens === 'number'
          ? props.input_tokens
          : typeof props.sent_tokens === 'number'
            ? props.sent_tokens
            : 0;
    const outputTokens =
      typeof props.completion_tokens === 'number'
        ? props.completion_tokens
        : typeof props.output_tokens === 'number'
          ? props.output_tokens
          : typeof props.received_tokens === 'number'
            ? props.received_tokens
            : 0;
    const cacheReadTokens =
      typeof props.cache_read_tokens === 'number'
        ? props.cache_read_tokens
        : typeof props.cached_tokens === 'number'
          ? props.cached_tokens
          : 0;
    const cacheWriteTokens =
      typeof props.cache_write_tokens === 'number' ? props.cache_write_tokens : 0;

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) continue;

    const model =
      (typeof props.model === 'string' && props.model.trim()) ||
      (typeof props.main_model === 'string' && props.main_model.trim()) ||
      'unknown';

    const costUsd =
      typeof props.cost === 'number' && Number.isFinite(props.cost)
        ? props.cost
        : typeof props.message_cost === 'number' && Number.isFinite(props.message_cost)
          ? props.message_cost
          : undefined;

    events.push({
      timestamp: new Date(Date.parse(rawTs)).toISOString(),
      source: 'aider',
      agent: 'Aider',
      model,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens: 0,
      status: 200,
      costUsd,
      sessionId: typeof obj.user_id === 'string' ? obj.user_id : undefined,
    });
  }

  return { events, skippedLines };
}
