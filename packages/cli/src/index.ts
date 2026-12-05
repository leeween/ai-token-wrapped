import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  eventsToSnapshot,
  mergeSnapshots,
  parseUploadedFile,
  scanLocalUsage,
  snapshotToReport,
  type SourceId,
  type WrappedReport,
  type WrappedSnapshot,
} from '@ai-token-wrapped/core/node';

declare const __CLI_VERSION__: string | undefined;
const VERSION = typeof __CLI_VERSION__ === 'string' ? __CLI_VERSION__ : '0.1.0';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  violet: '\x1b[35m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};

function fmtTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function fmtUsd(n: number): string {
  if (n >= 1000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  return `$${n.toFixed(2)}`;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function printHelp(): void {
  console.log(`
${C.bold}${C.violet}AI Token Wrapped${C.reset} ${C.dim}v${VERSION}${C.reset}
100% local, privacy-first Year-in-Review for your AI coding agents & Magpie gateway.

${C.bold}USAGE${C.reset}
  npx ai-token-wrapped [options]
  npx ai-token-wrapped merge <file1> <file2> [...] [options]

${C.bold}OPTIONS${C.reset}
  --year <2026|all>        Target year to summarize (default: current year)
  --name <handle>          Display name / GitHub handle shown on share card
  --device <label>         Device label for multi-machine merging (default: hostname)
  --source <list>          Comma-separated sources: magpie,antigravity,pi,claude-code,codex,gemini-cli,qwen-code,kimi-cli,codebuddy,qoder,trae-agent,deepseek-dsh,opencode,cline,roo-code,kilo-code,aider
  --export <path>          Export privacy-safe snapshot JSON (no prompts/keys/paths)
  --merge <path>           Merge extra snapshot JSON / Magpie CSV with this machine's scan (repeatable)
  --port <num>             Local preview server port (default: 0 = auto)
  --no-open                Do not automatically open browser
  --serve                  When combined with --export, still launch local web preview
  -h, --help               Show this help
  -v, --version            Show version

${C.bold}MULTI-MACHINE EXAMPLES${C.reset}
  # 1. Export lightweight snapshot on Machine A (Work Mac):
  npx ai-token-wrapped --export mac.json --device "MacBook Pro"

  # 2. Scan Machine B (Home PC) and merge Machine A automatically:
  npx ai-token-wrapped --merge mac.json --device "Home PC"

  # 3. Or merge multiple exported files directly:
  npx ai-token-wrapped merge mac.json home.json server.json --name "YourName"
`);
}

interface ParsedArgs {
  subcommand: 'scan' | 'merge';
  positional: string[];
  year: number | 'all';
  name?: string;
  device?: string;
  sources?: SourceId[];
  exportPath?: string;
  mergePaths: string[];
  port: number;
  noOpen: boolean;
  serve: boolean;
  help: boolean;
  version: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const args: ParsedArgs = {
    subcommand: 'scan',
    positional: [],
    year: new Date().getFullYear(),
    mergePaths: [],
    port: 0,
    noOpen: false,
    serve: false,
    help: false,
    version: false,
  };

  let i = 0;
  if (argv[0] === 'merge') {
    args.subcommand = 'merge';
    i = 1;
  }

  for (; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '-h' || a === '--help') {
      args.help = true;
    } else if (a === '-v' || a === '--version') {
      args.version = true;
    } else if (a === '--no-open') {
      args.noOpen = true;
    } else if (a === '--serve') {
      args.serve = true;
    } else if (a === '--year' && argv[i + 1]) {
      const val = argv[++i]!;
      args.year = val.toLowerCase() === 'all' ? 'all' : Number(val) || new Date().getFullYear();
    } else if (a === '--name' && argv[i + 1]) {
      args.name = argv[++i]!;
    } else if (a === '--device' && argv[i + 1]) {
      args.device = argv[++i]!;
    } else if (a === '--source' && argv[i + 1]) {
      const raw = argv[++i]!;
      if (raw.toLowerCase() !== 'all') {
        args.sources = raw
          .split(',')
          .map((s) => s.trim() as SourceId)
          .filter(Boolean);
      }
    } else if ((a === '--export' || a === '--json') && argv[i + 1]) {
      args.exportPath = argv[++i]!;
    } else if (a === '--merge' && argv[i + 1]) {
      args.mergePaths.push(argv[++i]!);
    } else if (a === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]!) || 0;
    } else if (!a.startsWith('-')) {
      args.positional.push(a);
    }
  }

  return args;
}

