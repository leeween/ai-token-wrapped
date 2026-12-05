import { evaluateBadges } from './badges.js';
import {
  estimateEventCost,
  normalizeAgentName,
  normalizeModelName,
  normalizeProvider,
} from './pricing.js';
import type {
  AgenticStats,
  DailyBucket,
  FunAnalogy,
  HeatmapCell,
  HolidayCodingRecord,
  MarathonRecord,
  ModelBucket,
  MonthlyPoint,
  PersonaInfo,
  QuarterEra,
  RankedBucket,
  RankedModel,
  RarityTier,
  SessionStats,
  SnapshotRecords,
  SourceId,
  TokenMilestone,
  UsageEvent,
  WrappedReport,
  WrappedSnapshot,
} from './types.js';

const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LABELS_ZH = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

const MARATHON_GAP_MS = 25 * 60 * 1000; // <= 25 minutes between calls counts as one continuous flow session

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function toLocalParts(d: Date): {
  year: number;
  month: number;
  day: number;
  date: string;
  monthKey: string;
  hour: number;
  minute: number;
  minuteOfDay: number;
  weekday: number;
} {
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hour = d.getHours();
  const minute = d.getMinutes();
  return {
    year,
    month,
    day,
    date: `${year}-${pad2(month)}-${pad2(day)}`,
    monthKey: pad2(month),
    hour,
    minute,
    minuteOfDay: hour * 60 + minute,
    weekday: d.getDay(),
  };
}

/** Deterministic lightweight 64-bit-ish hex hash for snapshotId (zero Node crypto dependency). */
export function hashString(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0'));
}

export interface BuildSnapshotOptions {
  year: number | 'all';
  deviceLabel?: string;
  username?: string;
  exportedAt?: string;
}

