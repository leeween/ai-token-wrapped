import type { UsageEvent } from '../types.js';

/**
 * Pure parser for OpenCode message JSON (`~/.local/share/opencode/storage/message/<session>/<msg>.json`).
 */
export function parseOpenCodeMessageJson(text: string): UsageEvent | null {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (obj.role !== 'assistant') return null;

  const tokens = obj.tokens as Record<string, unknown> | undefined;
  if (!tokens || typeof tokens !== 'object') return null;

  const cache = tokens.cache as Record<string, unknown> | undefined;
  const inputTokens = typeof tokens.input === 'number' ? tokens.input : 0;
  const outputTokens = typeof tokens.output === 'number' ? tokens.output : 0;
  const reasoningTokens = typeof tokens.reasoning === 'number' ? tokens.reasoning : 0;
  const cacheReadTokens = typeof cache?.read === 'number' ? cache.read : 0;
  const cacheWriteTokens = typeof cache?.write === 'number' ? cache.write : 0;

  if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens === 0) return null;

  const timeObj = obj.time as Record<string, unknown> | undefined;
  const createdMs =
    typeof timeObj?.created === 'number'
      ? timeObj.created
      : typeof obj.createdAt === 'number'
        ? obj.createdAt
        : typeof obj.createdAt === 'string'
          ? Date.parse(obj.createdAt)
          : NaN;
  if (!Number.isFinite(createdMs)) return null;

  const completedMs = typeof timeObj?.completed === 'number' ? timeObj.completed : undefined;
  const latencyMs =
    completedMs !== undefined && completedMs > createdMs ? completedMs - createdMs : undefined;

  const model =
    (typeof obj.modelID === 'string' && obj.modelID) ||
    (typeof obj.model === 'string' && obj.model) ||
    'unknown';
  const provider =
    (typeof obj.providerID === 'string' && obj.providerID) ||
    (typeof obj.provider === 'string' && obj.provider) ||
    undefined;

  const costUsd = typeof obj.cost === 'number' && Number.isFinite(obj.cost) ? obj.cost : undefined;

  return {
    timestamp: new Date(createdMs).toISOString(),
    source: 'opencode',
    agent: 'OpenCode',
    provider,
    model,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    latencyMs,
    status: 200,
    costUsd,
    sessionId: typeof obj.sessionID === 'string' ? obj.sessionID : undefined,
    messageId: typeof obj.id === 'string' ? obj.id : undefined,
  };
}