function loadSnapshotFromFile(filePath: string, year: number | 'all'): WrappedSnapshot {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`File not found: ${abs}`);
  }
  const text = fs.readFileSync(abs, 'utf8');
  const res = parseUploadedFile(path.basename(abs), text, { year });
  return res.snapshot;
}

function printSummary(report: WrappedReport): void {
  const yearStr = report.year === 'all' ? 'ALL TIME' : String(report.year);
  console.log('');
  console.log(`${C.bold}${C.violet}╔══════════════════════════════════════════════════════════╗${C.reset}`);
  console.log(
    `${C.bold}${C.violet}║${C.reset}  ${C.bold}AI TOKEN WRAPPED · ${yearStr}${C.reset}  ${C.dim}[${report.tier.code}]${C.reset}`,
  );
  console.log(`${C.bold}${C.violet}╚══════════════════════════════════════════════════════════╝${C.reset}`);
  console.log(
    `  ${C.bold}Total Tokens:${C.reset}     ${C.cyan}${C.bold}${fmtTokens(report.totals.totalTokens)}${C.reset}  ${C.dim}(In ${fmtTokens(report.totals.inputTokens)} · Out ${fmtTokens(report.totals.outputTokens)} · Cache ${fmtTokens(report.totals.cacheReadTokens + report.totals.cacheWriteTokens)})${C.reset}`,
  );
  console.log(
    `  ${C.bold}Requests:${C.reset}         ${report.totals.requests.toLocaleString('en-US')}  ${C.dim}(Active Days: ${report.totals.activeDays} · Streak: ${report.streaks.longestDays}d)${C.reset}`,
  );
  console.log(
    `  ${C.bold}Cache Hit Rate:${C.reset}   ${C.green}${(report.totals.cacheHitRate * 100).toFixed(1)}%${C.reset}  ${C.dim}(Est. Value ${fmtUsd(report.totals.estimatedCostUsd)} · Saved ${fmtUsd(report.totals.cacheSavingsUsd)})${C.reset}`,
  );
  if (report.streaks.peakDay) {
    console.log(
      `  ${C.bold}Peak Day:${C.reset}         ${report.streaks.peakDay.date}  ${C.yellow}${fmtTokens(report.streaks.peakDay.tokens)}${C.reset} (${report.streaks.peakDay.requests} reqs)`,
    );
  }
  if (report.records.longestMarathon) {
    const m = report.records.longestMarathon.durationMinutes;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    console.log(
      `  ${C.bold}Longest Marathon:${C.reset} ${h}h ${rem}m  ${C.dim}(${report.records.longestMarathon.date}, ${fmtTokens(report.records.longestMarathon.tokens)} tokens)${C.reset}`,
    );
  }
  if (report.records.latestNight || report.records.earliestMorning) {
    const late = report.records.latestNight
      ? `${pad2(report.records.latestNight.hour)}:${pad2(report.records.latestNight.minute)} (${report.records.latestNight.date})`
      : '—';
    const early = report.records.earliestMorning
      ? `${pad2(report.records.earliestMorning.hour)}:${pad2(report.records.earliestMorning.minute)} (${report.records.earliestMorning.date})`
      : '—';
    console.log(`  ${C.bold}Bio-Clock:${C.reset}        Latest Night ${late}  |  Earliest ${early}`);
  }
  if (report.records.heaviestRequest) {
    console.log(
      `  ${C.bold}Heaviest Call:${C.reset}    ${C.yellow}${fmtTokens(report.records.heaviestRequest.tokens)}${C.reset}  ${C.dim}(${report.records.heaviestRequest.date} · ${report.records.heaviestRequest.model})${C.reset}`,
    );
  }
  if (report.sessions.hasSessionMetrics || report.agentic.hasToolMetrics) {
    const parts: string[] = [];
    if (report.sessions.hasSessionMetrics) {
      parts.push(`${report.sessions.totalSessions.toLocaleString('en-US')} sessions (avg ${report.sessions.avgTurnsPerSession.toFixed(1)} turns)`);
    }
    if (report.agentic.hasToolMetrics) {
      parts.push(`Tool-Use ${(report.agentic.toolCallRate * 100).toFixed(0)}%`);
    }
    if (report.agentic.hasSubagentMetrics) {
      parts.push(`${report.agentic.subagentRequests} subagents`);
    }
    console.log(`  ${C.bold}Agentic Depth:${C.reset}    ${parts.join(' · ')}`);
  }
  console.log(
    `  ${C.bold}Persona:${C.reset}          ${C.violet}${report.persona.titleEn}${C.reset} / ${report.persona.titleZh}`,
  );
  console.log(
    `  ${C.bold}Badges Unlocked:${C.reset}  ${C.green}${report.badgeSummary.unlockedCount}/${report.badgeSummary.totalCount}${C.reset}${
      report.badgeSummary.topUnlocked.length > 0
        ? `  ${C.dim}(${report.badgeSummary.topUnlocked.map((b) => b.titleZh).join(' · ')})${C.reset}`
        : ''
    }`,
  );
  if (report.topAgents.length > 0) {
    console.log(`  ${C.bold}Top Clients:${C.reset}`);
    for (const a of report.topAgents.slice(0, 4)) {
      console.log(
        `    ${C.violet}•${C.reset} ${a.name.padEnd(28)} ${fmtTokens(a.tokens).padStart(8)} (${Math.round(a.share * 100)}%)`,
      );
    }
  }
  if (report.topModels.length > 0) {
    console.log(`  ${C.bold}Top Models:${C.reset}`);
    for (const m of report.topModels.slice(0, 4)) {
      const tps = m.avgTps ? ` · ${Math.round(m.avgTps)} tok/s` : '';
      console.log(
        `    ${C.cyan}•${C.reset} ${m.name.padEnd(28)} ${fmtTokens(m.tokens).padStart(8)} (${Math.round(m.share * 100)}%${tps})`,
      );
    }
  }
  if (report.devices.length > 1) {
    console.log(
      `  ${C.bold}Merged Devices:${C.reset}   ${report.devices.map((d) => `${d.deviceLabel} (${fmtTokens(d.tokens)})`).join(', ')}`,
    );
  }
  console.log('');
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function openBrowser(url: string): void {
  if (process.platform === 'win32') {
    execFile('cmd', ['/c', 'start', '', url], () => {});
  } else if (process.platform === 'darwin') {
    execFile('open', [url], () => {});
  } else {
    execFile('xdg-open', [url], () => {});
  }
}

function findWebDistDir(): string | null {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(thisDir, 'web'),
    path.resolve(thisDir, '../../web/dist'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'index.html'))) return c;
  }
  return null;
}

