import type { SourceId, UsageEvent } from '../types.js';

/**
 * Pure parser for Cline (`saoudrizwan.claude-dev`), Roo Code (`rooveterinaryinc.roo-cline`),
 * and Kilo Code (`kilocode.kilo-code`) task `ui_messages.json` files.
 */
export function parseClineRooUiMessagesJson(
  text: string,
  source: Extract<SourceId, 'cline' | 'roo-code' | 'kilo-code'>,
  sessionId?: string,
  hostIde?: string,
): { events: UsageEvent[]; skippedLines: number } {
  let items: unknown;
  try {
    items = JSON.parse(text);
  } catch {
    return { events: [], skippedLines: 1 };
  }
  if (!Array.isArray(items)) return { events: [], skippedLines: 0 };

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (item.say !== 'api_req_started' || typeof item.text !== 'string') continue;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(item.text) as Record<string, unknown>;
    } catch {
      skippedLines++;
      continue;
    }

    const tsNum = typeof item.ts === 'number' ? item.ts : NaN;
    if (!Number.isFinite(tsNum)) continue;

    const inputTokens = typeof payload.tokensIn === 'number' ? payload.tokensIn : 0;
    const outputTokens = typeof payload.tokensOut === 'number' ? payload.tokensOut : 0;
    const cacheReadTokens = typeof payload.cacheReads === 'number' ? payload.cacheReads : 0;
    const cacheWriteTokens = typeof payload.cacheWrites === 'number' ? payload.cacheWrites : 0;

    if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) continue;

    const costUsd =
      typeof payload.cost === 'number' && Number.isFinite(payload.cost) ? payload.cost : undefined;

    const model =
      (typeof payload.model === 'string' && payload.model) ||
      (typeof payload.apiModelId === 'string' && payload.apiModelId) ||
      (source === 'cline' ? 'claude-sonnet' : 'claude-sonnet');

    const baseAgent =
      source === 'cline' ? 'Cline' : source === 'kilo-code' ? 'Kilo Code' : 'Roo Code';
    const agent = hostIde ? `${baseAgent} (${hostIde})` : baseAgent;

    events.push({
      timestamp: new Date(tsNum).toISOString(),
      source,
      agent,
      model,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens: 0,
      status: 200,
      costUsd,
      sessionId,
    });
  }

  return { events, skippedLines };
}
