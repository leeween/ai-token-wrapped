import type { UsageEvent } from '../types.js';

/**
 * RFC-4180 compliant CSV row splitter (handles quoted commas & escaped quotes).
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function toNum(v: string | undefined): number {
  if (!v) return 0;
  const cleaned = v.replace(/[$,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parse Magpie-exported CSV, Cursor Dashboard exported CSV, or generic AI token CSV into UsageEvent[].
 * Pure JS — works identically in Browser and Node.
 */
export function parseMagpieCsv(csvText: string): { events: UsageEvent[]; skippedLines: number; isCursorCsv?: boolean } {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows = parseCsvRows(cleaned).filter((r) => r.some((c) => c.trim().length > 0));
  if (rows.length < 2) return { events: [], skippedLines: 0 };

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const isCursorCsv =
    header.some((h) => h.includes('w/ cache write') || h.includes('w/o cache write') || h === 'max mode') ||
    (header.includes('kind') && header.includes('total tokens') && header.includes('date'));

  const idx = (...candidates: string[]): number => {
    for (const c of candidates) {
      const i = header.findIndex((h) => h === c || h.includes(c));
      if (i !== -1) return i;
    }
    return -1;
  };

  const iTime = idx('time', 'timestamp', 't', '时间', 'date', 'created');
  const iModel = idx('model', 'served', '模型');
  const iAgent = idx('agent', 'client', '客户端');
  const iProvider = idx('provider', 'vendor', '供应商');
  const iIn = idx('input (w/o cache write)', 'input_tokens', 'in', 'input', '输入');
  const iInWithCache = idx('input (w/ cache write)');
  const iOut = idx('output tokens', 'output_tokens', 'out', 'output', '输出');
  const iCacheRead = idx('cache read', 'cache_read', 'cached', '缓存读', '缓存');
  const iCacheWrite = idx('cache_write', 'cache_creation', 'cache write', '缓存写');
  const iReasoning = idx('reasoning', 'thinking', 'thoughts', '思考');
  const iMs = idx('ms', 'latency', 'duration', '耗时');
  const iTtft = idx('ttft', '首字');
  const iStatus = idx('status', '状态');
  const iCost = idx('cost', 'cost_usd', '费用', 'usd');
  const iSession = idx('session', 'native_session', '会话');
  const iId = idx('response_id', 'id', 'route_id');

  const events: UsageEvent[] = [];
  let skippedLines = 0;

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r]!;
    const rawTime = iTime >= 0 ? cols[iTime]?.trim() : '';
    if (!rawTime || !Number.isFinite(Date.parse(rawTime))) {
      skippedLines++;
      continue;
    }

    const inputTokens = iIn >= 0 ? toNum(cols[iIn]) : 0;
    const outputTokens = iOut >= 0 ? toNum(cols[iOut]) : 0;
    const cacheReadTokens = iCacheRead >= 0 ? toNum(cols[iCacheRead]) : 0;
    let cacheWriteTokens = iCacheWrite >= 0 ? toNum(cols[iCacheWrite]) : 0;
    if (isCursorCsv && cacheWriteTokens === 0 && iInWithCache >= 0) {
      const withCw = toNum(cols[iInWithCache]);
      if (withCw > inputTokens) {
        cacheWriteTokens = withCw - inputTokens;
      }
    }
    const reasoningTokens = iReasoning >= 0 ? toNum(cols[iReasoning]) : 0;

    const rawCost = iCost >= 0 ? cols[iCost]?.trim() : '';
    const costUsd = rawCost && rawCost !== '-' && rawCost.toLowerCase() !== 'included' ? toNum(rawCost) : undefined;
    const statusVal = iStatus >= 0 && cols[iStatus]?.trim() ? toNum(cols[iStatus]) : 200;

    events.push({
      timestamp: new Date(Date.parse(rawTime)).toISOString(),
      source: isCursorCsv ? 'cursor-csv' : 'csv',
      agent: (iAgent >= 0 ? cols[iAgent]?.trim() : '') || (isCursorCsv ? 'Cursor' : 'magpie'),
      provider: iProvider >= 0 ? cols[iProvider]?.trim() : undefined,
      model: (iModel >= 0 ? cols[iModel]?.trim() : '') || 'unknown',
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      latencyMs: iMs >= 0 && cols[iMs]?.trim() ? toNum(cols[iMs]) : undefined,
      ttftMs: iTtft >= 0 && cols[iTtft]?.trim() ? toNum(cols[iTtft]) : undefined,
      status: statusVal,
      costUsd,
      sessionId: iSession >= 0 ? cols[iSession]?.trim() || undefined : undefined,
      messageId: iId >= 0 ? cols[iId]?.trim() || undefined : undefined,
    });
  }

  return { events, skippedLines, isCursorCsv };
}