export function eventsToSnapshot(events: UsageEvent[], opts: BuildSnapshotOptions): WrappedSnapshot {
  const deviceLabel = (opts.deviceLabel?.trim() || 'My Machine').slice(0, 48);
  const exportedAt = opts.exportedAt ?? new Date().toISOString();

  // Filter by year & valid timestamp, then sort chronologically
  const filtered: Array<{ ev: UsageEvent; ms: number; dateObj: Date }> = [];
  for (const ev of events) {
    const ms = Date.parse(ev.timestamp);
    if (!Number.isFinite(ms)) continue;
    const dateObj = new Date(ms);
    if (opts.year !== 'all' && dateObj.getFullYear() !== opts.year) continue;
    filtered.push({ ev, ms, dateObj });
  }
  filtered.sort((a, b) => a.ms - b.ms);

  const sources: Partial<Record<SourceId, number>> = {};
  const daily: Record<string, DailyBucket> = {};
  const dailyModelTokens: Record<string, Record<string, number>> = {};
  const hourly = new Array<number>(24).fill(0);
  const hourlyRequests = new Array<number>(24).fill(0);
  const weekday = new Array<number>(7).fill(0);
  const weekdayRequests = new Array<number>(7).fill(0);
  const monthlyModels: Record<string, Record<string, number>> = {};
  const models: Record<string, ModelBucket> = {};
  const agents: Record<string, { tokens: number; requests: number; costUsd: number }> = {};
  const providers: Record<string, { tokens: number; requests: number; costUsd: number }> = {};

  const lateNightDateSet = new Set<string>();
  const records: SnapshotRecords = {
    lateNightDates: [],
    totalWaitMs: 0,
    timedRequests: 0,
    failedRequests: 0,
    cancelledRequests: 0,
    rateLimited429: 0,
    retriedSuccess: 0,
  };

  // Session depth tracking (privacy-safe: sessionId is NEVER stored in snapshot)
  const sessionMap = new Map<
    string,
    { turns: number; tokens: number; date: string; model: string }
  >();
  const agentic: AgenticStats = {
    toolCalls: 0,
    endTurns: 0,
    maxTokenTruncations: 0,
    stopReasonRequests: 0,
    subagentRequests: 0,
    subagentTokens: 0,
    effortCounts: { low: 0, medium: 0, high: 0, xhigh: 0 },
    upBytes: 0,
    downBytes: 0,
  };

  // Continuous flow marathon tracking
  let curMarStartMs = 0;
  let curMarEndMs = 0;
  let curMarStartIso = '';
  let curMarEndIso = '';
  let curMarDate = '';
  let curMarReqs = 0;
  let curMarTokens = 0;
  let bestMarathon: MarathonRecord | undefined;

  const commitMarathon = () => {
    if (curMarReqs < 2) return;
    const durationMinutes = Math.max(1, Math.round((curMarEndMs - curMarStartMs) / 60000));
    if (!bestMarathon || durationMinutes > bestMarathon.durationMinutes) {
      bestMarathon = {
        durationMinutes,
        startIso: curMarStartIso,
        endIso: curMarEndIso,
        date: curMarDate,
        requests: curMarReqs,
        tokens: curMarTokens,
      };
    }
  };

  let totalTokensSum = 0;
  let totalCostSum = 0;

  for (const item of filtered) {
    const { ev, ms, dateObj } = item;
    const p = toLocalParts(dateObj);

    const input = Math.max(0, Math.round(ev.inputTokens || 0));
    const output = Math.max(0, Math.round(ev.outputTokens || 0));
    const cacheRead = Math.max(0, Math.round(ev.cacheReadTokens || 0));
    const cacheWrite = Math.max(0, Math.round(ev.cacheWriteTokens || 0));
    const reasoning = Math.max(0, Math.round(ev.reasoningTokens || 0));
    const total = input + output + cacheRead + cacheWrite;

    const model = normalizeModelName(ev.model);
    const agent = normalizeAgentName(ev.agent, ev.source);
    const provider = normalizeProvider(ev.provider, model);

    const isCancelled = ev.status === 499;
    const isFailed = !isCancelled && typeof ev.status === 'number' && ev.status !== 0 && ev.status >= 400;
    const isZeroFailed = ev.status === 0 && total === 0;
    const failed = isFailed || isZeroFailed;

    sources[ev.source] = (sources[ev.source] ?? 0) + 1;

    if (isCancelled) {
      records.cancelledRequests = (records.cancelledRequests ?? 0) + 1;
    } else if (failed) {
      records.failedRequests++;
      if (ev.status === 429) records.rateLimited429++;
    }
    if (ev.retriedSuccess) {
      records.retriedSuccess++;
    }

    const { costUsd, cacheSavingsUsd, priced } = estimateEventCost({
      model,
      inputTokens: input,
      outputTokens: output,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      explicitCostUsd: ev.costUsd,
    });

    totalTokensSum += total;
    totalCostSum += costUsd;

    // Daily bucket
    let db = daily[p.date];
    if (!db) {
      db = {
        tokens: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        reasoning: 0,
        requests: 0,
        costUsd: 0,
        cacheSavingsUsd: 0,
      };
      daily[p.date] = db;
    }
    db.tokens += total;
    db.input += input;
    db.output += output;
    db.cacheRead += cacheRead;
    db.cacheWrite += cacheWrite;
    db.reasoning += reasoning;
    db.requests += 1;
    db.costUsd += costUsd;
    db.cacheSavingsUsd += cacheSavingsUsd;

    if (total > 0 && model !== 'unknown') {
      let dm = dailyModelTokens[p.date];
      if (!dm) {
        dm = {};
        dailyModelTokens[p.date] = dm;
      }
      dm[model] = (dm[model] ?? 0) + total;
    }

    // Hourly & weekday buckets
    hourly[p.hour] = (hourly[p.hour] ?? 0) + total;
    hourlyRequests[p.hour] = (hourlyRequests[p.hour] ?? 0) + 1;
    weekday[p.weekday] = (weekday[p.weekday] ?? 0) + total;
    weekdayRequests[p.weekday] = (weekdayRequests[p.weekday] ?? 0) + 1;

    // Monthly models
    if (total > 0 && model !== 'unknown') {
      let mm = monthlyModels[p.monthKey];
      if (!mm) {
        mm = {};
        monthlyModels[p.monthKey] = mm;
      }
      mm[model] = (mm[model] ?? 0) + total;
    }

    // Model bucket
    let mb = models[model];
    if (!mb) {
      mb = {
        tokens: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        reasoning: 0,
        requests: 0,
        failedRequests: 0,
        costUsd: 0,
        cacheSavingsUsd: 0,
        pricedRequests: 0,
        speedTokenSum: 0,
        speedMsSum: 0,
        ttftSumMs: 0,
        ttftCount: 0,
      };
      models[model] = mb;
    }
    mb.tokens += total;
    mb.input += input;
    mb.output += output;
    mb.cacheRead += cacheRead;
    mb.cacheWrite += cacheWrite;
    mb.reasoning += reasoning;
    mb.requests += 1;
    if (failed) mb.failedRequests += 1;
    mb.costUsd += costUsd;
    mb.cacheSavingsUsd += cacheSavingsUsd;
    if (priced) mb.pricedRequests += 1;

    // Speed & latency tracking (guard against extreme outliers)
    if (typeof ev.latencyMs === 'number' && ev.latencyMs > 0 && ev.latencyMs < 3_600_000) {
      records.totalWaitMs += ev.latencyMs;
      records.timedRequests += 1;
      const genMs =
        typeof ev.ttftMs === 'number' && ev.ttftMs > 0 && ev.ttftMs < ev.latencyMs
          ? ev.latencyMs - ev.ttftMs
          : ev.latencyMs;
      if (!failed && output >= 16 && genMs >= 50) {
        const instantTps = (output / genMs) * 1000;
        if (instantTps > 0.5 && instantTps < 2000) {
          mb.speedTokenSum += output;
          mb.speedMsSum += genMs;
        }
      }
    }
    if (!failed && typeof ev.ttftMs === 'number' && ev.ttftMs > 0 && ev.ttftMs < 300_000) {
      mb.ttftSumMs += ev.ttftMs;
      mb.ttftCount += 1;
    }

    // Agent bucket
    let ab = agents[agent];
    if (!ab) {
      ab = { tokens: 0, requests: 0, costUsd: 0 };
      agents[agent] = ab;
    }
    ab.tokens += total;
    ab.requests += 1;
    ab.costUsd += costUsd;

    // Provider bucket
    let pb = providers[provider];
    if (!pb) {
      pb = { tokens: 0, requests: 0, costUsd: 0 };
      providers[provider] = pb;
    }
    pb.tokens += total;
    pb.requests += 1;
    pb.costUsd += costUsd;

    // Session depth accumulation
    if (ev.sessionId) {
      const sKey = `${ev.source}:${ev.sessionId}`;
      const curS = sessionMap.get(sKey);
      if (!curS) {
        sessionMap.set(sKey, { turns: 1, tokens: total, date: p.date, model });
      } else {
        curS.turns += 1;
        curS.tokens += total;
        if (model !== 'unknown') curS.model = model;
      }
    }

    // Agentic telemetry accumulation
    if (ev.stopReason) {
      agentic.stopReasonRequests += 1;
      if (ev.stopReason === 'tool_use') agentic.toolCalls += 1;
      else if (ev.stopReason === 'end_turn') agentic.endTurns += 1;
      else if (ev.stopReason === 'max_tokens') agentic.maxTokenTruncations += 1;
    }
    if (ev.isSubagent) {
      agentic.subagentRequests += 1;
      agentic.subagentTokens += total;
    }
    if (ev.effort) {
      agentic.effortCounts[ev.effort] += 1;
    }
    if (typeof ev.upBytes === 'number' && ev.upBytes > 0) {
      agentic.upBytes += Math.round(ev.upBytes);
    }
    if (typeof ev.downBytes === 'number' && ev.downBytes > 0) {
      agentic.downBytes += Math.round(ev.downBytes);
    }

    // Personal records (only consider non-failed or token-bearing events for time/activity milestones)
    if (!failed || total > 0) {
      if (!records.firstCall) {
        records.firstCall = { timestamp: ev.timestamp, date: p.date, model, agent };
      }
      records.lastCall = { timestamp: ev.timestamp, date: p.date, model, agent };

      // Latest night: 00:00 - 04:59 (pick maximum minuteOfDay)
      if (p.hour >= 0 && p.hour < 5) {
        lateNightDateSet.add(p.date);
        if (!records.latestNight || p.minuteOfDay > records.latestNight.minuteOfDay) {
          records.latestNight = {
            timestamp: ev.timestamp,
            date: p.date,
            hour: p.hour,
            minute: p.minute,
            minuteOfDay: p.minuteOfDay,
            model,
            tokens: total,
          };
        }
      }

      // Earliest morning: 05:00 - 09:59 (pick minimum minuteOfDay)
      if (p.hour >= 5 && p.hour < 10) {
        if (!records.earliestMorning || p.minuteOfDay < records.earliestMorning.minuteOfDay) {
          records.earliestMorning = {
            timestamp: ev.timestamp,
            date: p.date,
            hour: p.hour,
            minute: p.minute,
            minuteOfDay: p.minuteOfDay,
            model,
            tokens: total,
          };
        }
      }

      // Heaviest single request
      if (total > 0 && (!records.heaviestRequest || total > records.heaviestRequest.tokens)) {
        records.heaviestRequest = {
          timestamp: ev.timestamp,
          date: p.date,
          model,
          tokens: total,
          inputTokens: input,
          outputTokens: output,
          reasoningTokens: reasoning,
        };
      }

      // Continuous flow marathon
      if (curMarReqs === 0) {
        curMarStartMs = ms;
        curMarEndMs = ms;
        curMarStartIso = ev.timestamp;
        curMarEndIso = ev.timestamp;
        curMarDate = p.date;
        curMarReqs = 1;
        curMarTokens = total;
      } else if (ms - curMarEndMs <= MARATHON_GAP_MS) {
        curMarEndMs = ms;
        curMarEndIso = ev.timestamp;
        curMarReqs += 1;
        curMarTokens += total;
      } else {
        commitMarathon();
        curMarStartMs = ms;
        curMarEndMs = ms;
        curMarStartIso = ev.timestamp;
        curMarEndIso = ev.timestamp;
        curMarDate = p.date;
        curMarReqs = 1;
        curMarTokens = total;
      }
    }
  }

  commitMarathon();
  records.longestMarathon = bestMarathon;
  records.lateNightDates = [...lateNightDateSet].sort();

  // Fill daily topModel
  for (const [date, mMap] of Object.entries(dailyModelTokens)) {
    let topM = '';
    let topT = -1;
    for (const [m, t] of Object.entries(mMap)) {
      if (t > topT) {
        topT = t;
        topM = m;
      }
    }
    const db = daily[date];
    if (db && topM) {
      db.topModel = topM;
      db.topModelTokens = topT;
    }
  }

  // Deterministic snapshotId based on device + year + stats fingerprint
  const fingerprint = JSON.stringify({
    deviceLabel,
    year: opts.year,
    totalTokensSum,
    reqCount: filtered.length,
    first: records.firstCall?.timestamp ?? '',
    last: records.lastCall?.timestamp ?? '',
    days: Object.keys(daily).length,
  });
  const snapshotId = hashString(fingerprint);

  const sourceList = Object.keys(sources) as SourceId[];

  // Finalize privacy-safe SessionStats
  let sessionedRequests = 0;
  let maxSessionTurns = 0;
  let maxSessionTokens = 0;
  let maxSessionDate: string | undefined;
  let maxSessionModel: string | undefined;
  for (const s of sessionMap.values()) {
    sessionedRequests += s.turns;
    if (s.turns > maxSessionTurns) maxSessionTurns = s.turns;
    if (s.tokens > maxSessionTokens) {
      maxSessionTokens = s.tokens;
      maxSessionDate = s.date;
      maxSessionModel = s.model;
    }
  }
  const sessions: SessionStats = {
    totalSessions: sessionMap.size,
    sessionedRequests,
    maxSessionTurns,
    maxSessionTokens,
    ...(maxSessionDate ? { maxSessionDate } : {}),
    ...(maxSessionModel ? { maxSessionModel } : {}),
  };

  return {
    schemaVersion: 1,
    snapshotId,
    year: opts.year,
    deviceLabel,
    username: opts.username,
    exportedAt,
    sources,
    devices: [
      {
        snapshotId,
        deviceLabel,
        exportedAt,
        tokens: totalTokensSum,
        requests: filtered.length,
        costUsd: totalCostSum,
        sources: sourceList,
      },
    ],
    daily,
    hourly,
    hourlyRequests,
    weekday,
    weekdayRequests,
    monthlyModels,
    models,
    agents,
    providers,
    records,
    sessions,
    agentic,
  };
}

