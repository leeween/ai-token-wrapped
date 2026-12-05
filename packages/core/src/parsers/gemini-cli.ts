import type { UsageEvent } from '../types.js';

/**
 * Pure parser for Gemini CLI session JSON (`~/.gemini/tmp/<project>/chats/session-*.json`).
 */
export function parseGeminiCliJsonText(text: string): { events: UsageEvent[]; skippedLines: number } {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { events: [], skippedLines: 1 };
  }

  const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId : undefined;
  const fallbackStart = typeof obj.startTime === 'string' ? obj.startTime : '';
  const messages = Array.isArray(obj.messages) ? obj.messages : [];

  const events: UsageEvent[] = [];
  for (const rawMsg of messages) {
    if (!rawMsg || typeof rawMsg !== 'object') continue;
    const msg = rawMsg as Record<string, unknown>;
    const tokens = msg.tokens as Record<string, unknown> | undefined;
    if (!tokens || typeof tokens !== 'object') continue;

    const ts =
      (typeof msg.timestamp === 'string' && msg.timestamp) || fallbackStart;
    if (!ts || !Number.isFinite(Date.parse(ts))) continue;

    const rawIn = typeof tokens.input === 'number' ? tokens.input : 0;
    const out = typeof tokens.output === 'number' ? tokens.output : 0;
    const cached = typeof tokens.cached === 'number' ? tokens.cached : 0;
    const thoughts = typeof tokens.thoughts === 'number' ? tokens.thoughts : 0;
    const tool = typeof tokens.tool === 'number' ? tokens.tool : 0;

    // Gemini CLI `input` typically includes `cached`; split cleanly if cached <= input
    const uncachedIn = cached > 0 && rawIn >= cached ? rawIn - cached : rawIn;
    if (uncachedIn + out + cached + thoughts === 0) continue;

    events.push({
      timestamp: ts,
      source: 'gemini-cli',
      agent: 'Gemini CLI',
      provider: 'Google',
      model: (typeof msg.model === 'string' && msg.model) || 'gemini',
      inputTokens: uncachedIn,
      outputTokens: out + tool,
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
      reasoningTokens: thoughts,
      status: 200,
      sessionId,
      messageId: typeof msg.id === 'string' ? msg.id : undefined,
    });
  }

  return { events, skippedLines: 0 };
}
