export type SourceId =
  | 'magpie'
  | 'antigravity'
  | 'pi'
  | 'claude-code'
  | 'codex'
  | 'gemini-cli'
  | 'qwen-code'
  | 'kimi-cli'
  | 'codebuddy'
  | 'qoder'
  | 'trae-agent'
  | 'deepseek-dsh'
  | 'opencode'
  | 'cline'
  | 'roo-code'
  | 'kilo-code'
  | 'aider'
  | 'cursor-csv'
  | 'csv'
  | 'manual';

export type StopReasonKind = 'tool_use' | 'end_turn' | 'max_tokens' | 'other';
export type ReasoningEffortLevel = 'low' | 'medium' | 'high' | 'xhigh';

export interface UsageEvent {
  timestamp: string; // ISO-8601
  source: SourceId;
  agent: string;
  provider?: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  latencyMs?: number;
  ttftMs?: number;
  status?: number;
  retriedSuccess?: boolean;
  costUsd?: number;
  sessionId?: string;
  messageId?: string;
  requestId?: string;
  stopReason?: StopReasonKind;
  isSubagent?: boolean;
  effort?: ReasoningEffortLevel;
  upBytes?: number;
  downBytes?: number;
}

export interface DailyBucket {
  tokens: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  requests: number;
  costUsd: number;
  cacheSavingsUsd: number;
  topModel?: string;
  topModelTokens?: number;
}

export interface ModelBucket {
  tokens: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  requests: number;
  failedRequests: number;
  costUsd: number;
  cacheSavingsUsd: number;
  pricedRequests: number;
  speedTokenSum: number;
  speedMsSum: number;
  ttftSumMs: number;
  ttftCount: number;
}

export interface SimpleBucket {
  tokens: number;
  requests: number;
  costUsd: number;
}

export interface TimeRecord {
  timestamp: string;
  date: string; // YYYY-MM-DD (local)
  hour: number;
  minute: number;
  minuteOfDay: number;
  model: string;
  tokens: number;
}

export interface MarathonRecord {
  durationMinutes: number;
  startIso: string;
  endIso: string;
  date: string;
  requests: number;
  tokens: number;
}