function addDaysIso(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + delta));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function diffDaysIso(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const da = Date.UTC(ay ?? 2026, (am ?? 1) - 1, ad ?? 1);
  const db = Date.UTC(by ?? 2026, (bm ?? 1) - 1, bd ?? 1);
  return Math.round((db - da) / 86_400_000);
}

const FIXED_HOLIDAYS: Record<string, { en: string; zh: string }> = {
  '01-01': { en: "New Year's Day", zh: '元旦' },
  '05-01': { en: 'Labor Day', zh: '劳动节' },
  '10-01': { en: 'National Day', zh: '国庆节' },
  '12-25': { en: 'Christmas Day', zh: '圣诞节' },
  '12-31': { en: "New Year's Eve", zh: '跨年夜' },
};

const LUNAR_HOLIDAYS: Record<string, { en: string; zh: string }> = {
  '2024-02-09': { en: 'Lunar New Year Eve', zh: '除夕' },
  '2024-02-10': { en: 'Spring Festival', zh: '春节' },
  '2025-01-28': { en: 'Lunar New Year Eve', zh: '除夕' },
  '2025-01-29': { en: 'Spring Festival', zh: '春节' },
  '2026-02-16': { en: 'Lunar New Year Eve', zh: '除夕' },
  '2026-02-17': { en: 'Spring Festival', zh: '春节' },
  '2027-02-05': { en: 'Lunar New Year Eve', zh: '除夕' },
  '2027-02-06': { en: 'Spring Festival', zh: '春节' },
};

