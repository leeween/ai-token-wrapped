import { hashString, snapshotToReport } from './aggregator.js';
import type {
  AgenticStats,
  DailyBucket,
  DeviceContribution,
  MergeResult,
  ModelBucket,
  SessionStats,
  SimpleBucket,
  SnapshotRecords,
  SourceId,
  WrappedSnapshot,
} from './types.js';

/**
 * Exact multi-machine / multi-source snapshot merger.
 *
 * - Deduplicates repeated imports via `snapshotId` (both top-level & embedded device IDs).
 * - Sums all additive buckets (`daily`, `hourly`, `weekday`, `monthlyModels`, `models`, `agents`, `providers`).
 * - Reduces personal records cleanly (`latestNight` max minute, `earliestMorning` min minute,
 *   `lateNightDates` set union, `longestMarathon` max duration, `heaviestRequest` max tokens,
 *   `firstCall` earliest, `lastCall` latest).
 * - Re-derives exact global `activeDays`, `longestStreak`, `peakDay`, weighted `avgOutputTps`,
 *   `avgTtftMs`, `modelEvolution`, `tier`, and `persona`.
 */
export function mergeSnapshots(
  snapshots: WrappedSnapshot[],
  options?: { username?: string },
): MergeResult {
  if (snapshots.length === 0) {
    throw new Error('mergeSnapshots requires at least one snapshot');
  }

  const seenDeviceIds = new Set<string>();
  const skippedDuplicateIds: string[] = [];
  const accepted: WrappedSnapshot[] = [];

  for (const snap of snapshots) {
    const ids = snap.devices.length > 0 ? snap.devices.map((d) => d.snapshotId) : [snap.snapshotId];
    const allSeen = ids.every((id) => seenDeviceIds.has(id));
    if (allSeen) {
      skippedDuplicateIds.push(snap.snapshotId);
      continue;
    }
    for (const id of ids) seenDeviceIds.add(id);
    accepted.push(snap);
  }

  if (accepted.length === 0) {
    const first = snapshots[0]!;
    return {
      snapshot: first,
      report: snapshotToReport(first),
      mergedCount: 1,
      skippedDuplicateIds,
    };
  }

  if (accepted.length === 1 && !options?.username) {
    const single = accepted[0]!;
    return {
      snapshot: single,
      report: snapshotToReport(single),
      mergedCount: single.devices.length || 1,
      skippedDuplicateIds,
    };
  }

  const sources: Partial<Record<SourceId, number>> = {};
  const devices: DeviceContribution[] = [];
  const seenDeviceOut = new Set<string>();
  const daily: Record<string, DailyBucket> = {};
  const hourly = new Array<number>(24).fill(0);
  const hourlyRequests = new Array<number>(24).fill(0);
  const weekday = new Array<number>(7).fill(0);
  const weekdayRequests = new Array<number>(7).fill(0);
  const monthlyModels: Record<string, Record<string, number>> = {};
  const models: Record<string, ModelBucket> = {};
  const agents: Record<string, SimpleBucket> = {};
  const providers: Record<string, SimpleBucket> = {};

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
  const sessions: SessionStats = {
    totalSessions: 0,
    sessionedRequests: 0,
    maxSessionTurns: 0,
    maxSessionTokens: 0,
  };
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

  let resolvedYear: number | 'all' = accepted[0]!.year;
  for (const snap of accepted) {
    if (snap.year !== resolvedYear) {
      resolvedYear = 'all';
    }

    // Sources
    for (const [k, v] of Object.entries(snap.sources)) {
      const sk = k as SourceId;
      sources[sk] = (sources[sk] ?? 0) + (v ?? 0);
    }

    // Devices
    for (const dev of snap.devices) {
      if (!seenDeviceOut.has(dev.snapshotId)) {
        seenDeviceOut.add(dev.snapshotId);
        devices.push({ ...dev, sources: [...dev.sources] });
      }
    }

    // Daily buckets
    for (const [date, b] of Object.entries(snap.daily)) {
      const cur = daily[date];
      if (!cur) {
        daily[date] = { ...b };
      } else {
        cur.tokens += b.tokens;
        cur.input += b.input;
        cur.output += b.output;
        cur.cacheRead += b.cacheRead;
        cur.cacheWrite += b.cacheWrite;
        cur.reasoning += b.reasoning;
        cur.requests += b.requests;
        cur.costUsd += b.costUsd;
        cur.cacheSavingsUsd += b.cacheSavingsUsd;
        if ((b.topModelTokens ?? 0) > (cur.topModelTokens ?? 0) && b.topModel) {
          cur.topModel = b.topModel;
          cur.topModelTokens = b.topModelTokens;
        }
      }
    }

    // Hourly & weekday
    for (let h = 0; h < 24; h++) {
      hourly[h] = (hourly[h] ?? 0) + (snap.hourly[h] ?? 0);
      hourlyRequests[h] = (hourlyRequests[h] ?? 0) + (snap.hourlyRequests?.[h] ?? 0);
    }
    for (let w = 0; w < 7; w++) {
      weekday[w] = (weekday[w] ?? 0) + (snap.weekday[w] ?? 0);
      weekdayRequests[w] = (weekdayRequests[w] ?? 0) + (snap.weekdayRequests?.[w] ?? 0);
    }

    // Monthly models
    for (const [mk, mMap] of Object.entries(snap.monthlyModels ?? {})) {
      let target = monthlyModels[mk];
      if (!target) {
        target = {};
        monthlyModels[mk] = target;
      }
      for (const [model, t] of Object.entries(mMap)) {
        target[model] = (target[model] ?? 0) + t;
      }
    }

    // Models
    for (const [name, b] of Object.entries(snap.models)) {
      const cur = models[name];
      if (!cur) {
        models[name] = { ...b };
      } else {
        cur.tokens += b.tokens;
        cur.input += b.input;
        cur.output += b.output;
        cur.cacheRead += b.cacheRead;
        cur.cacheWrite += b.cacheWrite;
        cur.reasoning += b.reasoning;
        cur.requests += b.requests;
        cur.failedRequests += b.failedRequests;
        cur.costUsd += b.costUsd;
        cur.cacheSavingsUsd += b.cacheSavingsUsd;
        cur.pricedRequests += b.pricedRequests;
        cur.speedTokenSum += b.speedTokenSum;
        cur.speedMsSum += b.speedMsSum;
        cur.ttftSumMs += b.ttftSumMs;
        cur.ttftCount += b.ttftCount;
      }
    }

    // Agents
    for (const [name, b] of Object.entries(snap.agents)) {
      const cur = agents[name];
      if (!cur) agents[name] = { ...b };
      else {
        cur.tokens += b.tokens;
        cur.requests += b.requests;
        cur.costUsd += b.costUsd;
      }
    }

    // Providers
    for (const [name, b] of Object.entries(snap.providers ?? {})) {
      const cur = providers[name];
      if (!cur) providers[name] = { ...b };
      else {
        cur.tokens += b.tokens;
        cur.requests += b.requests;
        cur.costUsd += b.costUsd;
      }
    }

    // Records reduction
    const r = snap.records;
    if (r) {
      for (const d of r.lateNightDates ?? []) lateNightDateSet.add(d);
      if (r.latestNight && (!records.latestNight || r.latestNight.minuteOfDay > records.latestNight.minuteOfDay)) {
        records.latestNight = { ...r.latestNight };
      }
      if (
        r.earliestMorning &&
        (!records.earliestMorning || r.earliestMorning.minuteOfDay < records.earliestMorning.minuteOfDay)
      ) {
        records.earliestMorning = { ...r.earliestMorning };
      }
      if (
        r.longestMarathon &&
        (!records.longestMarathon || r.longestMarathon.durationMinutes > records.longestMarathon.durationMinutes)
      ) {
        records.longestMarathon = { ...r.longestMarathon };
      }
      if (
        r.heaviestRequest &&
        (!records.heaviestRequest || r.heaviestRequest.tokens > records.heaviestRequest.tokens)
      ) {
        records.heaviestRequest = { ...r.heaviestRequest };
      }
      if (
        r.firstCall &&
        (!records.firstCall || Date.parse(r.firstCall.timestamp) < Date.parse(records.firstCall.timestamp))
      ) {
        records.firstCall = { ...r.firstCall };
      }
      if (
        r.lastCall &&
        (!records.lastCall || Date.parse(r.lastCall.timestamp) > Date.parse(records.lastCall.timestamp))
      ) {
        records.lastCall = { ...r.lastCall };
      }
      records.totalWaitMs += r.totalWaitMs ?? 0;
      records.timedRequests += r.timedRequests ?? 0;
      records.failedRequests += r.failedRequests ?? 0;
      records.cancelledRequests = (records.cancelledRequests ?? 0) + (r.cancelledRequests ?? 0);
      records.rateLimited429 += r.rateLimited429 ?? 0;
      records.retriedSuccess += r.retriedSuccess ?? 0;
    }

    // Sessions reduction
    const ss = snap.sessions;
    if (ss) {
      sessions.totalSessions += ss.totalSessions ?? 0;
      sessions.sessionedRequests += ss.sessionedRequests ?? 0;
      if ((ss.maxSessionTurns ?? 0) > sessions.maxSessionTurns) {
        sessions.maxSessionTurns = ss.maxSessionTurns;
      }
      if ((ss.maxSessionTokens ?? 0) > sessions.maxSessionTokens) {
        sessions.maxSessionTokens = ss.maxSessionTokens;
        sessions.maxSessionDate = ss.maxSessionDate;
        sessions.maxSessionModel = ss.maxSessionModel;
      }
    }

    // Agentic reduction
    const ag = snap.agentic;
    if (ag) {
      agentic.toolCalls += ag.toolCalls ?? 0;
      agentic.endTurns += ag.endTurns ?? 0;
      agentic.maxTokenTruncations += ag.maxTokenTruncations ?? 0;
      agentic.stopReasonRequests += ag.stopReasonRequests ?? 0;
      agentic.subagentRequests += ag.subagentRequests ?? 0;
      agentic.subagentTokens += ag.subagentTokens ?? 0;
      agentic.effortCounts.low += ag.effortCounts?.low ?? 0;
      agentic.effortCounts.medium += ag.effortCounts?.medium ?? 0;
      agentic.effortCounts.high += ag.effortCounts?.high ?? 0;
      agentic.effortCounts.xhigh += ag.effortCounts?.xhigh ?? 0;
      agentic.upBytes += ag.upBytes ?? 0;
      agentic.downBytes += ag.downBytes ?? 0;
    }
  }

  records.lateNightDates = [...lateNightDateSet].sort();

  const mergedSnapshotId = hashString(
    devices
      .map((d) => d.snapshotId)
      .sort()
      .join('|'),
  );

  const username =
    options?.username?.trim() ||
    accepted.find((s) => s.username && s.username.trim())?.username?.trim();

  const merged: WrappedSnapshot = {
    schemaVersion: 1,
    snapshotId: mergedSnapshotId,
    year: resolvedYear,
    deviceLabel: devices.length > 1 ? `${devices.length} Devices Merged` : devices[0]?.deviceLabel ?? 'Merged',
    username,
    exportedAt: new Date().toISOString(),
    sources,
    devices,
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

  return {
    snapshot: merged,
    report: snapshotToReport(merged),
    mergedCount: devices.length,
    skippedDuplicateIds,
  };
}
