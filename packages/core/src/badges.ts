import { inferVendorFromModel } from './pricing.js';
import type {
  AchievementBadge,
  AgenticStats,
  BadgeRarity,
  HolidayCodingRecord,
  RankedBucket,
  RankedModel,
  SessionStats,
  SnapshotRecords,
} from './types.js';

export interface BadgeEvalInput {
  totalTokens: number;
  requests: number;
  activeDays: number;
  cacheReadTokens: number;
  cacheHitRate: number;
  cacheSavingsUsd: number;
  reasoningTokens: number;
  distinctModels: number;
  distinctClients: number;
  devicesCount: number;
  longestStreakDays: number;
  weekendShare: number;
  lateNightDaysCount: number;
  peakSpeedTps: number | null;
  hasSpeedMetrics: boolean;
  hasReliabilityMetrics: boolean;
  topModels: RankedModel[];
  topAgents: RankedBucket[];
  records: SnapshotRecords;
  sessions: SessionStats & { hasSessionMetrics: boolean };
  agentic: AgenticStats & {
    hasToolMetrics: boolean;
    hasSubagentMetrics: boolean;
    hasEffortMetrics: boolean;
  };
  holidayDates: HolidayCodingRecord[];
}

const RARITY_WEIGHT: Record<BadgeRarity, number> = {
  legendary: 4,
  epic: 3,
  rare: 2,
  common: 1,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function fmtShort(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function isCliClient(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n.includes('claude code') ||
    n.includes('codex cli') ||
    n.includes('gemini cli') ||
    n.includes('qwen code') ||
    n.includes('kimi cli') ||
    n.includes('codebuddy cli') ||
    n.includes('qoder cli') ||
    n.includes('trae agent') ||
    n.includes('trae cli') ||
    n.includes('deepseek harness') ||
    n.includes('opencode') ||
    n.includes('aider') ||
    n === 'pi' ||
    n === 'curl'
  );
}

function isIdeOrDesktopClient(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n.includes('antigravity') ||
    n.includes('cursor') ||
    n.includes('windsurf') ||
    n.includes('codex desktop') ||
    n.includes('codex ide') ||
    n.includes('cline') ||
    n.includes('roo code') ||
    n.includes('kilo code') ||
    n.includes('claude desktop') ||
    n.includes('cherry studio') ||
    (n.includes('trae') && !n.includes('agent') && !n.includes('cli')) ||
    n.includes('continue')
  );
}