const MILESTONE_THRESHOLDS: Array<{ id: string; threshold: number; en: string; zh: string }> = [
  { id: '10m', threshold: 10_000_000, en: '10M Tokens', zh: '突破 10M' },
  { id: '100m', threshold: 100_000_000, en: '100M Tokens', zh: '突破 1 亿' },
  { id: '500m', threshold: 500_000_000, en: '500M Tokens', zh: '突破 5 亿' },
  { id: '1b', threshold: 1_000_000_000, en: '1B Tokens', zh: '突破 10 亿 (1B)' },
  { id: '5b', threshold: 5_000_000_000, en: '5B Tokens', zh: '突破 50 亿 (5B)' },
  { id: '10b', threshold: 10_000_000_000, en: '10B Tokens', zh: '突破百亿 (10B)' },
];

function computeTier(totalTokens: number): RarityTier {
  if (totalTokens >= 10_000_000_000) {
    return { id: 'singularity', code: 'OMEGA · 10B+', labelEn: 'SINGULARITY LORD', labelZh: '百亿奇点主宰', accent: '#f59e0b' };
  }
  if (totalTokens >= 5_000_000_000) {
    return { id: 'celestial', code: 'EX · 5B+', labelEn: 'COMPUTE SOVEREIGN', labelZh: '五十亿算力领主', accent: '#f472b6' };
  }
  if (totalTokens >= 1_000_000_000) {
    return { id: 'mythic', code: 'MYTHIC · 1B+', labelEn: 'BILLION CLUB', labelZh: '十亿级俱乐部', accent: '#c084fc' };
  }
  if (totalTokens >= 300_000_000) {
    return { id: 's_plus', code: 'TIER S+ · 300M+', labelEn: 'APEX ARCHITECT', labelZh: '殿堂级算力官', accent: '#38bdf8' };
  }
  if (totalTokens >= 100_000_000) {
    return { id: 's', code: 'TIER S · 100M+', labelEn: 'CENTURION', labelZh: '亿级先驱', accent: '#34d399' };
  }
  if (totalTokens >= 20_000_000) {
    return { id: 'a', code: 'TIER A · 20M+', labelEn: 'VIBE MASTER', labelZh: '高能创作者', accent: '#fbbf24' };
  }
  if (totalTokens >= 2_000_000) {
    return { id: 'b', code: 'TIER B · 2M+', labelEn: 'RISING BUILDER', labelZh: '进阶构建者', accent: '#fb7185' };
  }
  return { id: 'spark', code: 'SPARK', labelEn: 'FIRST IGNITION', labelZh: '算力初燃', accent: '#a78bfa' };
}

