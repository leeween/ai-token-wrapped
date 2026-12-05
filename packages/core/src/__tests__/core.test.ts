import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAntigravityEvent,
  createDemoReport,
  decodeSnapshotFromHash,
  deduplicateEvents,
  encodeSnapshotToHash,
  eventsToSnapshot,
  inferVendorFromModel,
  lookupModelPrice,
  mergeSnapshots,
  normalizeModelName,
  normalizeProvider,
  parseAiderJsonlText,
  parseAntigravityGenMetadata,
  parseAntigravityStepMetadata,
  parseClaudeCodeJsonlText,
  parseClineRooUiMessagesJson,
  parseCodeBuddyJsonlText,
  parseCodexJsonlText,
  parseDeepSeekDshJsonlText,
  parseGeminiCliJsonText,
  parseKimiWireJsonlText,
  parseMagpieCsv,
  parseMagpieJsonlText,
  parseOpenCodeMessageJson,
  parsePiJsonlText,
  parseQoderJsonlText,
  parseQwenCodeText,
  parseTraeAgentText,
  parseUploadedFile,
  snapshotToReport,
} from '../browser.js';
import { scanLocalUsage } from '../node-scanner.js';
import type { UsageEvent } from '../types.js';

describe('parsers', () => {
  it('parses Magpie usage.jsonl and filters rejected & probe entries', () => {
    const sample = [
      JSON.stringify({ t: '2026-11-02T20:00:44+08:00', agent: 'magpie', provider: 'relay.example.invalid:8443', model: '', in: 0, out: 0, source: 'probe', kind: 'model_list', status: 200 }),
      JSON.stringify({ t: '2026-11-02T20:01:00+08:00', agent: 'claude', provider: 'antigravity', model: 'gemini-4-neon', in: 1000, out: 100, cache_read: 5000, rejected: true, status: 403 }),
      JSON.stringify({ t: '2026-11-03T13:54:23+08:00', agent: 'claude', provider: 'antigravity', model: 'gemini-4-neon', in: 2495, out: 840, cache_read: 14622, cache_write: 100, reasoning: 45, ms: 2974, ttft_ms: 924, status: 200, tries: 2, session: 'sess-1', response_id: 'msg_1' }),
    ].join('\n');

    const res = parseMagpieJsonlText(sample);
    expect(res.events).toHaveLength(1);
    expect(res.events[0]?.inputTokens).toBe(2495);
    expect(res.events[0]?.cacheReadTokens).toBe(14622);
    expect(res.events[0]?.retriedSuccess).toBe(true);
    expect(res.events[0]?.messageId).toBe('msg_1');
  });

  it('coalesces Claude Code streaming chunks sharing message.id', () => {
    const sample = [
      JSON.stringify({ timestamp: '2026-10-10T10:00:00Z', sessionId: 's1', message: { id: 'msg_abc', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 40, cache_read_input_tokens: 8000 } } }),
      JSON.stringify({ timestamp: '2026-10-10T10:00:02Z', sessionId: 's1', message: { id: 'msg_abc', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 320, cache_read_input_tokens: 8000, output_tokens_details: { thinking_tokens: 120 } } } }),
    ].join('\n');

    const res = parseClaudeCodeJsonlText(sample);
    expect(res.events).toHaveLength(1);
    expect(res.events[0]?.outputTokens).toBe(320);
    expect(res.events[0]?.reasoningTokens).toBe(120);
  });

  it('parses Codex token_count deltas and deduplicates consecutive identical snapshots', () => {
    const sample = [
      JSON.stringify({ timestamp: '2026-11-28T01:58:00Z', type: 'session_meta', payload: { session_id: 'cx-1' } }),
      JSON.stringify({ timestamp: '2026-11-28T01:58:01Z', type: 'turn_context', payload: { model: 'custom-relay/gpt-6.1-sol' } }),
      JSON.stringify({ timestamp: '2026-11-28T01:58:10Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 200, reasoning_output_tokens: 50, total_tokens: 10200 } } } }),
      // Duplicate snapshot should be ignored
      JSON.stringify({ timestamp: '2026-11-28T01:58:11Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 200, reasoning_output_tokens: 50, total_tokens: 10200 } } } }),
      // Second turn delta: +5000 input (+4000 cached), +300 output
      JSON.stringify({ timestamp: '2026-11-28T01:59:00Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 15000, cached_input_tokens: 12000, output_tokens: 500, reasoning_output_tokens: 90, total_tokens: 15500 } } } }),
    ].join('\n');

    const res = parseCodexJsonlText(sample);
    expect(res.events).toHaveLength(2);
    expect(res.events[0]?.inputTokens).toBe(2000); // 10000 - 8000 cached
    expect(res.events[0]?.cacheReadTokens).toBe(8000);
    expect(res.events[1]?.inputTokens).toBe(1000); // 5000 - 4000 cached
    expect(res.events[1]?.outputTokens).toBe(300);
    expect(res.events[1]?.reasoningTokens).toBe(40);
  });

  it('parses Gemini CLI, OpenCode, Cline/Roo, and Magpie CSV', () => {
    const gem = parseGeminiCliJsonText(
      JSON.stringify({
        sessionId: 'g1',
        messages: [{ id: 'm1', timestamp: '2026-02-20T14:53:42Z', model: 'gemini-3-flash', tokens: { input: 7898, output: 50, cached: 3039, thoughts: 131, tool: 10 } }],
      }),
    );
    expect(gem.events).toHaveLength(1);
    expect(gem.events[0]?.inputTokens).toBe(7898 - 3039);
    expect(gem.events[0]?.cacheReadTokens).toBe(3039);
    expect(gem.events[0]?.reasoningTokens).toBe(131);

    const oc = parseOpenCodeMessageJson(
      JSON.stringify({
        id: 'oc1',
        role: 'assistant',
        modelID: 'claude-opus-5-5',
        providerID: 'anthropic',
        cost: 0.12,
        time: { created: Date.parse('2026-06-01T10:00:00Z'), completed: Date.parse('2026-06-01T10:00:05Z') },
        tokens: { input: 1000, output: 400, reasoning: 50, cache: { read: 4000, write: 200 } },
      }),
    );
    expect(oc?.costUsd).toBe(0.12);
    expect(oc?.latencyMs).toBe(5000);

    const cline = parseClineRooUiMessagesJson(
      JSON.stringify([
        { ts: Date.parse('2026-05-05T12:00:00Z'), say: 'api_req_started', text: JSON.stringify({ tokensIn: 3000, tokensOut: 600, cacheReads: 9000, cacheWrites: 500, cost: 0.08, model: 'claude-sonnet-5-5' }) },
      ]),
      'cline',
      'task-1',
    );
    expect(cline.events).toHaveLength(1);
    expect(cline.events[0]?.costUsd).toBe(0.08);

    const csv = parseMagpieCsv(
      'time,agent,provider,model,in,out,cache_read,ms,status,cost_usd\n2026-08-01T10:00:00Z,claude,antigravity,gemini-4-neon,1200,400,9000,2500,200,0.02\n',
    );
    expect(csv.events).toHaveLength(1);
    expect(csv.events[0]?.cacheReadTokens).toBe(9000);
  });
});

describe('sanitization & deduplication', () => {
  it('sanitizes private relay providers while preserving official vendors', () => {
    expect(normalizeProvider('relay.example.invalid:8443', 'gpt-6.1-sol')).toBe('Custom Relay');
    expect(normalizeProvider('myrelay', 'gpt-6.1-sol')).toBe('Custom Relay');
    expect(normalizeProvider('antigravity', 'gemini-4-neon')).toBe('Antigravity');
    expect(normalizeProvider(undefined, 'claude-opus-5-5')).toBe('Anthropic');
    expect(normalizeModelName('agy-cli/gemini-4-neon')).toBe('gemini-4-neon');
  });

  it('deduplicates overlapping Magpie and native Claude Code sessions', () => {
    const events: UsageEvent[] = [
      { timestamp: '2026-11-10T10:00:00Z', source: 'magpie', agent: 'claude', model: 'gemini-4-neon', inputTokens: 1000, outputTokens: 200, cacheReadTokens: 8000, cacheWriteTokens: 0, reasoningTokens: 0, status: 200, sessionId: 's-1', messageId: 'msg-1' },
      { timestamp: '2026-11-10T10:00:01Z', source: 'claude-code', agent: 'Claude Code', model: 'gemini-4-neon', inputTokens: 1000, outputTokens: 200, cacheReadTokens: 8000, cacheWriteTokens: 0, reasoningTokens: 0, status: 200, sessionId: 's-1', messageId: 'msg-1' },
      { timestamp: '2026-04-10T10:00:00Z', source: 'claude-code', agent: 'Claude Code', model: 'claude-sonnet-5-5', inputTokens: 500, outputTokens: 100, cacheReadTokens: 2000, cacheWriteTokens: 0, reasoningTokens: 0, status: 200, sessionId: 's-old', messageId: 'msg-old' },
    ];
    const res = deduplicateEvents(events);
    expect(res.events).toHaveLength(2);
    expect(res.removedDuplicates).toBe(1);
  });
});

describe('multi-machine merge, personal records & codec', () => {
  const localIso = (year: number, month: number, day: number, hour: number, minute = 0) =>
    new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();

  it('accurately merges two devices, recomputes cross-device streak, peak day, marathon & prevents duplicate imports', () => {
    const devAEvents: UsageEvent[] = [
      { timestamp: localIso(2026, 10, 1, 10, 0), source: 'claude-code', agent: 'Claude Code', model: 'claude-sonnet-5-5', inputTokens: 10000, outputTokens: 1000, cacheReadTokens: 50000, cacheWriteTokens: 0, reasoningTokens: 200, status: 200 },
      { timestamp: localIso(2026, 10, 1, 10, 15), source: 'claude-code', agent: 'Claude Code', model: 'claude-sonnet-5-5', inputTokens: 10000, outputTokens: 1000, cacheReadTokens: 50000, cacheWriteTokens: 0, reasoningTokens: 200, status: 200 },
      { timestamp: localIso(2026, 10, 2, 6, 12), source: 'claude-code', agent: 'Claude Code', model: 'claude-sonnet-5-5', inputTokens: 5000, outputTokens: 500, cacheReadTokens: 20000, cacheWriteTokens: 0, reasoningTokens: 0, status: 200 },
    ];
    const devBEvents: UsageEvent[] = [
      // Bridges streak on 2026-10-03 & adds to 2026-10-02 peak day + adds 03:45 late night
      { timestamp: localIso(2026, 10, 2, 3, 45), source: 'magpie', agent: 'codex', provider: 'antigravity', model: 'gemini-4-neon', inputTokens: 20000, outputTokens: 2000, cacheReadTokens: 100000, cacheWriteTokens: 0, reasoningTokens: 500, latencyMs: 12000, ttftMs: 2000, status: 200 },
      { timestamp: localIso(2026, 10, 3, 14, 0), source: 'magpie', agent: 'codex', provider: 'antigravity', model: 'gemini-4-neon', inputTokens: 8000, outputTokens: 800, cacheReadTokens: 40000, cacheWriteTokens: 0, reasoningTokens: 100, latencyMs: 5000, ttftMs: 1000, status: 200 },
    ];

    const snapA = eventsToSnapshot(devAEvents, { year: 2026, deviceLabel: 'Work Mac' });
    const snapB = eventsToSnapshot(devBEvents, { year: 2026, deviceLabel: 'Home PC' });

    // Merge A + B + duplicate A
    const merged = mergeSnapshots([snapA, snapB, snapA]);
    expect(merged.skippedDuplicateIds).toHaveLength(1);
    expect(merged.mergedCount).toBe(2);
    expect(merged.report.streaks.longestDays).toBe(3); // Oct 1, 2, 3 bridged across devices!
    expect(merged.report.streaks.peakDay?.date).toBe('2026-10-02'); // Combined day tokens
    expect(merged.report.records.latestNight?.hour).toBe(3);
    expect(merged.report.records.latestNight?.minute).toBe(45);
    expect(merged.report.records.earliestMorning?.hour).toBe(6);
    expect(merged.report.records.longestMarathon?.durationMinutes).toBe(15);

    // URL hash round-trip
    const encoded = encodeSnapshotToHash(merged.snapshot);
    expect(encoded.length).toBeLessThan(3000);
    const decoded = decodeSnapshotFromHash(encoded);
    const report2 = snapshotToReport(decoded);
    expect(report2.totals.totalTokens).toBe(merged.report.totals.totalTokens);
    expect(report2.devices).toHaveLength(2);

    // Browser upload auto-detection
    const uploaded = parseUploadedFile('work-mac.json', JSON.stringify(snapA));
    expect(uploaded.detectedFormat).toBe('snapshot-json');
  });

  it('generates a rich valid multi-device demo report', () => {
    const demo = createDemoReport();
    expect(demo.devices).toHaveLength(2);
    expect(demo.totals.totalTokens).toBeGreaterThan(500_000_000);
    expect(demo.topModels.length).toBeGreaterThanOrEqual(5);
    expect(demo.modelEvolution).toHaveLength(4);
    expect(demo.badges).toHaveLength(32);
    expect(demo.badgeSummary.totalCount).toBe(32);
    expect(demo.badgeSummary.unlockedCount).toBeGreaterThanOrEqual(12);
    expect(demo.badgeSummary.topUnlocked).toHaveLength(3);
    expect(demo.sessions.hasSessionMetrics).toBe(true);
    expect(demo.agentic.hasToolMetrics).toBe(true);
  });

  it('extracts agentic telemetry, Codex originator, host IDE, Kilo Code, Aider, and Cursor CSV', () => {
    const magpie = parseMagpieJsonlText(
      JSON.stringify({
        t: '2026-10-01T10:00:00Z',
        agent: 'antigravity',
        provider: 'antigravity',
        model: 'gemini-4-neon',
        in: 3000,
        out: 800,
        cache_read: 50000,
        stop: 'tool_use',
        subagent: 'worker-agent@session-1',
        effort: 'high',
        up_bytes: 12000,
        down_bytes: 4000,
        status: 200,
        session: 'sess-ag-1',
      }),
    );
    expect(magpie.events[0]?.stopReason).toBe('tool_use');
    expect(magpie.events[0]?.isSubagent).toBe(true);
    expect(magpie.events[0]?.effort).toBe('high');
    expect(magpie.events[0]?.upBytes).toBe(12000);

    const claude = parseClaudeCodeJsonlText(
      JSON.stringify({
        timestamp: '2026-10-01T10:05:00Z',
        sessionId: 'c-1',
        isSidechain: true,
        message: {
          id: 'm-cc-1',
          model: 'claude-opus-5-5',
          stop_reason: 'max_tokens',
          usage: { input_tokens: 1200, output_tokens: 400, cache_read_input_tokens: 9000 },
        },
      }),
    );
    expect(claude.events[0]?.isSubagent).toBe(true);
    expect(claude.events[0]?.stopReason).toBe('max_tokens');

    const codexDesktop = parseCodexJsonlText(
      [
        JSON.stringify({
          timestamp: '2026-11-01T01:00:00Z',
          type: 'session_meta',
          payload: { session_id: 'cd-1', originator: 'Codex Desktop', source: 'vscode' },
        }),
        JSON.stringify({
          timestamp: '2026-11-01T01:00:10Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: { last_token_usage: { input_tokens: 5000, cached_input_tokens: 4000, output_tokens: 300 } },
          },
        }),
      ].join('\n'),
    );
    expect(codexDesktop.events[0]?.agent).toBe('Codex Desktop');

    const kilo = parseClineRooUiMessagesJson(
      JSON.stringify([
        {
          ts: Date.parse('2026-06-01T08:00:00Z'),
          say: 'api_req_started',
          text: JSON.stringify({ tokensIn: 1500, tokensOut: 300, model: 'claude-sonnet-5-5' }),
        },
      ]),
      'kilo-code',
      't-1',
      'Cursor',
    );
    expect(kilo.events[0]?.agent).toBe('Kilo Code (Cursor)');

    const aider = parseAiderJsonlText(
      JSON.stringify({
        timestamp: '2026-07-01T09:00:00Z',
        properties: { model: 'deepseek-r2', prompt_tokens: 2000, completion_tokens: 500, cost: 0.01 },
      }),
    );
    expect(aider.events).toHaveLength(1);
    expect(aider.events[0]?.agent).toBe('Aider');

    const cursorCsv = parseUploadedFile(
      'usage-events.csv',
      'Date,Kind,Model,Max Mode,Input (w/ Cache Write),Input (w/o Cache Write),Cache Read,Output Tokens,Total Tokens,Cost\n2026-08-15T10:00:00Z,Included,claude-sonnet-5-5,No,5000,2000,15000,800,20800,Included\n',
    );
    expect(cursorCsv.detectedFormat).toBe('cursor-csv');
    expect(cursorCsv.snapshot.agents['Cursor']?.requests).toBe(1);
  });

  it('supports 5B and 10B tiers, personas, milestones, and funny vendor/client cult badges', () => {
    const events5B: UsageEvent[] = [
      {
        timestamp: localIso(2026, 1, 1, 6, 15),
        source: 'claude-code',
        agent: 'Claude Code',
        model: 'claude-opus-5-5',
        inputTokens: 500_000_000,
        outputTokens: 50_000_000,
        cacheReadTokens: 4_500_000_000,
        cacheWriteTokens: 0,
        reasoningTokens: 2_000_000,
        status: 200,
        sessionId: 'mega-1',
      },
    ];
    const snap5B = eventsToSnapshot(events5B, { year: 2026, deviceLabel: 'Titan Rig' });
    const rep5B = snapshotToReport(snap5B);
    expect(rep5B.tier.id).toBe('celestial');
    expect(rep5B.persona.id).toBe('five_billion_sovereign');
    expect(rep5B.badges.find((b) => b.id === 'five_billion_club')?.unlocked).toBe(true);
    expect(rep5B.badges.find((b) => b.id === 'ten_billion_club')?.unlocked).toBe(false);
    expect(rep5B.badges.find((b) => b.id === 'cult_anthropic')?.unlocked).toBe(true);
    expect(rep5B.badges.find((b) => b.id === 'holiday_coder')?.unlocked).toBe(true);
    expect(rep5B.milestones.some((m) => m.id === '5b')).toBe(true);

    // Push past 10B with a second device
    const snap10B = mergeSnapshots([
      snap5B,
      eventsToSnapshot(
        events5B.map((e) => ({ ...e, timestamp: localIso(2026, 5, 1, 10, 0) })),
        { year: 2026, deviceLabel: 'Cluster Node' },
      ),
    ]);
    expect(snap10B.report.tier.id).toBe('singularity');
    expect(snap10B.report.tier.code).toContain('10B+');
    expect(snap10B.report.persona.id).toBe('ten_billion_singularity');
    expect(snap10B.report.badges.find((b) => b.id === 'ten_billion_club')?.unlocked).toBe(true);
  });

  it('aligns Magpie handed_on/499/rid semantics, Codex forked rollouts, Antigravity protobuf, Pi JSONL, and per-call dedup', () => {
    // 1. Magpie handed_on skipped, 499 tracked as cancelled (not failed), rid prevents false self-dedup
    const mp = parseMagpieJsonlText(
      [
        JSON.stringify({ t: '2026-11-05T10:00:00Z', agent: 'claude', model: 'gemini-4-neon', in: 0, out: 0, status: 429, handed_on: true, rid: 'r1' }),
        JSON.stringify({ t: '2026-11-05T10:00:01Z', agent: 'claude', model: 'gemini-4-neon', in: 0, out: 0, status: 429, route_id: 1002 }),
        JSON.stringify({ t: '2026-11-05T10:00:01Z', agent: 'claude', model: 'gemini-4-neon', in: 0, out: 0, status: 429, route_id: 1003 }),
        JSON.stringify({ t: '2026-11-05T10:00:02Z', agent: 'claude', model: 'gemini-4-neon', in: 0, out: 0, status: 499, route_id: 1004 }),
        JSON.stringify({ t: '2026-11-05T10:00:03Z', agent: 'claude', model: 'gemini-4-neon', in: 1000, out: 200, cache_read: 5000, status: 200, rid: 'r5', response_id: 'resp_5' }),
      ].join('\n'),
    );
    expect(mp.events).toHaveLength(4); // handed_on skipped
    const mpDedup = deduplicateEvents(mp.events);
    expect(mpDedup.events).toHaveLength(4); // r2 & r3 same-timestamp 429s both preserved
    const mpRep = snapshotToReport(eventsToSnapshot(mpDedup.events, { year: 2026 }));
    expect(mpRep.totals.failedRequests).toBe(2);
    expect(mpRep.totals.cancelledRequests).toBe(1);
    expect(mpRep.totals.successfulRequests).toBe(1);
    expect(mpRep.totals.successRate).toBeCloseTo(1 / 3, 4);

    // 2. Codex forked/resumed rollout: first total_token_usage carries parent cumulative total
    const forkedCodex = parseCodexJsonlText(
      [
        JSON.stringify({ timestamp: '2026-11-04T02:23:00Z', type: 'session_meta', payload: { session_id: 'cx-fork' } }),
        JSON.stringify({ timestamp: '2026-11-04T02:23:01Z', type: 'turn_context', payload: { model: 'gpt-6.1-sol' } }),
        JSON.stringify({
          timestamp: '2026-11-04T02:23:45Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              total_token_usage: { input_tokens: 10_000_000, cached_input_tokens: 9_000_000, output_tokens: 100_000, total_tokens: 10_100_000 },
              last_token_usage: { input_tokens: 50_000, cached_input_tokens: 0, output_tokens: 200, total_tokens: 50_200 },
            },
          },
        }),
        JSON.stringify({
          timestamp: '2026-11-04T02:23:57Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              total_token_usage: { input_tokens: 10_060_000, cached_input_tokens: 9_050_000, output_tokens: 100_150, total_tokens: 10_160_150 },
              last_token_usage: { input_tokens: 60_000, cached_input_tokens: 50_000, output_tokens: 150, total_tokens: 60_150 },
            },
          },
        }),
      ].join('\n'),
    );
    expect(forkedCodex.events).toHaveLength(2);
    expect(forkedCodex.events[0]?.inputTokens).toBe(50_000);
    expect(forkedCodex.events[0]?.cacheReadTokens).toBe(0);
    expect(forkedCodex.events[1]?.inputTokens).toBe(60_000 - 50_000);
    expect(forkedCodex.events[1]?.cacheReadTokens).toBe(50_000);

    // 3. Per-call dedup preserves direct calls in a mixed gateway/direct Codex session
    const mixedDedup = deduplicateEvents([
      { timestamp: '2026-11-04T02:23:35Z', source: 'magpie', agent: 'codex', model: 'gpt-6.1-sol', inputTokens: 50_000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, status: 200, sessionId: 'cx-fork', requestId: 'gw-1' },
      ...forkedCodex.events, // event[0] matches gw-1, event[1] was direct!
    ]);
    expect(mixedDedup.removedDuplicates).toBe(1);
    expect(mixedDedup.events).toHaveLength(2);

    // 4. Antigravity protobuf helper (synthetic proto encoding)
    const encodeVarint = (n: number): number[] => {
      const out: number[] = [];
      let v = BigInt(n);
      while (v >= 0x80n) {
        out.push(Number((v & 0x7fn) | 0x80n));
        v >>= 7n;
      }
      out.push(Number(v));
      return out;
    };
    const encodeFieldVarint = (f: number, v: number) => [...encodeVarint((f << 3) | 0), ...encodeVarint(v)];
    const encodeFieldBytes = (f: number, b: number[]) => [...encodeVarint((f << 3) | 2), ...encodeVarint(b.length), ...b];
    const encStr = (s: string) => [...Buffer.from(s, 'utf8')];

    const genUuid = '00000000-0000-4000-8000-000000000001';
    const usageMsg = [
      ...encodeFieldVarint(2, 4000), // input
      ...encodeFieldVarint(3, 1200), // output
      ...encodeFieldVarint(5, 30000), // cacheRead
      ...encodeFieldVarint(9, 700), // reasoning
      ...encodeFieldBytes(7, encStr('resp_agy_1')),
    ];
    const innerMsg = [
      ...encodeFieldBytes(4, usageMsg),
      ...encodeFieldBytes(11, [...encodeFieldVarint(1, 2), ...encodeFieldVarint(2, 500_000_000)]), // ttft 2500ms
      ...encodeFieldBytes(12, [...encodeFieldVarint(1, 1), ...encodeFieldVarint(2, 500_000_000)]), // stream 1500ms
      ...encodeFieldBytes(19, encStr('agy-cli/gemini-4-neon:medium')),
    ];
    const genBuf = new Uint8Array([
      ...encodeFieldBytes(4, encStr(genUuid)),
      ...encodeFieldBytes(1, innerMsg),
    ]);
    const parsedGen = parseAntigravityGenMetadata(genBuf);
    expect(parsedGen?.inputTokens).toBe(4000);
    expect(parsedGen?.outputTokens).toBe(1200);
    expect(parsedGen?.cacheReadTokens).toBe(30000);
    expect(parsedGen?.reasoningTokens).toBe(700);
    expect(parsedGen?.effort).toBe('medium');
    expect(parsedGen?.ttftMs).toBe(2500);
    expect(parsedGen?.latencyMs).toBe(4000);
    expect(parsedGen?.messageId).toBe('resp_agy_1');

    const stepBuf = new Uint8Array([
      ...encodeFieldBytes(1, encodeFieldVarint(1, 1_793_116_081)),
      ...encodeFieldBytes(12, encStr(genUuid)),
    ]);
    const stepMeta = parseAntigravityStepMetadata(stepBuf);
    expect(stepMeta.timestampMs).toBe(1_793_116_081_000);
    expect(stepMeta.uuids).toContain(genUuid);
    const agyEv = buildAntigravityEvent(parsedGen!, stepMeta.timestampMs!);
    expect(agyEv.agent).toBe('Antigravity');
    expect(normalizeModelName(agyEv.model)).toBe('gemini-4-neon');

    // 5. Pi JSONL parser & image model stays unpriced
    const pi = parsePiJsonlText(
      [
        JSON.stringify({ type: 'session', id: 'pi-sess-1', timestamp: '2026-09-22T11:44:29Z' }),
        JSON.stringify({ type: 'model_change', provider: 'custom-proxy', modelId: 'gemini-3.8-flash-high' }),
        JSON.stringify({ type: 'message', id: 'pi-m1', timestamp: '2026-09-22T11:45:23Z', message: { model: 'gemini-3.8-flash-high', stopReason: 'toolUse', usage: { input: 3000, output: 80, cacheRead: 0, cacheWrite: 0, reasoning: 60, cost: { total: 0 } } } }),
      ].join('\n'),
    );
    expect(pi.events).toHaveLength(1);
    expect(pi.events[0]?.agent).toBe('Pi');
    expect(pi.events[0]?.stopReason).toBe('tool_use');
    expect(pi.events[0]?.costUsd).toBeUndefined(); // 0 cost on proxy lets pricing.ts estimate
    expect(lookupModelPrice('gpt-image-2.5')).toBeNull();
  });

  it('parses all 6 domestic Coding CLIs and auto-detects uploaded files', () => {
    // 1. Qwen Code (modern JSONL + legacy JSON)
    const qwenJsonl = [
      JSON.stringify({
        uuid: 'qw-1',
        sessionId: 'qw-sess-1',
        timestamp: '2026-08-10T12:00:00Z',
        model: 'qwen3-coder-plus',
        usageMetadata: {
          promptTokenCount: 10000,
          cachedContentTokenCount: 7000,
          candidatesTokenCount: 600,
          thoughtsTokenCount: 250,
        },
      }),
    ].join('\n');
    const qwenRes = parseQwenCodeText(qwenJsonl);
    expect(qwenRes.events).toHaveLength(1);
    expect(qwenRes.events[0]?.agent).toBe('Qwen Code');
    expect(qwenRes.events[0]?.inputTokens).toBe(3000);
    expect(qwenRes.events[0]?.cacheReadTokens).toBe(7000);
    expect(qwenRes.events[0]?.outputTokens).toBe(600);
    expect(qwenRes.events[0]?.reasoningTokens).toBe(250);
    expect(parseUploadedFile('chat.jsonl', qwenJsonl).detectedFormat).toBe('qwen-jsonl');

    const qwenLegacy = JSON.stringify({
      sessionId: 'qw-legacy-1',
      startTime: '2026-08-11T10:00:00Z',
      messages: [
        {
          id: 'ql-1',
          timestamp: '2026-08-11T10:01:00Z',
          model: 'qwen3-coder',
          tokens: { input: 5000, cached: 4000, output: 300, thoughts: 50 },
        },
      ],
    });
    expect(parseUploadedFile('session-qwen.json', qwenLegacy).detectedFormat).toBe('qwen-json');

    // 2. Kimi CLI wire.jsonl (StatusUpdate snake_case + usage.record camelCase)
    const kimiWire = [
      JSON.stringify({ timestamp: 1786363200.5, message: { type: 'TurnBegin', payload: { model: 'kimi-k2.5' } } }),
      JSON.stringify({
        timestamp: 1786363210.25,
        message: {
          type: 'StatusUpdate',
          payload: {
            message_id: 'km-1',
            token_usage: { input_other: 1800, output: 420, input_cache_read: 9000, input_cache_creation: 300 },
          },
        },
      }),
      JSON.stringify({
        timestamp: '2026-08-10T12:05:00Z',
        type: 'usage.record',
        payload: {
          messageId: 'km-2',
          usage: { inputOther: 900, output: 150, inputCacheRead: 4000, inputCacheCreation: 0 },
        },
      }),
    ].join('\n');
    const kimiRes = parseKimiWireJsonlText(kimiWire, 'kimi-s1', { isSubagent: true });
    expect(kimiRes.events).toHaveLength(2);
    expect(kimiRes.events[0]?.model).toBe('kimi-k2.5');
    expect(kimiRes.events[0]?.inputTokens).toBe(1800);
    expect(kimiRes.events[0]?.cacheReadTokens).toBe(9000);
    expect(kimiRes.events[0]?.isSubagent).toBe(true);
    expect(parseUploadedFile('wire.jsonl', kimiWire).detectedFormat).toBe('kimi-jsonl');

    // 3. CodeBuddy CLI (streaming dedup + usage_update model_calls)
    const cbLog = [
      JSON.stringify({
        sessionId: 'cb-1',
        timestamp: '2026-08-12T08:00:00Z',
        message: { id: 'cb-m1', model: 'hunyuan-turbos', usage: { input_tokens: 1000, output_tokens: 10 } },
      }),
      JSON.stringify({
        sessionId: 'cb-1',
        timestamp: '2026-08-12T08:00:03Z',
        message: { id: 'cb-m1', model: 'hunyuan-turbos', stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 450, cache_read_input_tokens: 6000 } },
      }),
      JSON.stringify({
        type: 'usage_update',
        sessionId: 'cb-1',
        timestamp: '2026-08-12T08:01:00Z',
        model_calls: [
          {
            call_id: 'cb-c2',
            model: 'deepseek-v3.2',
            duration_ms: 2200,
            ttft_ms: 480,
            stop_reason: 'end_turn',
            usage: { input_tokens: 2400, output_tokens: 320 },
          },
        ],
      }),
    ].join('\n');
    const cbRes = parseCodeBuddyJsonlText(cbLog);
    expect(cbRes.events).toHaveLength(2);
    expect(cbRes.events[0]?.outputTokens).toBe(450);
    expect(cbRes.events[1]?.ttftMs).toBe(480);
    expect(parseUploadedFile('codebuddy-session.jsonl', cbLog).detectedFormat).toBe('codebuddy-jsonl');

    // 4. Qoder CLI (strict non-zero token filter)
    const qoderLog = [
      JSON.stringify({
        type: 'model.response.completed',
        timestamp: '2026-08-13T09:00:00Z',
        data: { model: 'qwen3-coder', input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      }),
      JSON.stringify({
        type: 'model.response.completed',
        timestamp: '2026-08-13T09:05:00Z',
        data: { response_id: 'qd-2', model: 'qwen3-coder', input_tokens: 3200, output_tokens: 510, cache_read_input_tokens: 8000 },
      }),
    ].join('\n');
    const qoderRes = parseQoderJsonlText(qoderLog);
    expect(qoderRes.events).toHaveLength(1);
    expect(qoderRes.zeroTokenEvents).toBe(1);
    expect(qoderRes.events[0]?.inputTokens).toBe(3200);
    expect(parseUploadedFile('seg-001.jsonl', qoderLog).detectedFormat).toBe('qoder-jsonl');

    // 5. Trae Agent trajectory JSON (llm_interactions preferred over agent_steps)
    const traeJson = JSON.stringify({
      task_id: 'trae-task-1',
      start_time: '2026-08-14T15:00:00Z',
      provider: 'volcengine',
      model: 'doubao-seed-code',
      llm_interactions: [
        {
          timestamp: '2026-08-14T15:00:10Z',
          response: {
            finish_reason: 'tool_calls',
            usage: { input_tokens: 4572, output_tokens: 149, cache_read_input_tokens: 2000, reasoning_tokens: 90 },
          },
        },
      ],
      agent_steps: [{ llm_usage: { input_tokens: 99999, output_tokens: 999 } }],
    });
    const traeRes = parseTraeAgentText(traeJson);
    expect(traeRes.events).toHaveLength(1);
    expect(traeRes.events[0]?.agent).toBe('Trae Agent');
    expect(traeRes.events[0]?.inputTokens).toBe(4572);
    expect(traeRes.events[0]?.stopReason).toBe('tool_use');
    expect(parseUploadedFile('trajectory_20260814.json', traeJson).detectedFormat).toBe('trae-json');

    // 6. DeepSeek Harness (dsh) session JSONL
    const dshLog = [
      JSON.stringify({ type: 'session/init', seq: 0, time: 1786719600000, data: { sessionId: 'dsh-s1', model: 'deepseek-reasoner' } }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 1,
        time: 1786719620000,
        data: {
          message: { role: 'assistant', id: 'dsh-m1' },
          usage: { inputTokens: 1420, outputTokens: 312, cacheReadTokens: 12800, cacheWriteTokens: 0, reasoningTokens: 420 },
        },
      }),
    ].join('\n');
    const dshRes = parseDeepSeekDshJsonlText(dshLog);
    expect(dshRes.events).toHaveLength(1);
    expect(dshRes.events[0]?.agent).toBe('DeepSeek Harness');
    expect(dshRes.events[0]?.model).toBe('deepseek-reasoner');
    expect(dshRes.events[0]?.cacheReadTokens).toBe(12800);
    expect(dshRes.events[0]?.reasoningTokens).toBe(420);
    expect(parseUploadedFile('session.v4.jsonl', dshLog).detectedFormat).toBe('deepseek-dsh-jsonl');

    // Vendor inference & Trae Agent CLI classification
    expect(inferVendorFromModel('minimax-m2.5')).toBe('MiniMax');
    expect(inferVendorFromModel('doubao-seed-code')).toBe('Volcengine');
    expect(inferVendorFromModel('hunyuan-turbos')).toBe('Tencent');
    const traeRep = snapshotToReport(eventsToSnapshot(traeRes.events, { year: 2026 }));
    expect(traeRep.badges.find((b) => b.id === 'client_cli_purist')?.progressLabelEn).toContain('100% CLI');
    expect(traeRep.badges.find((b) => b.id === 'client_ide_commander')?.progressLabelEn).toContain('0%');
  });

  it('scans local domestic CLI directories and reports zero-token Qoder diagnostics', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-wrapped-cn-'));
    try {
      const write = (rel: string, content: string) => {
        const full = path.join(tmpHome, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, 'utf8');
      };

      write(
        '.qwen/projects/demo/chats/c1.jsonl',
        JSON.stringify({
          uuid: 'q1',
          timestamp: '2026-09-01T10:00:00Z',
          model: 'qwen3-coder',
          usageMetadata: { promptTokenCount: 3000, cachedContentTokenCount: 1000, candidatesTokenCount: 200 },
        }),
      );
      write(
        '.kimi-code/sessions/ws1/s1/agents/sub1/wire.jsonl',
        JSON.stringify({
          timestamp: 1788256800,
          message: { type: 'StatusUpdate', payload: { model: 'kimi-k2.5', token_usage: { input_other: 1200, output: 300, input_cache_read: 5000 } } },
        }),
      );
      write(
        '.codebuddy/projects/demo/s1.jsonl',
        JSON.stringify({
          timestamp: '2026-09-01T11:00:00Z',
          message: { id: 'cb1', model: 'hunyuan-turbos', usage: { input_tokens: 1500, output_tokens: 250 } },
        }),
      );
      write(
        '.qoder/logs/sessions/qs1/segments/seg1.jsonl',
        JSON.stringify({
          type: 'model.response.completed',
          timestamp: '2026-09-01T11:30:00Z',
          data: { model: 'qwen3-coder', input_tokens: 0, output_tokens: 0 },
        }),
      );
      write(
        '.trae/trajectories/trajectory_20260901.json',
        JSON.stringify({
          start_time: '2026-09-01T12:00:00Z',
          model: 'doubao-seed-code',
          llm_interactions: [{ timestamp: '2026-09-01T12:00:05Z', response: { usage: { input_tokens: 2000, output: 400 } } }],
        }),
      );
      write(
        '.dsh/sessions/ws1/s1/session.v4.jsonl',
        JSON.stringify({
          type: 'assistant/message',
          seq: 1,
          time: 1788264000000,
          data: { model: 'deepseek-v3.2', usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 4000 } },
        }),
      );

      const scan = await scanLocalUsage({
        homeDir: tmpHome,
        sources: ['qwen-code', 'kimi-cli', 'codebuddy', 'qoder', 'trae-agent', 'deepseek-dsh'],
      });

      expect(scan.events).toHaveLength(5);
      const qoderDiag = scan.diagnostics.find((d) => d.source === 'qoder');
      expect(qoderDiag?.eventsFound).toBe(0);
      expect(qoderDiag?.error).toContain('zero-token');
      const kimiEv = scan.events.find((e) => e.source === 'kimi-cli');
      expect(kimiEv?.isSubagent).toBe(true);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});
