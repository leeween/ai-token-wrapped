import { eventsToSnapshot } from './aggregator.js';
import { isWrappedSnapshot } from './codec.js';
import { deduplicateEvents } from './dedup.js';
import { parseAiderJsonlText } from './parsers/aider.js';
import { parseClaudeCodeJsonlText } from './parsers/claude-code.js';
import { parseClineRooUiMessagesJson } from './parsers/cline-roo.js';
import { parseCodexJsonlText } from './parsers/codex.js';
import { parseMagpieCsv } from './parsers/csv.js';
import { parseGeminiCliJsonText } from './parsers/gemini-cli.js';
import { parseMagpieJsonlText } from './parsers/magpie.js';
import { parseOpenCodeMessageJson } from './parsers/opencode.js';
import { parsePiJsonlText } from './parsers/pi.js';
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
    | 'opencode-json'
    | 'cline-json'
    | 'aider-jsonl'
    | 'pi-jsonl';
  eventsCount: number;
}

/**
 * Pure browser-compatible auto-detecting file importer.
 * Accepts exported AI Token Wrapped `.json`, Magpie `.csv`, Cursor `.csv`, `usage.jsonl`,
 * Claude Code `.jsonl`, Codex `.jsonl`, Gemini CLI `.json`, OpenCode `.json`,
 * Cline/Roo/Kilo `ui_messages.json`, and Aider `.jsonl`.
 */
export function parseUploadedFile(
  fileName: string,
  text: string,
  options?: { year?: number | 'all'; deviceLabel?: string },
): ImportedFileResult {
  const year = options?.year ?? 'all';
  const baseLabel = options?.deviceLabel?.trim() || fileName.replace(/\.(json|jsonl|csv)$/i, '');
  const trimmed = text.trim();

  // 1. Try JSON (WrappedSnapshot, Gemini CLI chat, OpenCode message, or Cline/Roo/Kilo array)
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
        const lowerName = fileName.toLowerCase();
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
      // OpenCode message JSON?
      const oc = parseOpenCodeMessageJson(trimmed);
      if (oc) {
        const snap = eventsToSnapshot([oc], { year, deviceLabel: baseLabel });
        return { snapshot: snap, detectedFormat: 'opencode-json', eventsCount: 1 };
      }
      // Gemini CLI session json?
      const gemini = parseGeminiCliJsonText(trimmed);
      if (gemini.events.length > 0) {
        const snap = eventsToSnapshot(gemini.events, { year, deviceLabel: baseLabel });
        return { snapshot: snap, detectedFormat: 'gemini-json', eventsCount: gemini.events.length };
      }
    } catch {
      // Fall through to JSONL detection
    }
  }

  // 2. CSV detection (Magpie CSV & Cursor Dashboard CSV)
  if (fileName.toLowerCase().endsWith('.csv') || (!trimmed.startsWith('{') && trimmed.includes(','))) {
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

  // 3. JSONL auto-detection (Magpie vs Codex vs Claude Code vs Aider)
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

  // Final fallback: try Magpie JSONL anyway
  const magpieFallback = parseMagpieJsonlText(trimmed);
  if (magpieFallback.events.length > 0) {
    const snap = eventsToSnapshot(magpieFallback.events, { year, deviceLabel: baseLabel });
    return { snapshot: snap, detectedFormat: 'magpie-jsonl', eventsCount: magpieFallback.events.length };
  }

  throw new Error(`Unsupported or empty AI usage file: ${fileName}`);
}