export function evaluateBadges(input: BadgeEvalInput): {
  badges: AchievementBadge[];
  unlockedCount: number;
  totalCount: number;
  topUnlocked: AchievementBadge[];
} {
  // Compute model-family vendor shares (accurate even behind relays / gateways)
  const vendorTokens: Record<string, number> = {};
  let modelTotalTokens = 0;
  for (const m of input.topModels) {
    const v = inferVendorFromModel(m.name);
    vendorTokens[v] = (vendorTokens[v] ?? 0) + m.tokens;
    modelTotalTokens += m.tokens;
  }
  const denomModelTokens = Math.max(1, modelTotalTokens);
  const anthropicTokens = vendorTokens['Anthropic'] ?? 0;
  const openaiTokens = vendorTokens['OpenAI'] ?? 0;
  const googleTokens = vendorTokens['Google'] ?? 0;
  const cnOpenTokens =
    (vendorTokens['DeepSeek'] ?? 0) +
    (vendorTokens['Alibaba Qwen'] ?? 0) +
    (vendorTokens['Moonshot'] ?? 0) +
    (vendorTokens['Zhipu'] ?? 0) +
    (vendorTokens['MiniMax'] ?? 0) +
    (vendorTokens['Volcengine'] ?? 0) +
    (vendorTokens['Tencent'] ?? 0);

  const anthropicShare = anthropicTokens / denomModelTokens;
  const openaiShare = openaiTokens / denomModelTokens;
  const googleShare = googleTokens / denomModelTokens;
  const cnOpenShare = cnOpenTokens / denomModelTokens;

  const bigThreeOver5M =
    (anthropicTokens >= 5_000_000 ? 1 : 0) +
    (openaiTokens >= 5_000_000 ? 1 : 0) +
    (googleTokens >= 5_000_000 ? 1 : 0);
  const vendorsOver10Pct = Object.entries(vendorTokens).filter(
    ([k, t]) => k !== 'Other' && t / denomModelTokens >= 0.1,
  ).length;

  // Client style shares (CLI vs IDE/Desktop)
  let cliReqs = 0;
  let ideReqs = 0;
  let knownClientReqs = 0;
  for (const a of input.topAgents) {
    knownClientReqs += a.requests;
    if (isCliClient(a.name)) cliReqs += a.requests;
    if (isIdeOrDesktopClient(a.name)) ideReqs += a.requests;
  }
  const clientDenom = Math.max(1, knownClientReqs);
  const cliShare = cliReqs / clientDenom;
  const ideShare = ideReqs / clientDenom;

  const highEffortCount =
    input.agentic.effortCounts.high + input.agentic.effortCounts.xhigh;
  const marathonMin = input.records.longestMarathon?.durationMinutes ?? 0;
  const heaviestTokens = input.records.heaviestRequest?.tokens ?? 0;
  const resilientEvents = input.records.rateLimited429 + input.records.retriedSuccess;
  const earliestMin = input.records.earliestMorning?.minuteOfDay;
  const dawnUnlocked = earliestMin !== undefined && earliestMin >= 300 && earliestMin <= 450; // 05:00 - 07:30

  const badges: AchievementBadge[] = [
    // =========================================================================
    // 1. SCALE & MILESTONES (5)
    // =========================================================================
    {
      id: 'first_spark',
      category: 'scale',
      rarity: 'common',
      icon: 'flame',
      titleEn: 'First Ignition',
      titleZh: '算力初燃',
      descEn: 'Burn at least 1M total tokens',
      descZh: '累计消耗达到 1M Tokens',
      roastEn: 'The first million is always a gateway drug.',
      roastZh: '第一个百万 Token，从此走上不归路。',
      unlocked: input.totalTokens >= 1_000_000,
      progress: clamp01(input.totalTokens / 1_000_000),
      progressLabelEn: `${fmtShort(input.totalTokens)} / 1M`,
      progressLabelZh: `${fmtShort(input.totalTokens)} / 1M`,
    },
    {
      id: 'centurion',
      category: 'scale',
      rarity: 'rare',
      icon: 'zap',
      titleEn: 'Centurion',
      titleZh: '亿级先驱',
      descEn: 'Reach 100M total tokens in a year',
      descZh: '累计消耗突破 1 亿 Tokens',
      roastEn: 'Officially out-reading an entire public library.',
      roastZh: '正式迈入破亿俱乐部，算力已经肉眼可见地发烫。',
      unlocked: input.totalTokens >= 100_000_000,
      progress: clamp01(input.totalTokens / 100_000_000),
      progressLabelEn: `${fmtShort(input.totalTokens)} / 100M`,
      progressLabelZh: `${fmtShort(input.totalTokens)} / 100M`,
    },
    {
      id: 'billion_club',
      category: 'scale',
      rarity: 'epic',
      icon: 'crown',
      titleEn: 'Billion Club',
      titleZh: '十亿俱乐部',
      descEn: 'Cross the 1B (1 Billion) token milestone',
      descZh: '累计消耗突破 10 亿 (1B) Tokens',
      roastEn: 'You kept a dedicated GPU rack warm all year.',
      roastZh: '单枪匹马养活一整排 GPU 机柜的男人/女人。',
      unlocked: input.totalTokens >= 1_000_000_000,
      progress: clamp01(input.totalTokens / 1_000_000_000),
      progressLabelEn: `${fmtShort(input.totalTokens)} / 1B`,
      progressLabelZh: `${fmtShort(input.totalTokens)} / 1B`,
    },
    {
      id: 'five_billion_club',
      category: 'scale',
      rarity: 'legendary',
      icon: 'orbit',
      titleEn: '5B Compute Sovereign',
      titleZh: '五十亿算力领主',
      descEn: 'Surpass 5B (5 Billion) total tokens',
      descZh: '累计消耗突破 50 亿 (5B) Tokens',
      roastEn: 'Data centers check your schedule before maintenance.',
      roastZh: '数据中心做停机维护前都要先看你的日历。',
      unlocked: input.totalTokens >= 5_000_000_000,
      progress: clamp01(input.totalTokens / 5_000_000_000),
      progressLabelEn: `${fmtShort(input.totalTokens)} / 5B`,
      progressLabelZh: `${fmtShort(input.totalTokens)} / 5B`,
    },
    {
      id: 'ten_billion_club',
      category: 'scale',
      rarity: 'legendary',
      icon: 'sparkles',
      titleEn: '10B Singularity Lord',
      titleZh: '百亿奇点主宰',
      descEn: 'Transcend 10B (10 Billion) total tokens',
      descZh: '累计消耗突破 100 亿 (10B) Tokens',
      roastEn: 'Not a developer anymore — you are a sovereign compute nation.',
      roastZh: '你已经不是个人开发者了，你是一个独立算力邦国。',
      unlocked: input.totalTokens >= 10_000_000_000,
      progress: clamp01(input.totalTokens / 10_000_000_000),
      progressLabelEn: `${fmtShort(input.totalTokens)} / 10B`,
      progressLabelZh: `${fmtShort(input.totalTokens)} / 10B`,
    },

    // =========================================================================
    // 2. VENDOR & CLIENT CULTS — FUNNY TITLES (7)
    // =========================================================================
    {
      id: 'cult_anthropic',
      category: 'cult',
      rarity: 'rare',
      icon: 'heart',
      titleEn: 'Anthropic Faithful',
      titleZh: 'A 厂忠实信徒',
      descEn: 'Claude family ≥ 50% of tokens (min 5M)',
      descZh: 'Claude 系列模型占比 ≥ 50%（且 ≥ 5M）',
      roastEn: 'Claude lives rent-free in your terminal, queue or no queue.',
      roastZh: '满脑子都是 Claude，哪怕排队也要等克老哥。',
      unlocked: anthropicShare >= 0.5 && anthropicTokens >= 5_000_000,
      progress: clamp01(
        Math.min(anthropicShare / 0.5, anthropicTokens / 5_000_000),
      ),
      progressLabelEn: `${Math.round(anthropicShare * 100)}% (${fmtShort(anthropicTokens)})`,
      progressLabelZh: `占比 ${Math.round(anthropicShare * 100)}% (${fmtShort(anthropicTokens)})`,
    },
    {
      id: 'cult_openai',
      category: 'cult',
      rarity: 'rare',
      icon: 'compass',
      titleEn: 'OpenAI Devotee',
      titleZh: 'OAI 忠实信徒',
      descEn: 'OpenAI / GPT / Codex ≥ 50% of tokens (min 5M)',
      descZh: 'GPT / Codex 系列占比 ≥ 50%（且 ≥ 5M）',
      roastEn: 'Sam ships it, you prompt it — pure OpenAI devotion.',
      roastZh: '奥特曼发什么你用什么，纯血 OpenAI 铁杆粉。',
      unlocked: openaiShare >= 0.5 && openaiTokens >= 5_000_000,
      progress: clamp01(Math.min(openaiShare / 0.5, openaiTokens / 5_000_000)),
      progressLabelEn: `${Math.round(openaiShare * 100)}% (${fmtShort(openaiTokens)})`,
      progressLabelZh: `占比 ${Math.round(openaiShare * 100)}% (${fmtShort(openaiTokens)})`,
    },
    {
      id: 'cult_google',
      category: 'cult',
      rarity: 'rare',
      icon: 'gem',
      titleEn: 'Gemini Believer',
      titleZh: 'G 厂嫡系传人',
      descEn: 'Gemini family ≥ 50% of tokens (min 5M)',
      descZh: 'Gemini 系列占比 ≥ 50%（且 ≥ 5M）',
      roastEn: 'Feeding million-token contexts straight into Google TPUs.',
      roastZh: '百万上下文喂到饱，谷歌 TPU 的忠实衣食父母。',
      unlocked: googleShare >= 0.5 && googleTokens >= 5_000_000,
      progress: clamp01(Math.min(googleShare / 0.5, googleTokens / 5_000_000)),
      progressLabelEn: `${Math.round(googleShare * 100)}% (${fmtShort(googleTokens)})`,
      progressLabelZh: `占比 ${Math.round(googleShare * 100)}% (${fmtShort(googleTokens)})`,
    },
    {
      id: 'cult_cn_open',
      category: 'cult',
      rarity: 'rare',
      icon: 'sunrise',
      titleEn: 'Open-Weight Vanguard',
      titleZh: '国产算力之光',
      descEn: 'DeepSeek / Qwen / Kimi / GLM ≥ 10M tokens or ≥ 35% share',
      descZh: 'DeepSeek / Qwen / Kimi / GLM 累计 ≥ 10M 或占比 ≥ 35%',
      roastEn: 'DeepSeek, Qwen, Kimi & GLM — max value, zero compromise.',
      roastZh: '鲸鱼千问月之暗面，性价比与极客情怀全都要。',
      unlocked: cnOpenTokens >= 10_000_000 || (cnOpenShare >= 0.35 && cnOpenTokens >= 1_000_000),
      progress: clamp01(Math.max(cnOpenTokens / 10_000_000, cnOpenShare / 0.35)),
      progressLabelEn: `${fmtShort(cnOpenTokens)} (${Math.round(cnOpenShare * 100)}%)`,
      progressLabelZh: `${fmtShort(cnOpenTokens)} (${Math.round(cnOpenShare * 100)}%)`,
    },
    {
      id: 'vendor_diplomat',
      category: 'cult',
      rarity: 'epic',
      icon: 'scale',
      titleEn: 'Multi-Vendor Diplomat',
      titleZh: '三厂端水大师',
      descEn: 'Anthropic, OpenAI & Google each ≥ 5M, or 3+ vendors ≥ 10%',
      descZh: 'A/O/G 三大厂各 ≥ 5M，或 ≥ 3 家主流厂商各占 ≥ 10%',
      roastEn: 'Balanced diplomacy — never putting all prompts in one basket.',
      roastZh: 'A/O/G 雨露均沾，绝不把鸡蛋放进一个模型篮子。',
      unlocked: bigThreeOver5M >= 3 || vendorsOver10Pct >= 3,
      progress: clamp01(Math.max(bigThreeOver5M / 3, vendorsOver10Pct / 3)),
      progressLabelEn: `${Math.max(bigThreeOver5M, vendorsOver10Pct)} / 3 vendors`,
      progressLabelZh: `${Math.max(bigThreeOver5M, vendorsOver10Pct)} / 3 家厂商`,
    },
    {
      id: 'client_cli_purist',
      category: 'cult',
      rarity: 'rare',
      icon: 'terminal',
      titleEn: 'Terminal Purist',
      titleZh: '黑框原住民',
      descEn: 'CLI agents ≥ 70% of requests (min 100 calls)',
      descZh: 'CLI 类客户端请求占比 ≥ 70%（且 ≥ 100 次）',
      roastEn: 'Mouse untouched — monospace terminals are your natural habitat.',
      roastZh: '能敲命令绝不动鼠标，黑框白字才是终极浪漫。',
      unlocked: cliShare >= 0.7 && cliReqs >= 100,
      progress: clamp01(Math.min(cliShare / 0.7, cliReqs / 100)),
      progressLabelEn: `${Math.round(cliShare * 100)}% CLI (${cliReqs} reqs)`,
      progressLabelZh: `CLI 占比 ${Math.round(cliShare * 100)}% (${cliReqs} 次)`,
    },
    {
      id: 'client_ide_commander',
      category: 'cult',
      rarity: 'rare',
      icon: 'monitor',
      titleEn: 'IDE Cockpit Ace',
      titleZh: 'IDE 驾驶舱长',
      descEn: 'IDE / Desktop AI clients ≥ 60% of requests (min 100 calls)',
      descZh: 'IDE / 桌面客户端请求占比 ≥ 60%（且 ≥ 100 次）',
      roastEn: 'Hands off the wheel — letting AI autopilot fly your repo.',
      roastZh: '告别传统手写，把代码库交给 AI 驾驶舱自动驾驶。',
      unlocked: ideShare >= 0.6 && ideReqs >= 100,
      progress: clamp01(Math.min(ideShare / 0.6, ideReqs / 100)),
      progressLabelEn: `${Math.round(ideShare * 100)}% IDE (${ideReqs} reqs)`,
      progressLabelZh: `IDE 占比 ${Math.round(ideShare * 100)}% (${ideReqs} 次)`,
    },

    // =========================================================================
    // 3. STACK & MODELS (3)
    // =========================================================================
    {
      id: 'multi_client',
      category: 'stack',
      rarity: 'common',
      icon: 'layers',
      titleEn: 'Multi-Client Runner',
      titleZh: '多端游侠',
      descEn: 'Use at least 2 different AI clients / agents',
      descZh: '使用过 ≥ 2 个不同的 AI 客户端',
      roastEn: 'Terminal for refactors, IDE for flow — dual-wielding unlocked.',
      roastZh: '终端重构、IDE 写功能，左右互搏玩得明明白白。',
      unlocked: input.distinctClients >= 2,
      progress: clamp01(input.distinctClients / 2),
      progressLabelEn: `${input.distinctClients} / 2 clients`,
      progressLabelZh: `${input.distinctClients} / 2 个客户端`,
    },
    {
      id: 'multi_device',
      category: 'stack',
      rarity: 'common',
      icon: 'laptop',
      titleEn: 'Multi-Rig Architect',
      titleZh: '跨机同步侠',
      descEn: 'Merge AI usage across 2+ machines',
      descZh: '合并 ≥ 2 台设备的年度数据',
      roastEn: 'Work Mac by day, home rig by night — shipping never pauses.',
      roastZh: '白天公司本、晚上家里台式机，算力无缝接力。',
      unlocked: input.devicesCount >= 2,
      progress: clamp01(input.devicesCount / 2),
      progressLabelEn: `${input.devicesCount} / 2 devices`,
      progressLabelZh: `${input.devicesCount} / 2 台设备`,
    },
    {
      id: 'model_polyglot',
      category: 'stack',
      rarity: 'epic',
      icon: 'cpu',
      titleEn: 'Model Polyglot',
      titleZh: '模型神农',
      descEn: 'Test-drive 8+ distinct AI models in a year',
      descZh: '一年内实测 ≥ 8 个不同模型',
      roastEn: 'Every frontier release hits your terminal on Day 1.',
      roastZh: '铁打的开发者，流水的 SOTA，新模型首发必尝鲜。',
      unlocked: input.distinctModels >= 8,
      progress: clamp01(input.distinctModels / 8),
      progressLabelEn: `${input.distinctModels} / 8 models`,
      progressLabelZh: `${input.distinctModels} / 8 个模型`,
    },

    // =========================================================================
    // 4. AGENTIC & SESSION DEPTH (5)
    // =========================================================================
    {
      id: 'marathon_session',
      category: 'agentic',
      rarity: 'common',
      icon: 'messages',
      titleEn: 'Deep Diver',
      titleZh: '长对话深潜',
      descEn: 'Push a single session past 20 turns',
      descZh: '单次会话连续对话突破 20 轮',
      roastEn: 'Context window stretched like an accordion, and still going.',
      roastZh: '一个会话能聊出一部连续剧，不解决绝不开新窗口。',
      unlocked: input.sessions.maxSessionTurns >= 20,
      progress: clamp01(input.sessions.maxSessionTurns / 20),
      progressLabelEn: `${input.sessions.maxSessionTurns} / 20 turns`,
      progressLabelZh: `${input.sessions.maxSessionTurns} / 20 轮`,
      telemetryUnavailable: !input.sessions.hasSessionMetrics,
      telemetryHintEn: 'Requires session ID logs',
      telemetryHintZh: '需包含会话 ID 的日志',
    },
    {
      id: 'tool_commander',
      category: 'agentic',
      rarity: 'rare',
      icon: 'wrench',
      titleEn: 'Tool Commander',
      titleZh: '工具人指挥官',
      descEn: 'Trigger 200+ agent tool calls',
      descZh: '累计触发 ≥ 200 次 Agent 工具调用',
      roastEn: 'Chatbots talk; your agents run bash, grep, edit, and ship.',
      roastZh: '别人拿 AI 聊天，你的 AI 全程在帮你敲命令改代码。',
      unlocked: input.agentic.toolCalls >= 200,
      progress: clamp01(input.agentic.toolCalls / 200),
      progressLabelEn: `${input.agentic.toolCalls} / 200 tool calls`,
      progressLabelZh: `${input.agentic.toolCalls} / 200 次工具调用`,
      telemetryUnavailable: !input.agentic.hasToolMetrics,
      telemetryHintEn: 'Needs Magpie or Claude Code stop_reason logs',
      telemetryHintZh: '需 Magpie 或 Claude Code 日志支持',
    },
    {
      id: 'swarm_leader',
      category: 'agentic',
      rarity: 'epic',
      icon: 'bot',
      titleEn: 'Swarm Leader',
      titleZh: '分身有术',
      descEn: 'Dispatch 50+ subagent calls',
      descZh: '累计召唤 ≥ 50 次 Subagent 子代理',
      roastEn: 'One agent wasn’t enough — you hired an entire AI squad.',
      roastZh: '一个 AI 不够干，直接拉起一支子代理编队并行开工。',
      unlocked: input.agentic.subagentRequests >= 50,
      progress: clamp01(input.agentic.subagentRequests / 50),
      progressLabelEn: `${input.agentic.subagentRequests} / 50 subagents`,
      progressLabelZh: `${input.agentic.subagentRequests} / 50 次子代理`,
      telemetryUnavailable: !input.agentic.hasSubagentMetrics,
      telemetryHintEn: 'Needs Magpie or Claude Code subagent logs',
      telemetryHintZh: '需 Magpie 或 Claude Code 子代理日志',
    },
    {
      id: 'deep_oracle',
      category: 'agentic',
      rarity: 'epic',
      icon: 'brain',
      titleEn: 'Deep Oracle',
      titleZh: '三思而后行',
      descEn: 'Burn ≥ 1M reasoning tokens or 200+ high/xhigh effort calls',
      descZh: '累计思考 Token ≥ 1M，或开启 high/xhigh 推理 ≥ 200 次',
      roastEn: 'Letting models meditate deeply before writing a single line.',
      roastZh: '遇事不决拉满思考深度，主打一个谋定而后动。',
      unlocked: input.reasoningTokens >= 1_000_000 || highEffortCount >= 200,
      progress: clamp01(
        Math.max(input.reasoningTokens / 1_000_000, highEffortCount / 200),
      ),
      progressLabelEn:
        highEffortCount > 0
          ? `${fmtShort(input.reasoningTokens)} / 1M · ${highEffortCount} high`
          : `${fmtShort(input.reasoningTokens)} / 1M`,
      progressLabelZh:
        highEffortCount > 0
          ? `${fmtShort(input.reasoningTokens)} / 1M · 高档 ${highEffortCount} 次`
          : `${fmtShort(input.reasoningTokens)} / 1M`,
    },
    {
      id: 'heavy_hitter',
      category: 'agentic',
      rarity: 'epic',
      icon: 'anvil',
      titleEn: 'Heavy Hitter',
      titleZh: '重炮轰鸣',
      descEn: 'Fire a single request exceeding 200K tokens',
      descZh: '单次请求吞吐突破 200K Tokens',
      roastEn: 'Dropped half the monorepo into one prompt without blinking.',
      roastZh: '一把把半个代码库糊进上下文，气势拉满。',
      unlocked: heaviestTokens >= 200_000,
      progress: clamp01(heaviestTokens / 200_000),
      progressLabelEn: `${fmtShort(heaviestTokens)} / 200K`,
      progressLabelZh: `${fmtShort(heaviestTokens)} / 200K`,
    },

    // =========================================================================
    // 5. EFFICIENCY & SPEED (4)
    // =========================================================================
    {
      id: 'cache_master',
      category: 'efficiency',
      rarity: 'rare',
      icon: 'database',
      titleEn: 'Cache Whisperer',
      titleZh: '缓存大师',
      descEn: 'Hit ≥ 75% cache hit rate (min 10M cached reads)',
      descZh: '综合缓存命中率 ≥ 75%（且缓存读取 ≥ 10M）',
      roastEn: 'API billing engineers are studying your cache hit ratio.',
      roastZh: '把 Prompt Cache 玩出花，厂商财务看了直呼内行。',
      unlocked: input.cacheHitRate >= 0.75 && input.cacheReadTokens >= 10_000_000,
      progress: clamp01(
        Math.min(input.cacheHitRate / 0.75, input.cacheReadTokens / 10_000_000),
      ),
      progressLabelEn: `${(input.cacheHitRate * 100).toFixed(1)}% / 75%`,
      progressLabelZh: `命中 ${(input.cacheHitRate * 100).toFixed(1)}% / 75%`,
    },
    {
      id: 'cost_saver',
      category: 'efficiency',
      rarity: 'epic',
      icon: 'piggy',
      titleEn: 'Rebate Tycoon',
      titleZh: '羊毛大亨',
      descEn: 'Save at least $100 via Prompt Cache',
      descZh: '靠 Prompt Cache 累计省下 ≥ $100',
      roastEn: 'Saved enough in cache rebates to fund a coffee addiction.',
      roastZh: '省出来的钱够请整个项目组喝一个月精品咖啡。',
      unlocked: input.cacheSavingsUsd >= 100,
      progress: clamp01(input.cacheSavingsUsd / 100),
      progressLabelEn: `$${Math.round(input.cacheSavingsUsd)} / $100`,
      progressLabelZh: `已省 $${Math.round(input.cacheSavingsUsd)} / $100`,
    },
    {
      id: 'speed_demon',
      category: 'efficiency',
      rarity: 'epic',
      icon: 'gauge',
      titleEn: 'Speed Demon',
      titleZh: '光速输出',
      descEn: 'Hit ≥ 150 tok/s average speed on any model',
      descZh: '任一模型平均输出速度突破 150 tok/s',
      roastEn: 'Text streaming faster than human eyeballs can parse.',
      roastZh: '字出得比眼睛看得还快，丝滑到飞起。',
      unlocked: (input.peakSpeedTps ?? 0) >= 150,
      progress: clamp01((input.peakSpeedTps ?? 0) / 150),
      progressLabelEn: `${Math.round(input.peakSpeedTps ?? 0)} / 150 tok/s`,
      progressLabelZh: `${Math.round(input.peakSpeedTps ?? 0)} / 150 tok/s`,
      telemetryUnavailable: !input.hasSpeedMetrics,
      telemetryHintEn: 'Needs Magpie gateway timing logs',
      telemetryHintZh: '需 Magpie 网关测速日志',
    },
    {
      id: 'limit_breaker',
      category: 'efficiency',
      rarity: 'rare',
      icon: 'scissors',
      titleEn: 'Context Breaker',
      titleZh: '破壁人',
      descEn: 'Hit max_tokens output cap at least 5 times',
      descZh: '把模型说到触发 max_tokens 截断 ≥ 5 次',
      roastEn: 'So ambitious even the model output limit tapped out.',
      roastZh: '单次需求太宏大，硬生生把模型说到被字数上限掐断。',
      unlocked: input.agentic.maxTokenTruncations >= 5,
      progress: clamp01(input.agentic.maxTokenTruncations / 5),
      progressLabelEn: `${input.agentic.maxTokenTruncations} / 5 caps`,
      progressLabelZh: `${input.agentic.maxTokenTruncations} / 5 次截断`,
      telemetryUnavailable: !input.agentic.hasToolMetrics,
      telemetryHintEn: 'Needs Magpie or Claude Code stop_reason logs',
      telemetryHintZh: '需 Magpie 或 Claude Code 结束原因日志',
    },

    // =========================================================================
    // 6. BIO-CLOCK, GRIND & RESILIENCE (8)
    // =========================================================================
    {
      id: 'dawn_breaker',
      category: 'rhythm',
      rarity: 'common',
      icon: 'sun',
      titleEn: 'Dawn Breaker',
      titleZh: '晨曦开工',
      descEn: 'Start an AI coding session between 05:00 and 07:30',
      descZh: '曾在清晨 05:00–07:30 启动过 AI 编码',
      roastEn: 'The early bird catches the cleanest diff.',
      roastZh: '太阳还没完全升起，你和 AI 已经提交了第一个 Commit。',
      unlocked: dawnUnlocked,
      progress: dawnUnlocked ? 1 : 0,
      progressLabelEn: dawnUnlocked ? 'Unlocked' : '05:00–07:30',
      progressLabelZh: dawnUnlocked ? '已达成' : '05:00–07:30',
    },
    {
      id: 'weekend_hacker',
      category: 'rhythm',
      rarity: 'common',
      icon: 'rocket',
      titleEn: 'Weekend Hacker',
      titleZh: '周末黑客',
      descEn: 'Weekend token share ≥ 25% (min 10 active days)',
      descZh: '周末算力占比 ≥ 25%（且总活跃 ≥ 10 天）',
      roastEn: 'Side projects thrive on your Saturday and Sunday energy.',
      roastZh: '别人的周末在躺平，你的周末在和 AI 疯狂造轮子。',
      unlocked: input.weekendShare >= 0.25 && input.activeDays >= 10,
      progress: clamp01(Math.min(input.weekendShare / 0.25, input.activeDays / 10)),
      progressLabelEn: `${Math.round(input.weekendShare * 100)}% / 25%`,
      progressLabelZh: `周末占比 ${Math.round(input.weekendShare * 100)}% / 25%`,
    },
    {
      id: 'night_owl',
      category: 'rhythm',
      rarity: 'rare',
      icon: 'moon',
      titleEn: 'Midnight Owl',
      titleZh: '凌晨守夜人',
      descEn: 'Code past midnight (00:00–04:59) on 10+ nights',
      descZh: '累计 ≥ 10 个凌晨（00:00–04:59）与 AI 并肩作战',
      roastEn: 'When the city sleeps, your terminal glows brightest.',
      roastZh: '凌晨三点的报错不可怕，可怕的是只有 AI 陪你醒着。',
      unlocked: input.lateNightDaysCount >= 10,
      progress: clamp01(input.lateNightDaysCount / 10),
      progressLabelEn: `${input.lateNightDaysCount} / 10 nights`,
      progressLabelZh: `${input.lateNightDaysCount} / 10 个凌晨`,
    },
    {
      id: 'streak_14',
      category: 'rhythm',
      rarity: 'rare',
      icon: 'calendar',
      titleEn: 'Fortnight Streak',
      titleZh: '半月连击',
      descEn: 'Maintain a 14+ day continuous AI coding streak',
      descZh: '最长连续打卡达到 14 天',
      roastEn: 'Two uninterrupted weeks of shipping side-by-side with AI.',
      roastZh: '连续半个月天天点亮星图，稳定得像定时任务。',
      unlocked: input.longestStreakDays >= 14,
      progress: clamp01(input.longestStreakDays / 14),
      progressLabelEn: `${input.longestStreakDays} / 14 days`,
      progressLabelZh: `${input.longestStreakDays} / 14 天`,
    },
    {
      id: 'flow_marathon',
      category: 'rhythm',
      rarity: 'epic',
      icon: 'clock',
      titleEn: 'Hyperflow Runner',
      titleZh: '心流马拉松',
      descEn: 'Sustain a single continuous flow session ≥ 4 hours',
      descZh: '单次连续心流突破 4 小时（240 分钟）',
      roastEn: 'Hours dissolved into commits — remember to hydrate.',
      roastZh: '一进心流就是四小时起步，两次 Tool Call 间记得喝水。',
      unlocked: marathonMin >= 240,
      progress: clamp01(marathonMin / 240),
      progressLabelEn: `${(marathonMin / 60).toFixed(1)}h / 4h`,
      progressLabelZh: `${(marathonMin / 60).toFixed(1)} / 4 小时`,
    },
    {
      id: 'holiday_coder',
      category: 'rhythm',
      rarity: 'epic',
      icon: 'gift',
      titleEn: 'Holiday Builder',
      titleZh: '节日不打烊',
      descEn: 'Ship code on a major holiday (New Year, CNY, Labor, National, Xmas)',
      descZh: '在元旦/除夕春节/五一/国庆/圣诞等节假日依然开工',
      roastEn: 'Fireworks outside, green tests inside.',
      roastZh: '外面在放烟花过节，你在屏幕前和 AI 一起修 Bug。',
      unlocked: input.holidayDates.length > 0,
      progress: input.holidayDates.length > 0 ? 1 : 0,
      progressLabelEn:
        input.holidayDates.length > 0
          ? input.holidayDates[0]!.labelEn
          : '0 holidays',
      progressLabelZh:
        input.holidayDates.length > 0
          ? input.holidayDates[0]!.labelZh
          : '未在节假日开工',
    },
    {
      id: 'iron_year',
      category: 'rhythm',
      rarity: 'legendary',
      icon: 'trophy',
      titleEn: 'Iron Builder',
      titleZh: '铁人全勤',
      descEn: 'Stay active ≥ 200 days or hit a 60-day streak',
      descZh: '全年活跃 ≥ 200 天，或连续打卡突破 60 天',
      roastEn: 'Pure relentless consistency — AI is your daily oxygen.',
      roastZh: '真正的全勤铁人，AI 早已融入你的日常呼吸。',
      unlocked: input.activeDays >= 200 || input.longestStreakDays >= 60,
      progress: clamp01(
        Math.max(input.activeDays / 200, input.longestStreakDays / 60),
      ),
      progressLabelEn: `${input.activeDays}/200d · ${input.longestStreakDays}/60d streak`,
      progressLabelZh: `活跃 ${input.activeDays}/200天 · 连胜 ${input.longestStreakDays}/60天`,
    },
    {
      id: 'rate_limit_survivor',
      category: 'rhythm',
      rarity: 'legendary',
      icon: 'shield',
      titleEn: '429 Survivor',
      titleZh: '限流幸存者',
      descEn: 'Survive 50+ rate limits (429) or auto-retried calls',
      descZh: '硬扛 ≥ 50 次 429 限流或失败自动重试',
      roastEn: 'Rate limits tried to slow you down. They failed.',
      roastZh: '哪怕 429 满屏飞舞，也拦不住你发版的决心。',
      unlocked: resilientEvents >= 50,
      progress: clamp01(resilientEvents / 50),
      progressLabelEn: `${resilientEvents} / 50 retries`,
      progressLabelZh: `${resilientEvents} / 50 次扛住`,
      telemetryUnavailable: !input.hasReliabilityMetrics,
      telemetryHintEn: 'Needs Magpie gateway status logs',
      telemetryHintZh: '需 Magpie 网关状态码日志',
    },
  ];

  const unlocked = badges.filter((b) => b.unlocked);
  // Rank top unlocked badges by rarity desc, then iconic order
  const topUnlocked = [...unlocked].sort((a, b) => {
    const rw = RARITY_WEIGHT[b.rarity] - RARITY_WEIGHT[a.rarity];
    if (rw !== 0) return rw;
    // Prefer cult / scale / agentic highlights
    const catOrder: Record<string, number> = {
      scale: 6,
      cult: 5,
      agentic: 4,
      rhythm: 3,
      efficiency: 2,
      stack: 1,
    };
    return (catOrder[b.category] ?? 0) - (catOrder[a.category] ?? 0);
  });

  return {
    badges,
    unlockedCount: unlocked.length,
    totalCount: badges.length,
    topUnlocked: topUnlocked.slice(0, 3),
  };
}
