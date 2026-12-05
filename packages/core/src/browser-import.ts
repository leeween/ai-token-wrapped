import { eventsToSnapshot } from './aggregator.js';
import { isWrappedSnapshot } from './codec.js';
import { deduplicateEvents } from './dedup.js';
import { parseAiderJsonlText } from './parsers/aider.js';
import { parseClaudeCodeJsonlText } from './parsers/claude-code.js';
import { parseClineRooUiMessagesJson } from './parsers/cline-roo.js';
import { parseCodeBuddyJsonlText } from './parsers/codebuddy.js';
import { parseCodexJsonlText } from './parsers/codex.js';
import { parseMagpieCsv } from './parsers/csv.js';
import { parseDeepSeekDshJsonlText } from './parsers/deepseek-dsh.js';
import { parseGeminiCliJsonText } from './parsers/gemini-cli.js';
import { parseKimiWireJsonlText } from './parsers/kimi-cli.js';
import { parseMagpieJsonlText } from './parsers/magpie.js';
import { parseOpenCodeMessageJson } from './parsers/opencode.js';
import { parsePiJsonlText } from './parsers/pi.js';
import { parseQoderJsonlText } from './parsers/qoder.js';
import { parseQwenCodeText } from './parsers/qwen-code.js';
import { parseTraeAgentText } from './parsers/trae-agent.js';
import type { WrappedSnapshot } from './types.js';

export interface ImportedFileResult {
  snapshot: WrappedSnapshot;
  detectedFormat:
    | 'snapshot-json'
    | 'magpie-csv'
    | 'cursor-csv'
    | 'magpie-jsonl'
    | 'claude-jsonl'
    | 'codex-jsonl'
    | 'gemini-json'
    | 'qwen-json'
    | 'qwen-jsonl'
    | 'kimi-jsonl'
    | 'codebuddy-jsonl'
    | 'qoder-jsonl'
    | 'trae-json'
    | 'deepseek-dsh-jsonl'
    | 'opencode-json'
    | 'cline-json'
    | 'aider-jsonl'
    | 'pi-jsonl';
  eventsCount: number;
}

/**
 * Pure browser-compatible auto-detecting file importer.
 * Accepts exported AI Token Wrapped `.json`, Magpie `.csv`, Cursor `.csv`, `usage.jsonl`,
 * Claude Code `.jsonl`, Codex `.jsonl`, Gemini CLI `.json`, Qwen Code `.jsonl`/`.json`,
 * Kimi CLI `wire.jsonl`, CodeBuddy `.jsonl`, Qoder `.jsonl`, Trae Agent `trajectory_*.json`,
 * DeepSeek Harness (`dsh`) `.jsonl`, OpenCode `.json`, Cline/Roo/Kilo `ui_messages.json`,
 * Pi `.jsonl`, and Aider `.jsonl`.
 */