function computePersona(params: {
  totalTokens: number;
  cacheHitRate: number;
  lateNightShare: number;
  lateNightDays: number;
  distinctModels: number;
  longestMarathonMin: number;
  reasoningTokens: number;
  outputTokens: number;
  weekendShare: number;
}): PersonaInfo {
  if (params.totalTokens >= 10_000_000_000) {
    return {
      id: 'ten_billion_singularity',
      titleEn: '10B Singularity Lord',
      titleZh: '百亿奇点主宰',
      subtitleEn: 'Ten billion tokens in a single orbit — you operate at sovereign cloud scale.',
      subtitleZh: '百亿级 Token 吞吐，你不是在使用大模型，你本身就是算力奇点。',
      roastEn: 'NVIDIA should send you a holiday gift basket personally.',
      roastZh: '英伟达年底发财报前都得先给你寄份感谢信。',
      badgeCode: 'OMEGA // 10B',
    };
  }
  if (params.totalTokens >= 5_000_000_000) {
    return {
      id: 'five_billion_sovereign',
      titleEn: '5B Compute Sovereign',
      titleZh: '五十亿算力领主',
      subtitleEn: 'Five billion tokens burned — entire inference clusters bend to your command.',
      subtitleZh: '五十亿级算力消耗，机房散热风扇全年都在为你全速咆哮。',
      roastEn: 'Cloud providers check your sleep schedule before doing maintenance.',
      roastZh: '云厂商做机房维护前都要先打听你今天睡没睡。',
      badgeCode: 'SOVEREIGN // 5B',
    };
  }
  if (params.totalTokens >= 1_000_000_000) {
    return {
      id: 'billion_titan',
      titleEn: 'Billion-Token Titan',
      titleZh: '十亿级算力巨擘',
      subtitleEn: 'You didn’t just use AI — you kept an entire GPU cluster warm all year.',
      subtitleZh: '你不是在使用 AI，你凭一己之力养活了一整排 GPU 机柜。',
      roastEn: 'Your prompt history weighs more than the Linux kernel.',
      roastZh: '你的上下文吞吐量，已经足够重写十遍《三体》全集。',
      badgeCode: 'TITAN // 01',
    };
  }
  if (params.cacheHitRate >= 0.82 && params.totalTokens >= 50_000_000) {
    return {
      id: 'cache_alchemist',
      titleEn: 'Cache Alchemist',
      titleZh: '缓存炼金术师',
      subtitleEn: 'Turning repeated context into pure gold at absurd cache hit rates.',
      subtitleZh: '把 Prompt Cache 玩到极致，每一轮上下文都在替你疯狂省钱。',
      roastEn: 'API providers hate this one weird trick you perfected.',
      roastZh: '模型厂商看了你的缓存命中率都要连夜开会改定价。',
      badgeCode: 'ALCHEMIST // 02',
    };
  }
  if (params.lateNightShare >= 0.14 || params.lateNightDays >= 20) {
    return {
      id: 'midnight_architect',
      titleEn: 'Midnight Architect',
      titleZh: '午夜代码架构师',
      subtitleEn: 'When the city sleeps, your agents wake up and ship features.',
      subtitleZh: '城市沉睡之后，你的终端和 AI 才真正进入巅峰状态。',
      roastEn: 'Your circadian rhythm is synced to GPU off-peak hours.',
      roastZh: '你的生物钟精准对齐了大模型的低峰期算力窗口。',
      badgeCode: 'NOCTURNE // 03',
    };
  }
  if (params.longestMarathonMin >= 240) {
    return {
      id: 'marathon_forger',
      titleEn: 'Hyperflow Forger',
      titleZh: '超长心流锻造者',
      subtitleEn: 'Once you enter the zone with AI, hours vanish into shipped code.',
      subtitleZh: '一旦和 AI 进入心流状态，几小时高强度输出根本停不下来。',
      roastEn: 'Remember to drink water between tool calls.',
      roastZh: '提醒一下：在两次 Tool Call 间隙记得喝口水。',
      badgeCode: 'MARATHON // 04',
    };
  }
  if (params.distinctModels >= 12) {
    return {
      id: 'model_polyglot',
      titleEn: 'Model Polyglot',
      titleZh: '多模型神农指挥官',
      subtitleEn: 'Every frontier release hits your terminal on Day 1.',
      subtitleZh: '只要有新模型发布，第一批实测榜单里一定有你的终端。',
      roastEn: 'Loyal to none, fluent in every API.',
      roastZh: '铁打的开发者，流水的 SOTA 模型。',
      badgeCode: 'POLYGLOT // 05',
    };
  }
  if (params.reasoningTokens > params.outputTokens * 0.4 && params.reasoningTokens > 500_000) {
    return {
      id: 'deep_thinker',
      titleEn: 'Deep-Thought Strategist',
      titleZh: '深度推理战略家',
      subtitleEn: 'You let models think long and hard before writing a single line.',
      subtitleZh: '谋定而后动，把最硬核的难题都交给深度思考链去拆解。',
      roastEn: 'More thinking tokens than actual output — pure architectural zen.',
      roastZh: '思考 Token 比最终输出还多，主打一个三思而后行。',
      badgeCode: 'ORACLE // 06',
    };
  }
  if (params.weekendShare >= 0.32) {
    return {
      id: 'weekend_builder',
      titleEn: 'Weekend Vibe Builder',
      titleZh: '周末创造狂人',
      subtitleEn: 'Saturdays and Sundays are your favorite days to build side quests.',
      subtitleZh: '别人的周末在休息，你的周末在和 AI 一起疯狂造轮子。',
      roastEn: 'Side projects fear your Sunday afternoon energy.',
      roastZh: 'GitHub 的周末绿格，全是你和 AI 的联名作品。',
      badgeCode: 'WEEKENDER // 07',
    };
  }
  return {
    id: 'precision_craftsman',
    titleEn: 'Precision AI Craftsman',
    titleZh: '精准 AI 工艺师',
    subtitleEn: 'Clean prompts, sharp iterations, zero wasted cycles.',
    subtitleZh: '克制高效、直击要害，把每一分 Token 都用在刀刃上。',
    roastEn: 'Surgical token efficiency with craftsman taste.',
    roastZh: '外科手术级的 Prompt 效率，极客审美的代表。',
    badgeCode: 'CRAFTSMAN // 08',
  };
}

function formatAnalogyNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  if (n >= 10) return Math.round(n).toLocaleString('en-US');
  if (n >= 1) return n.toFixed(1);
  return n.toFixed(2);
}

function buildAnalogies(totalTokens: number, outputTokens: number, cacheSavingsUsd: number): FunAnalogy[] {
  // Three-Body Problem trilogy ≈ 900,000 Chinese chars ≈ ~600,000 tokens
  const threeBodySets = totalTokens / 600_000;
  // Average novel ≈ 100,000 tokens of output
  const booksWritten = Math.max(0.1, outputTokens / 100_000);
  // Specialty coffee ≈ $5
  const coffeesSaved = cacheSavingsUsd / 5;

  return [
    {
      id: 'three-body',
      value: `${formatAnalogyNumber(threeBodySets)}×`,
      labelEn: 'The Three-Body Problem Trilogy',
      labelZh: '套《三体》全集吞吐量',
    },
    {
      id: 'books',
      value: `${formatAnalogyNumber(booksWritten)}`,
      labelEn: 'Full Novels Generated by AI',
      labelZh: '部长篇小说的 AI 输出字数',
    },
    {
      id: 'coffee',
      value: `${formatAnalogyNumber(Math.max(1, coffeesSaved))}`,
      labelEn: 'Artisan Coffees Saved by Cache',
      labelZh: '杯精品咖啡（缓存替你省下）',
    },
  ];
}