export interface HeaviestRequestRecord {
  timestamp: string;
  date: string;
  model: string;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export interface CallBoundary {
  timestamp: string;
  date: string;
  model: string;
  agent: string;
}

export interface SnapshotRecords {
  latestNight?: TimeRecord; // 00:00 - 04:59 (latest minute)
  earliestMorning?: TimeRecord; // 05:00 - 09:59 (earliest minute)
  lateNightDates: string[]; // unique YYYY-MM-DD with activity in 00:00 - 04:59
  longestMarathon?: MarathonRecord;
  heaviestRequest?: HeaviestRequestRecord;
  firstCall?: CallBoundary;
  lastCall?: CallBoundary;
  totalWaitMs: number;
  timedRequests: number;
  failedRequests: number;
  cancelledRequests?: number;
  rateLimited429: number;
  retriedSuccess: number;
}

export interface DeviceContribution {
  snapshotId: string;
  deviceLabel: string;
  exportedAt: string;
  tokens: number;
  requests: number;
  costUsd: number;
  sources: SourceId[];
}

export interface SessionStats {
  totalSessions: number;
  sessionedRequests: number;
  maxSessionTurns: number;
  maxSessionTokens: number;
  maxSessionDate?: string;
  maxSessionModel?: string;
}

export interface AgenticStats {
  toolCalls: number;
  endTurns: number;
  maxTokenTruncations: number;
  stopReasonRequests: number;
  subagentRequests: number;
  subagentTokens: number;
  effortCounts: {
    low: number;
    medium: number;
    high: number;
    xhigh: number;
  };
  upBytes: number;
  downBytes: number;
}

/**
 * Privacy-safe, additive multi-machine snapshot.
 * Contains zero prompt text, code, file paths, emails, IPs, or secrets.
 */
export interface WrappedSnapshot {
  schemaVersion: 1;
  snapshotId: string;
  year: number | 'all';
  deviceLabel: string;
  username?: string;
  exportedAt: string;
  sources: Partial<Record<SourceId, number>>;
  devices: DeviceContribution[];
  daily: Record<string, DailyBucket>;
  hourly: number[]; // length 24 (tokens)
  hourlyRequests: number[]; // length 24
  weekday: number[]; // length 7 (0=Sun..6=Sat, tokens)
  weekdayRequests: number[]; // length 7
  monthlyModels: Record<string, Record<string, number>>; // '01'..'12' -> model -> tokens
  models: Record<string, ModelBucket>;
  agents: Record<string, SimpleBucket>;
  providers: Record<string, SimpleBucket>;
  records: SnapshotRecords;
  sessions?: SessionStats;
  agentic?: AgenticStats;
}

export type RarityTierId =
  | 'singularity'
  | 'celestial'
  | 'mythic'
  | 's_plus'
  | 's'
  | 'a'
  | 'b'
  | 'spark';

export interface RarityTier {
  id: RarityTierId;
  code: string;
  labelEn: string;
  labelZh: string;
  accent: string;
}

export type PersonaId =
  | 'ten_billion_singularity'
  | 'five_billion_sovereign'
  | 'billion_titan'
  | 'cache_alchemist'
  | 'midnight_architect'
  | 'model_polyglot'
  | 'marathon_forger'
  | 'deep_thinker'
  | 'weekend_builder'
  | 'precision_craftsman';

export interface PersonaInfo {
  id: PersonaId;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  roastEn: string;
  roastZh: string;
  badgeCode: string;
}

export interface MonthlyPoint {
  month: number; // 1..12
  labelEn: string;
  labelZh: string;
  tokens: number;
  input: number;
  output: number;
  cacheRead: number;
  requests: number;
  costUsd: number;
  topModel?: string;
}

export interface HeatmapCell {
  date: string; // YYYY-MM-DD
  tokens: number;
  requests: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface RankedModel {
  name: string;
  tokens: number;
  share: number; // 0..1
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  requests: number;
  costUsd: number;
  avgTps: number | null;
  avgTtftMs: number | null;
  cacheHitRate: number;
}

export interface RankedBucket {
  name: string;
  tokens: number;
  share: number;
  requests: number;
  costUsd: number;
}

export interface QuarterEra {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  topModel: string;
  tokens: number;
  share: number;
}

export interface FunAnalogy {
  id: string;
  value: string;
  labelEn: string;
  labelZh: string;
}

export type BadgeRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type BadgeCategory = 'scale' | 'cult' | 'stack' | 'agentic' | 'efficiency' | 'rhythm';

export interface AchievementBadge {
  id: string;
  category: BadgeCategory;
  rarity: BadgeRarity;
  icon: string;
  titleEn: string;
  titleZh: string;
  descEn: string;
  descZh: string;
  roastEn: string;
  roastZh: string;
  unlocked: boolean;
  progress: number; // 0..1
  progressLabelEn: string;
  progressLabelZh: string;
  telemetryUnavailable?: boolean;
  telemetryHintEn?: string;
  telemetryHintZh?: string;
}

export interface TokenMilestone {
  id: string;
  threshold: number;
  labelEn: string;
  labelZh: string;
  date: string;
}

export interface HolidayCodingRecord {
  date: string;
  labelEn: string;
  labelZh: string;
  tokens: number;
}

export interface WrappedReport {
  snapshot: WrappedSnapshot;
  year: number | 'all';
  username: string;
  totals: {
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    reasoningTokens: number;
    requests: number;
    successfulRequests: number;
    failedRequests: number;
    cancelledRequests: number;
    successRate: number;
    activeDays: number;
    avgDailyTokens: number;
    avgContextTokens: number;
    ioRatio: number | null;
    cacheHitRate: number;
    estimatedCostUsd: number;
    cacheSavingsUsd: number;
    unpricedRequests: number;
    avgOutputTps: number | null;
    avgTtftMs: number | null;
    peakSpeedModel: { name: string; tps: number } | null;
    totalWaitHours: number;
    hasSpeedMetrics: boolean;
    hasReliabilityMetrics: boolean;
    distinctModels: number;
    distinctClients: number;
    topModelLoyalty: number; // 0..1
  };
  streaks: {
    longestDays: number;
    longestStart?: string;
    longestEnd?: string;
    currentDays: number;
    longestGapDays: number;
    longestGapStart?: string;
    longestGapEnd?: string;
    peakDay: {
      date: string;
      tokens: number;
      requests: number;
      topModel?: string;
    } | null;
  };
  rhythm: {
    peakHour: number;
    peakWeekday: number; // 0..6
    weekendShare: number; // 0..1
    lateNightShare: number; // 0..1 (00:00..04:59)
    lateNightDaysCount: number;
    hourly: number[];
    weekday: number[];
  };
  sessions: SessionStats & {
    avgTurnsPerSession: number;
    hasSessionMetrics: boolean;
  };
  agentic: AgenticStats & {
    hasToolMetrics: boolean;
    toolCallRate: number;
    hasSubagentMetrics: boolean;
    subagentShare: number;
    hasEffortMetrics: boolean;
    highEffortShare: number;
    hasTrafficMetrics: boolean;
    totalTrafficBytes: number;
  };
  milestones: TokenMilestone[];
  holidayDates: HolidayCodingRecord[];
  badges: AchievementBadge[];
  badgeSummary: {
    unlockedCount: number;
    totalCount: number;
    topUnlocked: AchievementBadge[];
  };
  monthly: MonthlyPoint[];
  heatmap: HeatmapCell[];
  topModels: RankedModel[];
  topAgents: RankedBucket[];
  topProviders: RankedBucket[];
  modelEvolution: QuarterEra[];
  records: SnapshotRecords;
  devices: DeviceContribution[];
  tier: RarityTier;
  persona: PersonaInfo;
  analogies: FunAnalogy[];
}

export interface MergeResult {
  snapshot: WrappedSnapshot;
  report: WrappedReport;
  mergedCount: number;
  skippedDuplicateIds: string[];
}

export interface ScanDiagnostics {
  source: SourceId;
  filesScanned: number;
  eventsFound: number;
  skippedLines: number;
  durationMs: number;
  error?: string;
}
