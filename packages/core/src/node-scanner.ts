import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { deduplicateEvents } from './dedup.js';
import { parseAiderJsonlText } from './parsers/aider.js';
import {
  buildAntigravityEvent,
  parseAntigravityGenMetadata,
  parseAntigravityStepMetadata,
} from './parsers/antigravity.js';
import { parseClaudeCodeJsonlText } from './parsers/claude-code.js';
import { parseClineRooUiMessagesJson } from './parsers/cline-roo.js';
import { parseCodeBuddyJsonlText } from './parsers/codebuddy.js';
import { parseCodexJsonlText } from './parsers/codex.js';
import { parseDeepSeekDshJsonlText } from './parsers/deepseek-dsh.js';
import { parseGeminiCliJsonText } from './parsers/gemini-cli.js';
import { parseKimiWireJsonlText } from './parsers/kimi-cli.js';
import { parseMagpieLine } from './parsers/magpie.js';
import { parseOpenCodeMessageJson } from './parsers/opencode.js';
import { parsePiJsonlText } from './parsers/pi.js';
import { parseQoderJsonlText } from './parsers/qoder.js';
import { parseQwenCodeText } from './parsers/qwen-code.js';
import { parseTraeAgentText } from './parsers/trae-agent.js';
import type { ScanDiagnostics, SourceId, UsageEvent } from './types.js';

export interface ScanOptions {
  homeDir?: string;
  sources?: SourceId[]; // defaults to all supported local sources
  onProgress?: (diag: ScanDiagnostics) => void;
}

export interface ScanLocalResult {
  events: UsageEvent[];
  removedDuplicates: number;
  diagnostics: ScanDiagnostics[];
}

function walkFiles(dir: string, predicate: (filePath: string, name: string) => boolean, maxDepth = 8): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const visit = (cur: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        visit(full, depth + 1);
      } else if (e.isFile() && predicate(full, e.name)) {
        results.push(full);
      }
    }
  };
  visit(dir, 0);
  return results;
}

async function scanMagpie(home: string): Promise<{ events: UsageEvent[]; diag: ScanDiagnostics }> {
  const start = Date.now();
  const candidates = [
    path.join(home, '.config', 'magpie', 'usage.jsonl'),
    ...(process.env.XDG_CONFIG_HOME ? [path.join(process.env.XDG_CONFIG_HOME, 'magpie', 'usage.jsonl')] : []),
    ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'magpie', 'usage.jsonl')] : []),
  ];
  const uniqueFiles = [...new Set(candidates)].filter((p) => fs.existsSync(p));

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of uniqueFiles) {
    const stream = fs.createReadStream(file, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.trim()) continue;
      const ev = parseMagpieLine(line);
      if (ev) events.push(ev);
      else skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'magpie',
      filesScanned: uniqueFiles.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanClaudeCode(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const dirs = [
    path.join(home, '.claude', 'projects'),
    path.join(home, '.config', 'claude', 'projects'),
  ];
  const files = dirs.flatMap((d) => walkFiles(d, (_, name) => name.endsWith('.jsonl'), 5));

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file, '.jsonl');
      const res = parseClaudeCodeJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'claude-code',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function readTextMaybeCompressed(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.zst') || lower.endsWith('.zstd')) {
    const zstdFn = (zlib as unknown as { zstdDecompressSync?: (buf: Buffer) => Buffer }).zstdDecompressSync;
    if (typeof zstdFn !== 'function') {
      throw new Error('Node >= 22.15 required for .zst/.zstd decompression');
    }
    return zstdFn(fs.readFileSync(filePath)).toString('utf8');
  }
  if (lower.endsWith('.gz')) {
    return zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8');
  }
  return fs.readFileSync(filePath, 'utf8');
}

