import type { ReasoningEffortLevel, UsageEvent } from '../types.js';

interface ProtoField {
  field: number;
  wire: number;
  varint?: number;
  bytes?: Uint8Array;
}

/**
 * Minimal zero-dependency protobuf wire-format decoder (sufficient for Antigravity
 * `gen_metadata` and `steps.metadata` blobs without external schemas).
 */
export function decodeProtoFields(buf: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = [];
  let i = 0;
  const len = buf.length;

  while (i < len) {
    let tag = 0;
    let shift = 0;
    let ok = false;
    while (i < len && shift <= 35) {
      const b = buf[i++]!;
      tag |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) {
        ok = true;
        break;
      }
      shift += 7;
    }
    if (!ok) break;

    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 0) break;

    if (wire === 0) {
      let val = 0n;
      let vShift = 0n;
      let vOk = false;
      while (i < len && vShift <= 70n) {
        const b = buf[i++]!;
        val |= BigInt(b & 0x7f) << vShift;
        if ((b & 0x80) === 0) {
          vOk = true;
          break;
        }
        vShift += 7n;
      }
      if (!vOk) break;
      fields.push({ field, wire, varint: Number(val) });
    } else if (wire === 1) {
      if (i + 8 > len) break;
      fields.push({ field, wire, bytes: buf.subarray(i, i + 8) });
      i += 8;
    } else if (wire === 2) {
      let blen = 0;
      let bShift = 0;
      let bOk = false;
      while (i < len && bShift <= 35) {
        const b = buf[i++]!;
        blen |= (b & 0x7f) << bShift;
        if ((b & 0x80) === 0) {
          bOk = true;
          break;
        }
        bShift += 7;
      }
      if (!bOk || blen < 0 || i + blen > len) break;
      fields.push({ field, wire, bytes: buf.subarray(i, i + blen) });
      i += blen;
    } else if (wire === 5) {
      if (i + 4 > len) break;
      fields.push({ field, wire, bytes: buf.subarray(i, i + 4) });
      i += 4;
    } else {
      break;
    }
  }

  return fields;
}

const UTF8 = new TextDecoder('utf-8', { fatal: false });

function isPrintableAscii(bytes: Uint8Array, maxLen = 128): boolean {
  if (bytes.length === 0 || bytes.length > maxLen) return false;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b < 32 || b >= 127) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array | undefined, maxLen = 128): string {
  if (!bytes || !isPrintableAscii(bytes, maxLen)) return '';
  return UTF8.decode(bytes);
}

function readDurationMs(bytes: Uint8Array | undefined): number | undefined {
  if (!bytes || bytes.length === 0) return undefined;
  const sub = decodeProtoFields(bytes);
  let sec = 0;
  let nanos = 0;
  for (const f of sub) {
    if (f.field === 1 && f.wire === 0 && typeof f.varint === 'number') sec = f.varint;
    else if (f.field === 2 && f.wire === 0 && typeof f.varint === 'number') nanos = f.varint;
  }
  const ms = Math.round(sec * 1000 + nanos / 1_000_000);
  return ms > 0 && ms < 3_600_000 ? ms : undefined;
}