async function startLocalServer(
  snapshot: WrappedSnapshot,
  port: number,
  autoOpen: boolean,
): Promise<void> {
  const webDir = findWebDistDir();
  if (!webDir) {
    console.error(`${C.red}Could not locate bundled web assets (dist/web). Run pnpm build first.${C.reset}`);
    process.exit(1);
  }

  const indexHtmlRaw = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
  // Escape </script> safely when embedding snapshot JSON
  const safeJson = JSON.stringify(snapshot).replace(/</g, '\\u003c');
  const injectedHtml = indexHtmlRaw.replace(
    '</head>',
    `<script>window.__WRAPPED_SNAPSHOT__=${safeJson};</script></head>`,
  );

  const server = http.createServer((req, res) => {
    const reqUrl = (req.url ?? '/').split('?')[0] ?? '/';
    if (reqUrl === '/' || reqUrl === '/index.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(injectedHtml);
      return;
    }
    if (reqUrl === '/api/snapshot.json') {
      res.writeHead(200, { 'Content-Type': MIME['.json'] });
      res.end(JSON.stringify(snapshot));
      return;
    }

    const rel = path.normalize(reqUrl).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(webDir, rel);
    if (filePath.startsWith(webDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // SPA fallback
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    res.end(injectedHtml);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://127.0.0.1:${actualPort}`;

  console.log(`${C.green}${C.bold}✓ Local preview ready:${C.reset} ${C.cyan}${url}${C.reset}`);
  console.log(`${C.dim}  100% local server (bound to 127.0.0.1). Press Ctrl+C to stop.${C.reset}\n`);

  if (autoOpen) {
    openBrowser(url);
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  if (args.version) {
    console.log(VERSION);
    return;
  }

  let finalSnapshot: WrappedSnapshot;
  let finalReport: WrappedReport;

  if (args.subcommand === 'merge') {
    const files = [...args.positional, ...args.mergePaths];
    if (files.length === 0) {
      console.error(`${C.red}Please provide at least one file to merge.${C.reset}`);
      printHelp();
      process.exit(1);
    }
    console.log(`${C.dim}Merging ${files.length} snapshot/usage file(s)...${C.reset}`);
    const loaded = files.map((f) => loadSnapshotFromFile(f, args.year));
    const merged = mergeSnapshots(loaded, { username: args.name });
    if (merged.skippedDuplicateIds.length > 0) {
      console.log(
        `${C.yellow}Skipped ${merged.skippedDuplicateIds.length} duplicate snapshot(s) automatically.${C.reset}`,
      );
    }
    finalSnapshot = merged.snapshot;
    finalReport = merged.report;
  } else {
    console.log(`${C.dim}Scanning local AI usage logs (100% local, zero prompts read)...${C.reset}`);
    const scan = await scanLocalUsage({
      sources: args.sources,
      onProgress: (d) => {
        if (d.eventsFound > 0) {
          console.log(
            `  ${C.green}✓${C.reset} ${d.source.padEnd(13)} ${String(d.filesScanned).padStart(4)} file(s) · ${d.eventsFound.toLocaleString('en-US')} events ${C.dim}(${d.durationMs}ms)${C.reset}`,
          );
        } else if (d.error) {
          console.log(`  ${C.yellow}!${C.reset} ${d.source.padEnd(13)} ${C.dim}${d.error}${C.reset}`);
        }
      },
    });

    if (scan.removedDuplicates > 0) {
      console.log(
        `  ${C.dim}↳ Cross-source dedup removed ${scan.removedDuplicates.toLocaleString('en-US')} overlapping records.${C.reset}`,
      );
    }

    const deviceLabel = args.device?.trim() || os.hostname() || 'My Machine';
    const localSnap = eventsToSnapshot(scan.events, {
      year: args.year,
      deviceLabel,
      username: args.name,
    });

    if (args.mergePaths.length > 0) {
      const extras = args.mergePaths.map((f) => loadSnapshotFromFile(f, args.year));
      const merged = mergeSnapshots([localSnap, ...extras], { username: args.name });
      finalSnapshot = merged.snapshot;
      finalReport = merged.report;
    } else {
      finalSnapshot = localSnap;
      finalReport = snapshotToReport(localSnap);
    }
  }

  printSummary(finalReport);

  if (args.exportPath) {
    const outAbs = path.resolve(args.exportPath);
    fs.writeFileSync(outAbs, JSON.stringify(finalSnapshot, null, 2), 'utf8');
    console.log(`${C.green}✓ Exported privacy-safe snapshot to:${C.reset} ${outAbs}\n`);
    if (!args.serve) return;
  }

  if (finalReport.totals.requests === 0) {
    console.log(
      `${C.yellow}No AI usage records found for year=${finalReport.year}. Try --year all or drop files in the browser.${C.reset}`,
    );
  }

  await startLocalServer(finalSnapshot, args.port, !args.noOpen);
}

main().catch((err) => {
  console.error(`${C.red}Error:${C.reset}`, err instanceof Error ? err.message : err);
  process.exit(1);
});