function scanCodex(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const codexHome = process.env.CODEX_HOME || path.join(home, '.codex');
  const dirs = [path.join(codexHome, 'sessions'), path.join(codexHome, 'archived_sessions')];
  const files = dirs.flatMap((d) =>
    walkFiles(
      d,
      (_, name) =>
        name.endsWith('.jsonl') || name.endsWith('.jsonl.zst') || name.endsWith('.jsonl.gz'),
      6,
    ),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = readTextMaybeCompressed(file);
      const fallbackSession = path.basename(file).replace(/\.jsonl(\.(zst|gz))?$/i, '');
      const res = parseCodexJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'codex',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanGeminiCli(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const base = path.join(home, '.gemini', 'tmp');
  const files = walkFiles(
    base,
    (full, name) => name.startsWith('session-') && name.endsWith('.json') && full.includes('chats'),
    5,
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const res = parseGeminiCliJsonText(text);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'gemini-cli',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanOpenCode(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const dirs = [
    path.join(home, '.local', 'share', 'opencode', 'storage', 'message'),
    ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'opencode', 'storage', 'message')] : []),
  ];
  const files = dirs.flatMap((d) => walkFiles(d, (_, name) => name.endsWith('.json'), 4));

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const ev = parseOpenCodeMessageJson(text);
      if (ev) events.push(ev);
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'opencode',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function getIdeGlobalStorageDirs(home: string): Array<{ dir: string; ide: string }> {
  const bases: Array<{ dir: string; ide: string }> = [];
  if (process.platform === 'win32' && process.env.APPDATA) {
    bases.push(
      { dir: path.join(process.env.APPDATA, 'Code', 'User', 'globalStorage'), ide: 'VS Code' },
      { dir: path.join(process.env.APPDATA, 'Cursor', 'User', 'globalStorage'), ide: 'Cursor' },
      { dir: path.join(process.env.APPDATA, 'Windsurf', 'User', 'globalStorage'), ide: 'Windsurf' },
      { dir: path.join(process.env.APPDATA, 'Trae', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(process.env.APPDATA, 'Trae CN', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(process.env.APPDATA, 'Qoder', 'User', 'globalStorage'), ide: 'Qoder' },
      { dir: path.join(process.env.APPDATA, 'CodeBuddy', 'User', 'globalStorage'), ide: 'CodeBuddy' },
    );
  } else if (process.platform === 'darwin') {
    const appSupport = path.join(home, 'Library', 'Application Support');
    bases.push(
      { dir: path.join(appSupport, 'Code', 'User', 'globalStorage'), ide: 'VS Code' },
      { dir: path.join(appSupport, 'Cursor', 'User', 'globalStorage'), ide: 'Cursor' },
      { dir: path.join(appSupport, 'Windsurf', 'User', 'globalStorage'), ide: 'Windsurf' },
      { dir: path.join(appSupport, 'Trae', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(appSupport, 'Trae CN', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(appSupport, 'Qoder', 'User', 'globalStorage'), ide: 'Qoder' },
      { dir: path.join(appSupport, 'CodeBuddy', 'User', 'globalStorage'), ide: 'CodeBuddy' },
    );
  } else {
    bases.push(
      { dir: path.join(home, '.config', 'Code', 'User', 'globalStorage'), ide: 'VS Code' },
      { dir: path.join(home, '.config', 'Cursor', 'User', 'globalStorage'), ide: 'Cursor' },
      { dir: path.join(home, '.config', 'Windsurf', 'User', 'globalStorage'), ide: 'Windsurf' },
      { dir: path.join(home, '.config', 'Trae', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(home, '.config', 'Trae CN', 'User', 'globalStorage'), ide: 'Trae' },
      { dir: path.join(home, '.config', 'Qoder', 'User', 'globalStorage'), ide: 'Qoder' },
      { dir: path.join(home, '.config', 'CodeBuddy', 'User', 'globalStorage'), ide: 'CodeBuddy' },
    );
  }
  return bases.filter((b) => fs.existsSync(b.dir));
}

function scanClineOrRoo(
  home: string,
  source: 'cline' | 'roo-code' | 'kilo-code',
  extId: string,
): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const storageDirs = getIdeGlobalStorageDirs(home);
  const fileEntries = storageDirs.flatMap(({ dir, ide }) =>
    walkFiles(path.join(dir, extId, 'tasks'), (_, name) => name === 'ui_messages.json', 3).map(
      (file) => ({ file, ide }),
    ),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const { file, ide } of fileEntries) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const taskId = path.basename(path.dirname(file));
      const res = parseClineRooUiMessagesJson(text, source, taskId, ide);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source,
      filesScanned: fileEntries.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanAider(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const candidates = [
    path.join(home, '.aider.analytics.jsonl'),
    path.join(home, '.config', 'aider', 'analytics.jsonl'),
  ];
  const files = [...new Set(candidates)].filter((p) => fs.existsSync(p));

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const res = parseAiderJsonlText(text);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'aider',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

interface NodeSqliteDatabase {
  prepare(sql: string): { all(): Array<Record<string, unknown>> };
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync?: new (path: string, options?: { readOnly?: boolean }) => NodeSqliteDatabase;
}

async function loadNodeSqlite(): Promise<NodeSqliteModule['DatabaseSync'] | null> {
  try {
    // Dynamic import keeps compatibility with Node < 22.5 and bundlers
    const modName = 'node:sqlite';
    const mod = (await import(modName)) as NodeSqliteModule;
    return typeof mod.DatabaseSync === 'function' ? mod.DatabaseSync : null;
  } catch {
    return null;
  }
}

async function scanAntigravity(home: string): Promise<{ events: UsageEvent[]; diag: ScanDiagnostics }> {
  const start = Date.now();
  const dirs = [
    path.join(home, '.gemini', 'antigravity', 'conversations'),
    path.join(home, '.gemini', 'antigravity-cli', 'conversations'),
    path.join(home, '.gemini', 'antigravity-ide', 'conversations'),
  ];
  const files = dirs.flatMap((d) => walkFiles(d, (_, name) => name.endsWith('.db'), 2));
  if (files.length === 0) {
    return {
      events: [],
      diag: {
        source: 'antigravity',
        filesScanned: 0,
        eventsFound: 0,
        skippedLines: 0,
        durationMs: Date.now() - start,
      },
    };
  }

  const DatabaseSync = await loadNodeSqlite();
  if (!DatabaseSync) {
    return {
      events: [],
      diag: {
        source: 'antigravity',
        filesScanned: 0,
        eventsFound: 0,
        skippedLines: files.length,
        durationMs: Date.now() - start,
        error: 'Node >= 22.5 (node:sqlite) required to scan Antigravity conversation DBs',
      },
    };
  }

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    let db: NodeSqliteDatabase | null = null;
    try {
      db = new DatabaseSync(file, { readOnly: true });
      const genRows = db
        .prepare('SELECT idx, data FROM gen_metadata WHERE length(data) > 0')
        .all();
      const stepRows = db
        .prepare('SELECT idx, metadata FROM steps WHERE length(metadata) > 0')
        .all();
      db.close();
      db = null;

      const uuidToTs = new Map<string, number>();
      let fallbackTsMs = 0;
      for (const sr of stepRows) {
        const meta = sr.metadata;
        if (!(meta instanceof Uint8Array)) continue;
        const { timestampMs, uuids } = parseAntigravityStepMetadata(meta);
        if (timestampMs) {
          if (!fallbackTsMs) fallbackTsMs = timestampMs;
          for (const id of uuids) uuidToTs.set(id, timestampMs);
        }
      }
      if (!fallbackTsMs) {
        try {
          fallbackTsMs = fs.statSync(file).mtimeMs;
        } catch {
          fallbackTsMs = Date.now();
        }
      }

      const fallbackSessionId = path.basename(file, '.db');
      for (const gr of genRows) {
        const data = gr.data;
        if (!(data instanceof Uint8Array)) {
          skippedLines++;
          continue;
        }
        const parsed = parseAntigravityGenMetadata(data);
        if (!parsed) {
          skippedLines++;
          continue;
        }
        const tsMs = (parsed.genUuid && uuidToTs.get(parsed.genUuid)) || fallbackTsMs;
        events.push(buildAntigravityEvent(parsed, tsMs, fallbackSessionId));
      }
    } catch {
      skippedLines++;
      try {
        db?.close();
      } catch {
        // ignore close error
      }
    }
  }

  return {
    events,
    diag: {
      source: 'antigravity',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanPi(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const dirs = [
    path.join(home, '.pi', 'agent', 'sessions'),
    ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'pi', 'agent', 'sessions')] : []),
  ];
  const files = [...new Set(dirs)].flatMap((d) =>
    walkFiles(d, (_, name) => name.endsWith('.jsonl'), 5),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file, '.jsonl');
      const res = parsePiJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'pi',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanQwenCode(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const qwenHome = process.env.QWEN_HOME || path.join(home, '.qwen');
  const jsonlFiles = walkFiles(path.join(qwenHome, 'projects'), (_, name) => name.endsWith('.jsonl'), 5);
  const legacyJsonFiles = walkFiles(
    path.join(qwenHome, 'tmp'),
    (full, name) => name.startsWith('session-') && name.endsWith('.json') && full.includes('chats'),
    5,
  );
  const files = [...new Set([...jsonlFiles, ...legacyJsonFiles])];

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file).replace(/\.(jsonl|json)$/i, '');
      const res = parseQwenCodeText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'qwen-code',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanKimiCli(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const dirs = [
    path.join(home, '.kimi', 'sessions'),
    path.join(home, '.kimi-code', 'sessions'),
    ...(process.env.KIMI_SHARE_DIR ? [path.join(process.env.KIMI_SHARE_DIR, 'sessions')] : []),
  ];
  const files = [...new Set(dirs)].flatMap((d) =>
    walkFiles(d, (_, name) => name === 'wire.jsonl', 6),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const normalized = file.replace(/\\/g, '/');
      const isSubagent = normalized.includes('/agents/');
      const parts = normalized.split('/');
      const sessionsIdx = parts.lastIndexOf('sessions');
      const fallbackSession =
        sessionsIdx >= 0 && parts.length > sessionsIdx + 2
          ? parts[sessionsIdx + 2]
          : path.basename(path.dirname(file));
      const res = parseKimiWireJsonlText(text, fallbackSession, { isSubagent });
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'kimi-cli',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanCodeBuddy(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const base = process.env.CODEBUDDY_CONFIG_DIR || path.join(home, '.codebuddy');
  const dirs = [path.join(base, 'projects'), path.join(base, 'sessions')];
  const files = [...new Set(dirs)].flatMap((d) =>
    walkFiles(d, (_, name) => name.endsWith('.jsonl'), 5),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file, '.jsonl');
      const res = parseCodeBuddyJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'codebuddy',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanQoder(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const base = process.env.QODER_HOME || process.env.QODER_CONFIG_DIR || path.join(home, '.qoder');
  const dirs = [path.join(base, 'projects'), path.join(base, 'logs', 'sessions')];
  const files = [...new Set(dirs)].flatMap((d) =>
    walkFiles(d, (_, name) => name.endsWith('.jsonl'), 6),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;
  let zeroTokenEvents = 0;

  for (const file of files) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file, '.jsonl');
      const res = parseQoderJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
      zeroTokenEvents += res.zeroTokenEvents;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'qoder',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
      ...(events.length === 0 && zeroTokenEvents > 0
        ? {
            error: `Scanned ${files.length} file(s), skipped ${zeroTokenEvents} zero-token record(s) (Qoder local logs omit token counts in cloud-billed mode)`,
          }
        : {}),
    },
  };
}

function scanTraeAgent(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const traeHome = process.env.TRAE_HOME || path.join(home, '.trae');
  const homeFiles = walkFiles(
    traeHome,
    (_, name) =>
      name.endsWith('.jsonl') ||
      (name.endsWith('.json') && (name.includes('trajectory') || name.includes('session'))),
    5,
  );
  const cwdTrajDir = path.join(process.cwd(), 'trajectories');
  const cwdFiles = walkFiles(cwdTrajDir, (_, name) => name.endsWith('.json'), 3);
  const files = [...new Set([...homeFiles, ...cwdFiles])];

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const stat = fs.statSync(file);
      if (stat.size > 32 * 1024 * 1024) {
        skippedLines++;
        continue;
      }
      const text = fs.readFileSync(file, 'utf8');
      const fallbackSession = path.basename(file).replace(/\.(jsonl|json)$/i, '');
      const res = parseTraeAgentText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'trae-agent',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

function scanDeepSeekDsh(home: string): { events: UsageEvent[]; diag: ScanDiagnostics } {
  const start = Date.now();
  const dshHome = process.env.DSH_HOME || path.join(home, '.dsh');
  const dirs = [path.join(dshHome, 'sessions')];
  const files = [...new Set(dirs)].flatMap((d) =>
    walkFiles(
      d,
      (_, name) =>
        name.endsWith('.jsonl') ||
        name.endsWith('.jsonl.zst') ||
        name.endsWith('.jsonl.zstd') ||
        name.endsWith('.jsonl.gz'),
      6,
    ),
  );

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (const file of files) {
    try {
      const text = readTextMaybeCompressed(file);
      const fallbackSession =
        path.basename(path.dirname(file)) ||
        path.basename(file).replace(/\.jsonl(\.(zstd?|gz))?$/i, '');
      const res = parseDeepSeekDshJsonlText(text, fallbackSession);
      for (const ev of res.events) events.push(ev);
      skippedLines += res.skippedLines;
    } catch {
      skippedLines++;
    }
  }

  return {
    events,
    diag: {
      source: 'deepseek-dsh',
      filesScanned: files.length,
      eventsFound: events.length,
      skippedLines,
      durationMs: Date.now() - start,
    },
  };
}

const DEFAULT_SOURCES: SourceId[] = [
  'magpie',
  'antigravity',
  'pi',
  'claude-code',
  'codex',
  'gemini-cli',
  'qwen-code',
  'kimi-cli',
  'codebuddy',
  'qoder',
  'trae-agent',
  'deepseek-dsh',
  'opencode',
  'cline',
  'roo-code',
  'kilo-code',
  'aider',
];

export async function scanLocalUsage(options?: ScanOptions): Promise<ScanLocalResult> {
  const home = options?.homeDir || os.homedir();
  const enabled = new Set<SourceId>(options?.sources ?? DEFAULT_SOURCES);
  const diagnostics: ScanDiagnostics[] = [];
  const allEvents: UsageEvent[] = [];

  const record = (res: { events: UsageEvent[]; diag: ScanDiagnostics }) => {
    diagnostics.push(res.diag);
    for (const ev of res.events) allEvents.push(ev);
    options?.onProgress?.(res.diag);
  };

  if (enabled.has('magpie')) record(await scanMagpie(home));
  if (enabled.has('antigravity')) record(await scanAntigravity(home));
  if (enabled.has('pi')) record(scanPi(home));
  if (enabled.has('claude-code')) record(scanClaudeCode(home));
  if (enabled.has('codex')) record(scanCodex(home));
  if (enabled.has('gemini-cli')) record(scanGeminiCli(home));
  if (enabled.has('qwen-code')) record(scanQwenCode(home));
  if (enabled.has('kimi-cli')) record(scanKimiCli(home));
  if (enabled.has('codebuddy')) record(scanCodeBuddy(home));
  if (enabled.has('qoder')) record(scanQoder(home));
  if (enabled.has('trae-agent')) record(scanTraeAgent(home));
  if (enabled.has('deepseek-dsh')) record(scanDeepSeekDsh(home));
  if (enabled.has('opencode')) record(scanOpenCode(home));
  if (enabled.has('cline')) record(scanClineOrRoo(home, 'cline', 'saoudrizwan.claude-dev'));
  if (enabled.has('roo-code')) record(scanClineOrRoo(home, 'roo-code', 'rooveterinaryinc.roo-cline'));
  if (enabled.has('kilo-code')) record(scanClineOrRoo(home, 'kilo-code', 'kilocode.kilo-code'));
  if (enabled.has('aider')) record(scanAider(home));

  const deduped = deduplicateEvents(allEvents);
  return {
    events: deduped.events,
    removedDuplicates: deduped.removedDuplicates,
    diagnostics,
  };
}