export function snapshotToReport(snapshot: WrappedSnapshot): WrappedReport {
  let totalTokens = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let reasoningTokens = 0;
  let requests = 0;
  let estimatedCostUsd = 0;
  let cacheSavingsUsd = 0;

  const dailyEntries = Object.entries(snapshot.daily).sort(([a], [b]) => a.localeCompare(b));
  const activeDates: string[] = [];
  let peakDay: WrappedReport['streaks']['peakDay'] = null;

  // Monthly accumulators
  const monthlyAcc = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    labelEn: MONTH_LABELS_EN[i]!,
    labelZh: MONTH_LABELS_ZH[i]!,
    tokens: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    requests: 0,
    costUsd: 0,
  }));

  const milestones: TokenMilestone[] = [];
  const holidayDates: HolidayCodingRecord[] = [];
  let nextMilestoneIdx = 0;

  for (const [date, b] of dailyEntries) {
    totalTokens += b.tokens;
    inputTokens += b.input;
    outputTokens += b.output;
    cacheReadTokens += b.cacheRead;
    cacheWriteTokens += b.cacheWrite;
    reasoningTokens += b.reasoning;
    requests += b.requests;
    estimatedCostUsd += b.costUsd;
    cacheSavingsUsd += b.cacheSavingsUsd;

    while (
      nextMilestoneIdx < MILESTONE_THRESHOLDS.length &&
      totalTokens >= MILESTONE_THRESHOLDS[nextMilestoneIdx]!.threshold
    ) {
      const ms = MILESTONE_THRESHOLDS[nextMilestoneIdx]!;
      milestones.push({
        id: ms.id,
        threshold: ms.threshold,
        labelEn: ms.en,
        labelZh: ms.zh,
        date,
      });
      nextMilestoneIdx++;
    }

    if (b.requests > 0) {
      activeDates.push(date);
      const holiday = LUNAR_HOLIDAYS[date] ?? FIXED_HOLIDAYS[date.slice(5)];
      if (holiday) {
        holidayDates.push({
          date,
          labelEn: holiday.en,
          labelZh: holiday.zh,
          tokens: b.tokens,
        });
      }
    }

    if (!peakDay || b.tokens > peakDay.tokens) {
      peakDay = {
        date,
        tokens: b.tokens,
        requests: b.requests,
        topModel: b.topModel,
      };
    }

    const monthIdx = Number(date.slice(5, 7)) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      const m = monthlyAcc[monthIdx]!;
      m.tokens += b.tokens;
      m.input += b.input;
      m.output += b.output;
      m.cacheRead += b.cacheRead;
      m.requests += b.requests;
      m.costUsd += b.costUsd;
    }
  }

  // Monthly top models
  const monthly: MonthlyPoint[] = monthlyAcc.map((m) => {
    const key = pad2(m.month);
    const mMap = snapshot.monthlyModels[key] ?? {};
    let topModel: string | undefined;
    let maxT = 0;
    for (const [name, t] of Object.entries(mMap)) {
      if (t > maxT) {
        maxT = t;
        topModel = name;
      }
    }
    return { ...m, topModel };
  });

  // Quarterly model evolution
  const quarters: Array<{ q: 'Q1' | 'Q2' | 'Q3' | 'Q4'; months: string[] }> = [
    { q: 'Q1', months: ['01', '02', '03'] },
    { q: 'Q2', months: ['04', '05', '06'] },
    { q: 'Q3', months: ['07', '08', '09'] },
    { q: 'Q4', months: ['10', '11', '12'] },
  ];
  const modelEvolution: QuarterEra[] = [];
  for (const { q, months } of quarters) {
    const qMap: Record<string, number> = {};
    let qTotal = 0;
    for (const mk of months) {
      const mMap = snapshot.monthlyModels[mk];
      if (!mMap) continue;
      for (const [model, t] of Object.entries(mMap)) {
        qMap[model] = (qMap[model] ?? 0) + t;
        qTotal += t;
      }
    }
    if (qTotal > 0) {
      let topM = '';
      let topT = 0;
      for (const [model, t] of Object.entries(qMap)) {
        if (t > topT) {
          topT = t;
          topM = model;
        }
      }
      if (topM) {
        modelEvolution.push({
          quarter: q,
          topModel: topM,
          tokens: topT,
          share: topT / qTotal,
        });
      }
    }
  }

  // Streaks & longest gap
  let longestDays = 0;
  let longestStart: string | undefined;
  let longestEnd: string | undefined;
  let longestGapDays = 0;
  let longestGapStart: string | undefined;
  let longestGapEnd: string | undefined;
  let curLen = 0;
  let curStart: string | undefined;
  let prevDate: string | undefined;

  for (const date of activeDates) {
    if (prevDate && addDaysIso(prevDate, 1) === date) {
      curLen++;
    } else {
      if (prevDate) {
        const gap = diffDaysIso(prevDate, date) - 1;
        if (gap > longestGapDays) {
          longestGapDays = gap;
          longestGapStart = prevDate;
          longestGapEnd = date;
        }
      }
      curLen = 1;
      curStart = date;
    }
    if (curLen > longestDays) {
      longestDays = curLen;
      longestStart = curStart;
      longestEnd = date;
    }
    prevDate = date;
  }

  // Current streak (ending on latest active date)
  let currentDays = 0;
  if (activeDates.length > 0) {
    currentDays = 1;
    for (let i = activeDates.length - 1; i > 0; i--) {
      if (addDaysIso(activeDates[i - 1]!, 1) === activeDates[i]) {
        currentDays++;
      } else {
        break;
      }
    }
  }

  // Heatmap for target year (full 365/366 days)
  const targetYear =
    typeof snapshot.year === 'number'
      ? snapshot.year
      : activeDates.length > 0
        ? Number(activeDates[activeDates.length - 1]!.slice(0, 4))
        : new Date().getFullYear();

  const nonZeroDaily = dailyEntries.map(([, b]) => b.tokens).filter((t) => t > 0).sort((a, b) => a - b);
  const q1 = nonZeroDaily[Math.floor(nonZeroDaily.length * 0.25)] ?? 1;
  const q2 = nonZeroDaily[Math.floor(nonZeroDaily.length * 0.5)] ?? 2;
  const q3 = nonZeroDaily[Math.floor(nonZeroDaily.length * 0.8)] ?? 3;

  const heatmap: HeatmapCell[] = [];
  const startDt = new Date(Date.UTC(targetYear, 0, 1));
  const endDt = new Date(Date.UTC(targetYear, 11, 31));
  for (let d = new Date(startDt); d <= endDt; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    const b = snapshot.daily[iso];
    const t = b?.tokens ?? 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (t > 0) {
      if (t >= q3) level = 4;
      else if (t >= q2) level = 3;
      else if (t >= q1) level = 2;
      else level = 1;
    }
    heatmap.push({ date: iso, tokens: t, requests: b?.requests ?? 0, level });
  }

  // Models ranking + speed metrics
  let pricedRequestsTotal = 0;
  let globalSpeedTokens = 0;
  let globalSpeedMs = 0;
  let globalTtftSum = 0;
  let globalTtftCount = 0;

  const topModels: RankedModel[] = Object.entries(snapshot.models)
    .filter(([name, b]) => name !== 'unknown' && (b.tokens > 0 || b.requests > 0))
    .map(([name, b]) => {
      pricedRequestsTotal += b.pricedRequests;
      globalSpeedTokens += b.speedTokenSum;
      globalSpeedMs += b.speedMsSum;
      globalTtftSum += b.ttftSumMs;
      globalTtftCount += b.ttftCount;

      const avgTps = b.speedMsSum > 0 ? (b.speedTokenSum / b.speedMsSum) * 1000 : null;
      const avgTtftMs = b.ttftCount > 0 ? b.ttftSumMs / b.ttftCount : null;

      const denom = b.input + b.cacheRead + b.cacheWrite;
      const cacheHitRate = denom > 0 ? b.cacheRead / denom : 0;

      return {
        name,
        tokens: b.tokens,
        share: totalTokens > 0 ? b.tokens / totalTokens : 0,
        input: b.input,
        output: b.output,
        cacheRead: b.cacheRead,
        cacheWrite: b.cacheWrite,
        reasoning: b.reasoning,
        requests: b.requests,
        costUsd: b.costUsd,
        avgTps,
        avgTtftMs,
        cacheHitRate,
      };
    })
    .sort((a, b) => b.tokens - a.tokens);

  let peakSpeedModel: { name: string; tps: number } | null = null;
  for (const m of topModels) {
    if (m.avgTps !== null && m.requests >= 5 && (!peakSpeedModel || m.avgTps > peakSpeedModel.tps)) {
      peakSpeedModel = { name: m.name, tps: m.avgTps };
    }
  }

  const topAgents: RankedBucket[] = Object.entries(snapshot.agents)
    .filter(([, b]) => b.tokens > 0 || b.requests > 0)
    .map(([name, b]) => ({
      name,
      tokens: b.tokens,
      share: totalTokens > 0 ? b.tokens / totalTokens : 0,
      requests: b.requests,
      costUsd: b.costUsd,
    }))
    .sort((a, b) => b.tokens - a.tokens);

  const topProviders: RankedBucket[] = Object.entries(snapshot.providers)
    .filter(([, b]) => b.tokens > 0 || b.requests > 0)
    .map(([name, b]) => ({
      name,
      tokens: b.tokens,
      share: totalTokens > 0 ? b.tokens / totalTokens : 0,
      requests: b.requests,
      costUsd: b.costUsd,
    }))
    .sort((a, b) => b.tokens - a.tokens);

  // Rhythm metrics
  let peakHour = 0;
  let maxHourVal = -1;
  for (let h = 0; h < 24; h++) {
    const val = snapshot.hourly[h] ?? 0;
    if (val > maxHourVal) {
      maxHourVal = val;
      peakHour = h;
    }
  }
  let peakWeekday = 0;
  let maxWdVal = -1;
  for (let w = 0; w < 7; w++) {
    const val = snapshot.weekday[w] ?? 0;
    if (val > maxWdVal) {
      maxWdVal = val;
      peakWeekday = w;
    }
  }

  const weekendTokens = (snapshot.weekday[0] ?? 0) + (snapshot.weekday[6] ?? 0);
  const weekendShare = totalTokens > 0 ? weekendTokens / totalTokens : 0;

  let lateNightTokens = 0;
  for (let h = 0; h < 5; h++) lateNightTokens += snapshot.hourly[h] ?? 0;
  const lateNightShare = totalTokens > 0 ? lateNightTokens / totalTokens : 0;

  const cacheDenom = inputTokens + cacheReadTokens + cacheWriteTokens;
  const cacheHitRate = cacheDenom > 0 ? cacheReadTokens / cacheDenom : 0;

  const failedRequests = snapshot.records.failedRequests;
  const cancelledRequests = snapshot.records.cancelledRequests ?? 0;
  const completedRequests = Math.max(0, requests - cancelledRequests);
  const successfulRequests = Math.max(0, completedRequests - failedRequests);
  const successRate = completedRequests > 0 ? successfulRequests / completedRequests : 1;

  const avgOutputTps = globalSpeedMs > 0 ? (globalSpeedTokens / globalSpeedMs) * 1000 : null;
  const avgTtftMs = globalTtftCount > 0 ? globalTtftSum / globalTtftCount : null;
  const totalWaitHours = snapshot.records.totalWaitMs / 3_600_000;

  const distinctModels = topModels.length;
  const distinctClients = topAgents.length;
  const topModelLoyalty = topModels[0]?.share ?? 0;

  const avgDailyTokens = activeDates.length > 0 ? totalTokens / activeDates.length : 0;
  const avgContextTokens = requests > 0 ? (inputTokens + cacheReadTokens + cacheWriteTokens) / requests : 0;
  const ioRatio = outputTokens > 0 ? (inputTokens + cacheReadTokens + cacheWriteTokens) / outputTokens : null;

  // Sessions summary (graceful fallback for legacy v1 snapshots)
  const rawSessions = snapshot.sessions ?? {
    totalSessions: 0,
    sessionedRequests: 0,
    maxSessionTurns: 0,
    maxSessionTokens: 0,
  };
  const sessions = {
    ...rawSessions,
    avgTurnsPerSession:
      rawSessions.totalSessions > 0 ? rawSessions.sessionedRequests / rawSessions.totalSessions : 0,
    hasSessionMetrics: rawSessions.totalSessions > 0,
  };

  // Agentic summary (graceful fallback for legacy v1 snapshots)
  const rawAgentic = snapshot.agentic ?? {
    toolCalls: 0,
    endTurns: 0,
    maxTokenTruncations: 0,
    stopReasonRequests: 0,
    subagentRequests: 0,
    subagentTokens: 0,
    effortCounts: { low: 0, medium: 0, high: 0, xhigh: 0 },
    upBytes: 0,
    downBytes: 0,
  };
  const effortTotal =
    rawAgentic.effortCounts.low +
    rawAgentic.effortCounts.medium +
    rawAgentic.effortCounts.high +
    rawAgentic.effortCounts.xhigh;
  const agentic = {
    ...rawAgentic,
    hasToolMetrics: rawAgentic.stopReasonRequests > 0,
    toolCallRate:
      rawAgentic.stopReasonRequests > 0 ? rawAgentic.toolCalls / rawAgentic.stopReasonRequests : 0,
    hasSubagentMetrics: rawAgentic.subagentRequests > 0,
    subagentShare: requests > 0 ? rawAgentic.subagentRequests / requests : 0,
    hasEffortMetrics: effortTotal > 0,
    highEffortShare:
      effortTotal > 0 ? (rawAgentic.effortCounts.high + rawAgentic.effortCounts.xhigh) / effortTotal : 0,
    hasTrafficMetrics: rawAgentic.upBytes + rawAgentic.downBytes > 0,
    totalTrafficBytes: rawAgentic.upBytes + rawAgentic.downBytes,
  };

  const hasSpeedMetrics = avgOutputTps !== null || avgTtftMs !== null || snapshot.records.timedRequests > 0;
  const hasReliabilityMetrics =
    failedRequests > 0 || snapshot.records.rateLimited429 > 0 || snapshot.records.retriedSuccess > 0;

  const badgeResult = evaluateBadges({
    totalTokens,
    requests,
    activeDays: activeDates.length,
    cacheReadTokens,
    cacheHitRate,
    cacheSavingsUsd,
    reasoningTokens,
    distinctModels,
    distinctClients,
    devicesCount: snapshot.devices.length,
    longestStreakDays: longestDays,
    weekendShare,
    lateNightDaysCount: snapshot.records.lateNightDates.length,
    peakSpeedTps: peakSpeedModel?.tps ?? null,
    hasSpeedMetrics,
    hasReliabilityMetrics,
    topModels,
    topAgents,
    records: snapshot.records,
    sessions,
    agentic,
    holidayDates,
  });

  const tier = computeTier(totalTokens);
  const persona = computePersona({
    totalTokens,
    cacheHitRate,
    lateNightShare,
    lateNightDays: snapshot.records.lateNightDates.length,
    distinctModels,
    longestMarathonMin: snapshot.records.longestMarathon?.durationMinutes ?? 0,
    reasoningTokens,
    outputTokens,
    weekendShare,
  });

  const analogies = buildAnalogies(totalTokens, outputTokens, cacheSavingsUsd);

  return {
    snapshot,
    year: snapshot.year,
    username: snapshot.username?.trim() || 'AI Developer',
    totals: {
      totalTokens,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      requests,
      successfulRequests,
      failedRequests,
      cancelledRequests,
      successRate,
      activeDays: activeDates.length,
      avgDailyTokens,
      avgContextTokens,
      ioRatio,
      cacheHitRate,
      estimatedCostUsd,
      cacheSavingsUsd,
      unpricedRequests: Math.max(0, requests - pricedRequestsTotal),
      avgOutputTps,
      avgTtftMs,
      peakSpeedModel,
      totalWaitHours,
      hasSpeedMetrics,
      hasReliabilityMetrics,
      distinctModels,
      distinctClients,
      topModelLoyalty,
    },
    streaks: {
      longestDays,
      longestStart,
      longestEnd,
      currentDays,
      longestGapDays,
      longestGapStart,
      longestGapEnd,
      peakDay,
    },
    rhythm: {
      peakHour,
      peakWeekday,
      weekendShare,
      lateNightShare,
      lateNightDaysCount: snapshot.records.lateNightDates.length,
      hourly: snapshot.hourly,
      weekday: snapshot.weekday,
    },
    sessions,
    agentic,
    milestones,
    holidayDates,
    badges: badgeResult.badges,
    badgeSummary: {
      unlockedCount: badgeResult.unlockedCount,
      totalCount: badgeResult.totalCount,
      topUnlocked: badgeResult.topUnlocked,
    },
    monthly,
    heatmap,
    topModels,
    topAgents,
    topProviders,
    modelEvolution,
    records: snapshot.records,
    devices: snapshot.devices,
    tier,
    persona,
    analogies,
  };
}