export function parseUploadedFile(
  fileName: string,
  text: string,
  options?: { year?: number | 'all'; deviceLabel?: string },
): ImportedFileResult {
  const year = options?.year ?? 'all';
  const lowerName = fileName.toLowerCase();
  const baseLabel = options?.deviceLabel?.trim() || fileName.replace(/\.(json|jsonl|csv)$/i, '');
  const trimmed = text.trim();

  // 1. Try JSON (WrappedSnapshot, Trae trajectory, Gemini/Qwen session, OpenCode message, or Cline/Roo/Kilo array)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (isWrappedSnapshot(parsed)) {
        const eventsCount = Object.values(parsed.daily).reduce((acc, d) => acc + d.requests, 0);
        return {
          snapshot: parsed,
          detectedFormat: 'snapshot-json',
          eventsCount,
        };
      }
      if (Array.isArray(parsed)) {
        const src = lowerName.includes('kilo')
          ? 'kilo-code'
          : lowerName.includes('roo')
            ? 'roo-code'
            : 'cline';
        const cline = parseClineRooUiMessagesJson(trimmed, src);
        if (cline.events.length > 0) {
          const snap = eventsToSnapshot(cline.events, { year, deviceLabel: baseLabel });
          return { snapshot: snap, detectedFormat: 'cline-json', eventsCount: cline.events.length };
        }
      }
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        // Trae Agent trajectory JSON?
        if (Array.isArray(obj.llm_interactions) || Array.isArray(obj.agent_steps)) {
          const trae = parseTraeAgentText(trimmed, baseLabel);
          if (trae.events.length > 0) {
            const snap = eventsToSnapshot(trae.events, { year, deviceLabel: baseLabel });
            return { snapshot: snap, detectedFormat: 'trae-json', eventsCount: trae.events.length };
          }
        }
      }
      // OpenCode message JSON?
      const oc = parseOpenCodeMessageJson(trimmed);
      if (oc) {
        const snap = eventsToSnapshot([oc], { year, deviceLabel: baseLabel });
        return { snapshot: snap, detectedFormat: 'opencode-json', eventsCount: 1 };
      }
      // Qwen Code legacy session JSON vs Gemini CLI session JSON (both have `{ messages: [...] }`)
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).messages)) {
        const looksLikeQwenJson =
          lowerName.includes('qwen') ||
          trimmed.includes('"usageMetadata"') ||
          trimmed.includes('"qwen');
        if (looksLikeQwenJson) {
          const qwen = parseQwenCodeText(trimmed, baseLabel);
          if (qwen.events.length > 0) {
            const snap = eventsToSnapshot(qwen.events, { year, deviceLabel: baseLabel });
            return { snapshot: snap, detectedFormat: 'qwen-json', eventsCount: qwen.events.length };
          }
        }
        // Gemini CLI session json?
        const gemini = parseGeminiCliJsonText(trimmed);
        if (gemini.events.length > 0) {
          const snap = eventsToSnapshot(gemini.events, { year, deviceLabel: baseLabel });
          return { snapshot: snap, detectedFormat: 'gemini-json', eventsCount: gemini.events.length };
        }
      }
    } catch {
      // Fall through to JSONL detection
    }
  }

  // 2. CSV detection (Magpie CSV & Cursor Dashboard CSV)
  if (lowerName.endsWith('.csv') || (!trimmed.startsWith('{') && trimmed.includes(','))) {
    const csv = parseMagpieCsv(trimmed);
    if (csv.events.length > 0) {
      const deduped = deduplicateEvents(csv.events);
      const snap = eventsToSnapshot(deduped.events, { year, deviceLabel: baseLabel });
      return {
        snapshot: snap,
        detectedFormat: csv.isCursorCsv ? 'cursor-csv' : 'magpie-csv',
        eventsCount: deduped.events.length,
      };
    }
  }

  // 3. JSONL auto-detection
  const sample = trimmed.slice(0, 8000);
  if (sample.includes('"token_count"') || sample.includes('"session_meta"') || sample.includes('"turn_context"')) {
    const codex = parseCodexJsonlText(trimmed);
    if (codex.events.length > 0) {
      const snap = eventsToSnapshot(codex.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'codex-jsonl', eventsCount: codex.events.length };
    }
  }

  if (sample.includes('"cache_read"') || sample.includes('"route_id"') || sample.includes('"ttft_ms"') || sample.includes('"ep"')) {
    const magpie = parseMagpieJsonlText(trimmed);
    if (magpie.events.length > 0) {
      const deduped = deduplicateEvents(magpie.events);
      const snap = eventsToSnapshot(deduped.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'magpie-jsonl', eventsCount: deduped.events.length };
    }
  }

  if (
    sample.includes('"StatusUpdate"') ||
    sample.includes('"input_other"') ||
    sample.includes('"inputOther"') ||
    sample.includes('"usage.record"') ||
    lowerName.includes('wire') ||
    lowerName.includes('kimi')
  ) {
    const kimi = parseKimiWireJsonlText(trimmed, baseLabel);
    if (kimi.events.length > 0) {
      const snap = eventsToSnapshot(kimi.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'kimi-jsonl', eventsCount: kimi.events.length };
    }
  }

  if (sample.includes('"usageMetadata"') || sample.includes('"usage_metadata"') || lowerName.includes('qwen')) {
    const qwen = parseQwenCodeText(trimmed, baseLabel);
    if (qwen.events.length > 0) {
      const snap = eventsToSnapshot(qwen.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'qwen-jsonl', eventsCount: qwen.events.length };
    }
  }

  if (
    sample.includes('"assistant/message"') ||
    sample.includes('"uncachedInputTokens"') ||
    sample.includes('"prompt_cache_hit_tokens"') ||
    lowerName.includes('dsh') ||
    (sample.includes('"seq"') && sample.includes('"inputTokens"') && sample.includes('"cacheReadTokens"'))
  ) {
    const dsh = parseDeepSeekDshJsonlText(trimmed, baseLabel);
    if (dsh.events.length > 0) {
      const snap = eventsToSnapshot(dsh.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'deepseek-dsh-jsonl', eventsCount: dsh.events.length };
    }
  }

  if (sample.includes('"model.response.completed"') || lowerName.includes('qoder')) {
    const qoder = parseQoderJsonlText(trimmed, baseLabel);
    if (qoder.events.length > 0) {
      const snap = eventsToSnapshot(qoder.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'qoder-jsonl', eventsCount: qoder.events.length };
    }
  }

  if (sample.includes('"usage_update"') || sample.includes('"model_calls"') || lowerName.includes('codebuddy')) {
    const cb = parseCodeBuddyJsonlText(trimmed, baseLabel);
    if (cb.events.length > 0) {
      const snap = eventsToSnapshot(cb.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'codebuddy-jsonl', eventsCount: cb.events.length };
    }
  }

  const claude = parseClaudeCodeJsonlText(trimmed);
  if (claude.events.length > 0) {
    const snap = eventsToSnapshot(claude.events, { year, deviceLabel: baseLabel });
    return { snapshot: snap, detectedFormat: 'claude-jsonl', eventsCount: claude.events.length };
  }

  const pi = parsePiJsonlText(trimmed);
  if (pi.events.length > 0) {
    const snap = eventsToSnapshot(pi.events, { year, deviceLabel: baseLabel });
    return { snapshot: snap, detectedFormat: 'pi-jsonl', eventsCount: pi.events.length };
  }

  const aider = parseAiderJsonlText(trimmed);
  if (aider.events.length > 0) {
    const snap = eventsToSnapshot(aider.events, { year, deviceLabel: baseLabel });
    return { snapshot: snap, detectedFormat: 'aider-jsonl', eventsCount: aider.events.length };
  }

  if (lowerName.includes('trae') || sample.includes('"llm_usage"')) {
    const trae = parseTraeAgentText(trimmed, baseLabel);
    if (trae.events.length > 0) {
      const snap = eventsToSnapshot(trae.events, { year, deviceLabel: baseLabel });
      return { snapshot: snap, detectedFormat: 'trae-json', eventsCount: trae.events.length };
    }
  }

  // Final fallback: try Magpie JSONL anyway
  const magpieFallback = parseMagpieJsonlText(trimmed);
  if (magpieFallback.events.length > 0) {
    const deduped = deduplicateEvents(magpieFallback.events);
    const snap = eventsToSnapshot(deduped.events, { year, deviceLabel: baseLabel });
    return { snapshot: snap, detectedFormat: 'magpie-jsonl', eventsCount: deduped.events.length };
  }

  throw new Error(`Unsupported or empty AI usage file: ${fileName}`);
}