function splitModelAndEffort(rawModel: string): { model: string; effort?: ReasoningEffortLevel } {
  const trimmed = rawModel.trim();
  const match = /^(.*):(minimal|low|medium|high|xhigh|max)$/i.exec(trimmed);
  if (!match) return { model: trimmed };
  const base = match[1]?.trim() || trimmed;
  const effRaw = match[2]!.toLowerCase();
  const effort: ReasoningEffortLevel =
    effRaw === 'minimal'
      ? 'low'
      : effRaw === 'max'
        ? 'xhigh'
        : (effRaw as ReasoningEffortLevel);
  return { model: base, effort };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extract timestamp (epoch ms) and associated generation UUID(s) from a row of
 * Antigravity's `steps.metadata` protobuf blob.
 */
export function parseAntigravityStepMetadata(buf: Uint8Array): {
  timestampMs?: number;
  uuids: string[];
} {
  const fields = decodeProtoFields(buf);
  let timestampMs: number | undefined;
  const uuids: string[] = [];

  for (const f of fields) {
    if (f.field === 1 && f.wire === 2 && f.bytes && !timestampMs) {
      const tf = decodeProtoFields(f.bytes);
      const sec = tf.find((x) => x.field === 1 && x.wire === 0)?.varint;
      const nanos = tf.find((x) => x.field === 2 && x.wire === 0)?.varint ?? 0;
      if (typeof sec === 'number' && sec > 1_600_000_000 && sec < 2_500_000_000) {
        timestampMs = Math.round(sec * 1000 + nanos / 1_000_000);
      }
    } else if (f.wire === 2 && f.bytes && f.bytes.length === 36) {
      const s = readAscii(f.bytes, 36);
      if (UUID_RE.test(s)) uuids.push(s);
    }
  }

  return { timestampMs, uuids };
}

export interface AntigravityParsedGen {
  genUuid?: string;
  sessionId?: string;
  messageId?: string;
  model: string;
  effort?: ReasoningEffortLevel;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  ttftMs?: number;
  latencyMs?: number;
}

/**
 * Parse one `gen_metadata.data` protobuf blob from an Antigravity SQLite conversation DB.
 * Field mapping verified bit-for-bit against Magpie gateway logs on matching `response_id`:
 * - top `f=4`: generation UUID linking to `steps.metadata`
 * - top `f=1` -> `f=4` (usage): `f=2` input, `f=3` output, `f=4` cacheWrite, `f=5` cacheRead,
 *   `f=9` reasoning, `f=7|11|12` response_id
 * - top `f=1` -> `f=19|28`: model name, `f=11`: TTFT duration, `f=12`: stream duration
 */
export function parseAntigravityGenMetadata(buf: Uint8Array): AntigravityParsedGen | null {
  const top = decodeProtoFields(buf);
  let genUuid: string | undefined;

  for (const f of top) {
    if (f.field === 4 && f.wire === 2 && f.bytes) {
      const s = readAscii(f.bytes, 64);
      if (s) genUuid = s;
    }
  }

  for (const f of top) {
    if (f.field !== 1 || f.wire !== 2 || !f.bytes) continue;
    const inner = decodeProtoFields(f.bytes);
    const usageField = inner.find((x) => x.field === 4 && x.wire === 2 && x.bytes);
    if (!usageField?.bytes) continue;

    let inputTokens = 0;
    let outputTokens = 0;
    let cacheWriteTokens = 0;
    let cacheReadTokens = 0;
    let reasoningTokens = 0;
    let messageId: string | undefined;

    for (const uf of decodeProtoFields(usageField.bytes)) {
      if (uf.wire === 0 && typeof uf.varint === 'number' && uf.varint >= 0) {
        if (uf.field === 2) inputTokens = uf.varint;
        else if (uf.field === 3) outputTokens = uf.varint;
        else if (uf.field === 4) cacheWriteTokens = uf.varint;
        else if (uf.field === 5) cacheReadTokens = uf.varint;
        else if (uf.field === 9) reasoningTokens = uf.varint;
      } else if (uf.wire === 2 && uf.bytes && (uf.field === 7 || uf.field === 11 || uf.field === 12)) {
        const s = readAscii(uf.bytes, 128);
        if (s && !messageId) messageId = s;
      }
    }

    const total = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens;
    if (total === 0) continue;

    let rawModel = '';
    let ttftMs: number | undefined;
    let streamMs: number | undefined;
    let trajectoryId: string | undefined;

    for (const inf of inner) {
      if (inf.field === 19 && inf.wire === 2 && !rawModel) {
        rawModel = readAscii(inf.bytes, 128);
      } else if (inf.field === 28 && inf.wire === 2 && !rawModel) {
        rawModel = readAscii(inf.bytes, 128);
      } else if (inf.field === 11 && inf.wire === 2) {
        ttftMs = readDurationMs(inf.bytes);
      } else if (inf.field === 12 && inf.wire === 2) {
        streamMs = readDurationMs(inf.bytes);
      } else if (inf.field === 20 && inf.wire === 2 && inf.bytes && !trajectoryId) {
        const kv = decodeProtoFields(inf.bytes);
        const k = readAscii(kv.find((x) => x.field === 1 && x.wire === 2)?.bytes, 64);
        if (k === 'trajectory_id') {
          const v = readAscii(kv.find((x) => x.field === 2 && x.wire === 2)?.bytes, 128);
          if (v) trajectoryId = v;
        }
      }
    }

    const { model, effort } = splitModelAndEffort(rawModel || 'unknown');
    const latencyMs =
      ttftMs !== undefined && streamMs !== undefined
        ? ttftMs + streamMs
        : ttftMs ?? streamMs;

    return {
      genUuid,
      sessionId: trajectoryId,
      messageId,
      model: model || 'unknown',
      effort,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      ttftMs,
      latencyMs,
    };
  }

  return null;
}

export function buildAntigravityEvent(
  parsed: AntigravityParsedGen,
  timestampMs: number,
  fallbackSessionId?: string,
): UsageEvent {
  return {
    timestamp: new Date(timestampMs).toISOString(),
    source: 'antigravity',
    agent: 'Antigravity',
    model: parsed.model,
    inputTokens: parsed.inputTokens,
    outputTokens: parsed.outputTokens,
    cacheReadTokens: parsed.cacheReadTokens,
    cacheWriteTokens: parsed.cacheWriteTokens,
    reasoningTokens: parsed.reasoningTokens,
    latencyMs: parsed.latencyMs,
    ttftMs: parsed.ttftMs,
    status: 200,
    sessionId: parsed.sessionId || fallbackSessionId,
    messageId: parsed.messageId,
    effort: parsed.effort,
  };
}
