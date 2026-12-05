import { hashString, snapshotToReport } from './aggregator.js';
import { mergeSnapshots } from './merge.js';
import type { DailyBucket, ModelBucket, WrappedReport, WrappedSnapshot } from './types.js';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/** Deterministic PRNG so Demo report is consistent and reproducible */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDemoDeviceSnapshot(params: {
  seed: number;
  deviceLabel: string;
  scale: number;
  workBias: boolean;
  primaryModelsByQuarter: [string, string, string, string];
  agents: Array<[string, number]>;
  providers: Array<[string, number]>;
}): WrappedSnapshot {
  const rand = mulberry32(params.seed);
  const year = 2026;
  const daily: Record<string, DailyBucket> = {};
  const hourly = new Array<number>(24).fill(0);
  const hourlyRequests = new Array<number>(24).fill(0);
  const weekday = new Array<number>(7).fill(0);
  const weekdayRequests = new Array<number>(7).fill(0);
  const monthlyModels: Record<string, Record<string, number>> = {};
  const models: Record<string, ModelBucket> = {};

  const modelCatalog = [
    { name: 'gemini-4-neon', weight: 0.41, tps: 132, ttft: 6800, inRate: 1.25, outRate: 10, crRate: 0.125 },
    { name: 'claude-opus-5-5', weight: 0.24, tps: 98, ttft: 5400, inRate: 15, outRate: 75, crRate: 1.5 },
    { name: 'gpt-6.1-sol', weight: 0.19, tps: 76, ttft: 8200, inRate: 2.5, outRate: 10, crRate: 0.25 },
    { name: 'claude-sonnet-5-5', weight: 0.09, tps: 148, ttft: 3200, inRate: 3, outRate: 15, crRate: 0.3 },
    { name: 'gemini-4-hydrogen', weight: 0.05, tps: 294, ttft: 2900, inRate: 0.3, outRate: 2.5, crRate: 0.03 },
    { name: 'deepseek-r2', weight: 0.02, tps: 84, ttft: 4900, inRate: 0.55, outRate: 2.19, crRate: 0.14 },
  ];

  let totalTokens = 0;
  let totalReqs = 0;
  let totalCost = 0;
  const lateNightDates: string[] = [];

  const start = new Date(Date.UTC(year, 0, 3));
  const end = new Date(Date.UTC(year, 11, 5));

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay();
    const isWeekend = wd === 0 || wd === 6;
    const month = d.getUTCMonth() + 1;
    const monthKey = pad2(month);
    const iso = `${year}-${monthKey}-${pad2(d.getUTCDate())}`;

    // Ramp up across the year with realistic bursts & streaks
    const growth = 0.22 + (month / 12) * 1.45;
    const skipProb = params.workBias ? (isWeekend ? 0.62 : 0.09) : (isWeekend ? 0.18 : 0.32);
    if (rand() < skipProb) continue;

    const burst = iso === '2026-11-19' ? 4.4 : rand() > 0.88 ? 2.2 : 1.0;
    const reqs = Math.max(4, Math.round((22 + rand() * 88) * growth * burst * params.scale));
    const cacheRead = Math.round(reqs * (52_000 + rand() * 38_000));
    const input = Math.round(cacheRead * (0.065 + rand() * 0.03));
    const output = Math.round(reqs * (720 + rand() * 680));
    const cacheWrite = Math.round(input * 0.18);
    const reasoning = Math.round(output * (0.42 + rand() * 0.25));
    const dayTokens = input + output + cacheRead + cacheWrite;

    const quarterIdx = Math.min(3, Math.floor((month - 1) / 3));
    const qTopModel = params.primaryModelsByQuarter[quarterIdx]!;
    const dayCost = (input / 1e6) * 2.2 + (output / 1e6) * 12 + (cacheRead / 1e6) * 0.22;
    const daySavings = (cacheRead / 1e6) * 2.0;

    daily[iso] = {
      tokens: dayTokens,
      input,
      output,
      cacheRead,
      cacheWrite,
      reasoning,
      requests: reqs,
      costUsd: dayCost,
      cacheSavingsUsd: daySavings,
      topModel: qTopModel,
      topModelTokens: Math.round(dayTokens * 0.62),
    };

    totalTokens += dayTokens;
    totalReqs += reqs;
    totalCost += dayCost;

    weekday[wd] = (weekday[wd] ?? 0) + dayTokens;
    weekdayRequests[wd] = (weekdayRequests[wd] ?? 0) + reqs;

    // Distribute across hours (realistic developer curve with late-night spikes)
    const hourWeights = params.workBias
      ? [0.01, 0.005, 0.002, 0, 0, 0, 0.01, 0.02, 0.04, 0.08, 0.11, 0.1, 0.06, 0.07, 0.1, 0.11, 0.09, 0.07, 0.05, 0.03, 0.02, 0.015, 0.01, 0.008]
      : [0.055, 0.045, 0.025, 0.012, 0.004, 0.002, 0.005, 0.01, 0.02, 0.03, 0.04, 0.04, 0.03, 0.04, 0.05, 0.05, 0.05, 0.05, 0.06, 0.08, 0.1, 0.11, 0.09, 0.07];
    for (let h = 0; h < 24; h++) {
      hourly[h] = (hourly[h] ?? 0) + Math.round(dayTokens * (hourWeights[h] ?? 0));
      hourlyRequests[h] = (hourlyRequests[h] ?? 0) + Math.round(reqs * (hourWeights[h] ?? 0));
    }

    if (!params.workBias && rand() < 0.28) {
      lateNightDates.push(iso);
    }

    // Monthly models evolution
    let mm = monthlyModels[monthKey];
    if (!mm) {
      mm = {};
      monthlyModels[monthKey] = mm;
    }
    mm[qTopModel] = (mm[qTopModel] ?? 0) + Math.round(dayTokens * 0.56);
    for (const m of modelCatalog) {
      if (m.name === qTopModel) continue;
      mm[m.name] = (mm[m.name] ?? 0) + Math.round(dayTokens * m.weight * 0.52);
    }
  }

  // Populate model buckets cleanly matching totalTokens
  for (const m of modelCatalog) {
    const share = m.weight;
    const mTokens = Math.round(totalTokens * share);
    const mReqs = Math.max(12, Math.round(totalReqs * share));
    const mOut = Math.round(mTokens * 0.012);
    const mIn = Math.round(mTokens * 0.072);
    const mCacheRead = Math.round(mTokens * 0.902);
    const mCacheWrite = Math.max(0, mTokens - mOut - mIn - mCacheRead);
    const mCost =
      (mIn / 1e6) * m.inRate +
      (mOut / 1e6) * m.outRate +
      (mCacheRead / 1e6) * m.crRate +
      (mCacheWrite / 1e6) * m.inRate;
    const mSavings = (mCacheRead / 1e6) * (m.inRate - m.crRate);

    models[m.name] = {
      tokens: mTokens,
      input: mIn,
      output: mOut,
      cacheRead: mCacheRead,
      cacheWrite: mCacheWrite,
      reasoning: Math.round(mOut * 0.48),
      requests: mReqs,
      failedRequests: Math.round(mReqs * 0.045),
      costUsd: mCost,
      cacheSavingsUsd: mSavings,
      pricedRequests: mReqs,
      speedTokenSum: mOut,
      speedMsSum: Math.round((mOut / m.tps) * 1000),
      ttftSumMs: mReqs * m.ttft,
      ttftCount: mReqs,
    };
  }

  const agents: WrappedSnapshot['agents'] = {};
  for (const [name, share] of params.agents) {
    agents[name] = {
      tokens: Math.round(totalTokens * share),
      requests: Math.round(totalReqs * share),
      costUsd: totalCost * share,
    };
  }

  const providers: WrappedSnapshot['providers'] = {};
  for (const [name, share] of params.providers) {
    providers[name] = {
      tokens: Math.round(totalTokens * share),
      requests: Math.round(totalReqs * share),
      costUsd: totalCost * share,
    };
  }

  const snapshotId = hashString(`demo-${params.deviceLabel}-${params.seed}`);
  const exportedAt = '2026-12-05T18:30:00.000Z';

  return {
    schemaVersion: 1,
    snapshotId,
    year,
    deviceLabel: params.deviceLabel,
    username: 'Vibe Architect',
    exportedAt,
    sources: params.workBias
      ? { magpie: Math.round(totalReqs * 0.68), 'claude-code': Math.round(totalReqs * 0.22), codex: Math.round(totalReqs * 0.1) }
      : { magpie: Math.round(totalReqs * 0.55), codex: Math.round(totalReqs * 0.3), 'gemini-cli': Math.round(totalReqs * 0.15) },
    devices: [
      {
        snapshotId,
        deviceLabel: params.deviceLabel,
        exportedAt,
        tokens: totalTokens,
        requests: totalReqs,
        costUsd: totalCost,
        sources: params.workBias ? ['magpie', 'claude-code', 'codex'] : ['magpie', 'codex', 'gemini-cli'],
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
    records: {
      latestNight: params.workBias
        ? { timestamp: '2026-10-14T18:19:00.000Z', date: '2026-10-15', hour: 2, minute: 19, minuteOfDay: 139, model: 'claude-opus-5-5', tokens: 214_800 }
        : { timestamp: '2026-11-18T19:47:00.000Z', date: '2026-11-19', hour: 3, minute: 47, minuteOfDay: 227, model: 'gemini-4-neon', tokens: 389_400 },
      earliestMorning: params.workBias
        ? { timestamp: '2026-07-08T22:14:00.000Z', date: '2026-07-09', hour: 6, minute: 14, minuteOfDay: 374, model: 'claude-sonnet-5-5', tokens: 96_200 }
        : { timestamp: '2026-09-21T23:05:00.000Z', date: '2026-09-22', hour: 7, minute: 5, minuteOfDay: 425, model: 'gpt-6.1-sol', tokens: 124_000 },
      lateNightDates,
      longestMarathon: params.workBias
        ? { durationMinutes: 268, startIso: '2026-10-22T06:10:00.000Z', endIso: '2026-10-22T10:38:00.000Z', date: '2026-10-22', requests: 312, tokens: 48_900_000 }
        : { durationMinutes: 374, startIso: '2026-11-19T12:20:00.000Z', endIso: '2026-11-19T18:34:00.000Z', date: '2026-11-19', requests: 486, tokens: 89_400_000 },
      heaviestRequest: {
        timestamp: '2026-11-19T14:12:00.000Z',
        date: '2026-11-19',
        model: 'gemini-4-neon',
        tokens: 892_410,
        inputTokens: 124_200,
        outputTokens: 14_810,
        reasoningTokens: 9_620,
      },
      firstCall: { timestamp: '2026-01-03T02:18:00.000Z', date: '2026-01-03', model: 'claude-sonnet-5-5', agent: 'Claude Code' },
      lastCall: { timestamp: '2026-12-05T10:42:00.000Z', date: '2026-12-05', model: 'gemini-4-neon', agent: 'Antigravity' },
      totalWaitMs: Math.round(totalReqs * 11_400),
      timedRequests: totalReqs,
      failedRequests: Math.round(totalReqs * 0.048),
      rateLimited429: Math.round(totalReqs * 0.019),
      retriedSuccess: Math.round(totalReqs * 0.014),
    },
    sessions: {
      totalSessions: Math.max(40, Math.round(totalReqs / 14)),
      sessionedRequests: totalReqs,
      maxSessionTurns: params.workBias ? 64 : 88,
      maxSessionTokens: params.workBias ? 42_500_000 : 68_200_000,
      maxSessionDate: '2026-11-19',
      maxSessionModel: 'gemini-4-neon',
    },
    agentic: {
      toolCalls: Math.round(totalReqs * 0.74),
      endTurns: Math.round(totalReqs * 0.24),
      maxTokenTruncations: params.workBias ? 9 : 14,
      stopReasonRequests: Math.round(totalReqs * 0.99),
      subagentRequests: Math.round(totalReqs * 0.068),
      subagentTokens: Math.round(totalTokens * 0.082),
      effortCounts: {
        low: Math.round(totalReqs * 0.12),
        medium: Math.round(totalReqs * 0.23),
        high: Math.round(totalReqs * 0.61),
        xhigh: Math.round(totalReqs * 0.04),
      },
      upBytes: Math.round(totalTokens * 1.8),
      downBytes: Math.round(totalTokens * 0.08),
    },
  };
}

export function createDemoSnapshots(): WrappedSnapshot[] {
  const workMac = buildDemoDeviceSnapshot({
    seed: 202601,
    deviceLabel: 'MacBook Pro · Work',
    scale: 0.95,
    workBias: true,
    primaryModelsByQuarter: ['claude-sonnet-5-5', 'claude-opus-5-5', 'gpt-6.1-sol', 'gemini-4-neon'],
    agents: [
      ['Claude Code', 0.44],
      ['Antigravity', 0.31],
      ['Codex Desktop', 0.17],
      ['Gemini CLI', 0.08],
    ],
    providers: [
      ['Antigravity', 0.42],
      ['Anthropic', 0.28],
      ['OpenAI', 0.18],
      ['Google', 0.12],
    ],
  });

  const homePc = buildDemoDeviceSnapshot({
    seed: 202602,
    deviceLabel: 'Windows Rig · Home',
    scale: 0.72,
    workBias: false,
    primaryModelsByQuarter: ['claude-opus-5-5', 'gpt-6.1-sol', 'gpt-6.1-sol', 'gemini-4-neon'],
    agents: [
      ['Antigravity', 0.48],
      ['Codex Desktop', 0.32],
      ['Claude Code', 0.14],
      ['OpenCode', 0.06],
    ],
    providers: [
      ['Antigravity', 0.51],
      ['OpenAI', 0.25],
      ['Google', 0.14],
      ['Custom Relay', 0.1],
    ],
  });

  return [workMac, homePc];
}

export function createDemoReport(): WrappedReport {
  const snaps = createDemoSnapshots();
  return mergeSnapshots(snaps, { username: 'Vibe Architect' }).report;
}

export function createSingleDemoReport(): WrappedReport {
  return snapshotToReport(createDemoSnapshots()[0]!);
}
