export type Lang = 'zh' | 'en';

export function detectInitialLang(): Lang {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('lang');
  if (q === 'en' || q === 'zh') return q;
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const h = hashParams.get('lang');
  if (h === 'en' || h === 'zh') return h;
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 100_000_000 ? 1 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

export function formatCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

export function formatUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  if (n >= 1000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  return `$${n.toFixed(2)}`;
}

export function formatDurationMin(minutes: number, lang: Lang): string {
  const m = Math.max(1, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return lang === 'zh' ? `${rem} 分钟` : `${rem}m`;
  if (rem === 0) return lang === 'zh' ? `${h} 小时` : `${h}h`;
  return lang === 'zh' ? `${h} 小时 ${rem} 分` : `${h}h ${rem}m`;
}

export function formatClock(hour: number, minute: number): string {
  const h = hour < 10 ? `0${hour}` : `${hour}`;
  const m = minute < 10 ? `0${minute}` : `${minute}`;
  return `${h}:${m}`;
}

export function formatWeekday(wd: number, lang: Lang): string {
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const zh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return (lang === 'zh' ? zh[wd] : en[wd]) ?? '';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

export function formatSourceLabel(source: string): string {
  switch (source) {
    case 'magpie':
      return 'Magpie';
    case 'antigravity':
      return 'Antigravity';
    case 'pi':
      return 'Pi';
    case 'claude-code':
      return 'Claude Code';
    case 'codex':
      return 'Codex';
    case 'gemini-cli':
      return 'Gemini CLI';
    case 'qwen-code':
      return 'Qwen Code';
    case 'kimi-cli':
      return 'Kimi CLI';
    case 'codebuddy':
      return 'CodeBuddy CLI';
    case 'qoder':
      return 'Qoder CLI';
    case 'trae-agent':
      return 'Trae Agent';
    case 'deepseek-dsh':
      return 'DeepSeek Harness';
    case 'opencode':
      return 'OpenCode';
    case 'cline':
      return 'Cline';
    case 'roo-code':
      return 'Roo Code';
    case 'kilo-code':
      return 'Kilo Code';
    case 'aider':
      return 'Aider';
    case 'cursor-csv':
      return 'Cursor CSV';
    case 'csv':
      return 'CSV';
    default:
      return source;
  }
}

export const COPY = {
  zh: {
    brand: 'AI Token Wrapped',
    tagline: '属于你的 AI 年度算力账单与个人史诗',
    heroSub: '100% 本地扫描 · 零对话隐私上传 · 支持 Claude Code / Codex / Gemini CLI / Qwen Code / Kimi CLI / CodeBuddy / Qoder / Trae / DeepSeek dsh / Antigravity / Pi / OpenCode / Cline / Magpie / Cursor CSV 与多机合并',
    tryDemo: '体验完整年度 Demo',
    dropTitle: '拖入本地数据文件（支持多台机器同时合并）',
    dropSub: '支持 .json 快照、Magpie / Cursor .csv、Claude Code / Codex / Gemini / Qwen Code / Kimi / CodeBuddy / Qoder / Trae / DeepSeek dsh / OpenCode / Cline / Pi / Aider 日志',
    cliTitle: '一行命令扫描本机全部 AI 日志',
    cliMergeHint: '有多台电脑？在每台机器导出轻量快照，拖进网页或用 merge 命令一键合并：',
    copied: '已复制',
    copy: '复制',
    storyMode: 'Story 播放',
    overviewMode: '全览模式',
    devicesBtn: '设备与数据源',
    backHome: '首页 / 导入',
    soundOn: '音效开',
    soundOff: '静音',
    switchSkin: '切换皮肤',
    // Story slides
    s1Badge: '年度算力启幕',
    s1Title: '这一年，你与 AI 并肩而行',
    s1First: '年度第一声 Hello',
    s1Last: '最新一次对话',
    s1Sources: '数据覆盖来源',
    s1Devices: '已合并设备',
    s1StartHint: '点击右侧或按 → 键开启你的年度回放',
    s2Badge: '算力吞吐总量',
    s2Title: '你一共消耗了',
    s2Input: '新鲜输入',
    s2Output: 'AI 输出',
    s2Cache: '缓存命中',
    s2Reasoning: '深度思考 Reasoning',
    s2Reqs: '总调用次数',
    s3Badge: '缓存炼金术 & 算力价值',
    s3Title: '你的 Prompt Cache 表现堪称艺术',
    s3CacheRate: '缓存命中率',
    s3EstValue: '估算等效 API 价值',
    s3Saved: '缓存为你省下',
    s3WaitHours: '累计等待 AI 思考',
    s3HoursUnit: '小时',
    s3Survived429: '扛住限流 / 失败重试',
    s3SuccessRate: '请求成功率',
    s4Badge: '全年热力图 & 极限肝度',
    s4Title: '你点亮了这一年的代码星图',
    s4ActiveDays: '活跃天数',
    s4Streak: '最长连续打卡',
    s4DaysUnit: '天',
    s4PeakDay: '年度最肝日',
    s4Marathon: '最长连续心流马拉松',
    s4Heaviest: '单次最重一击',
    s5Badge: '本命模型排行榜',
    s5Title: '谁是你今年最信赖的大脑？',
    s5Distinct: '年度尝鲜模型',
    s5Loyalty: '榜首专一度',
    s5Evolution: '季度主力模型迁徙史',
    s5PeakSpeed: '极速输出王',
    s5AvgSpeed: '平均输出速度',
    s6Badge: '客户端 · 厂家 · 多机生态',
    s6Title: '你的 AI 军团全貌',
    s6Agents: '常用客户端 / Agent',
    s6Providers: '模型供应商（已脱敏）',
    s6Devices: '跨设备算力贡献',
    s7Badge: '24 小时编码生物钟',
    s7Title: '那些只有 AI 陪你的时刻',
    s7PeakHour: '巅峰创作时段',
    s7Weekend: '周末算力占比',
    s7Latest: '全年最晚熬夜时刻',
    s7Earliest: '全年最早清醒开工',
    s7LateDays: '凌晨熬夜天数',
    s7LateDaysSub: '个凌晨（00:00–04:59）AI 陪你没睡',
    s8Badge: '年度 AI 开发者人设',
    s8Title: '属于你的 2026 专属图腾',
    s8FingerprintNote: '此矢量星环由你的 24 小时生物钟、12 个月波动与模型光谱唯一生成',
    s9BadgesBadge: '年度成就勋章墙',
    s9BadgesTitle: '你的 32 枚 AI 极客勋章图鉴',
    s9BadgesSub: '覆盖算力阶梯（最高 10B）、厂牌信仰、客户端流派、Agentic 深度、效率极速与生物钟',
    s9Badge: '终章 · 收藏级分享海报',
    s9Title: '选一张你最想晒出去的年度名片',
    // Poster toolbar
    skinLabel: '材质皮肤',
    ratioPortrait: '竖版 9:16（朋友圈/小红书）',
    ratioLandscape: '横版 16:9（X / README）',
    hideCost: '隐藏金额',
    showCost: '显示金额',
    hideDevices: '隐藏设备',
    showDevices: '显示设备',
    hideClients: '隐藏客户端',
    showClients: '显示客户端',
    // New metric labels
    avgDaily: '活跃日均消耗',
    avgContext: '平均单次上下文',
    ioRatio: '输入 / 输出比',
    traffic: '双向文本流量',
    sessions: '总会话数',
    avgTurns: '单会话均轮',
    maxSession: '最深单次会话',
    toolCallRate: 'Agent 工具调用占比',
    subagents: 'Subagent 子代理',
    highEffort: '高强度推理占比',
    truncations: '输出截断次数',
    currentStreak: '当前连续打卡',
    longestGap: '最长空窗回归',
    milestones: '算力里程碑时间线',
    weekdayRhythm: '星期 7 天算力节奏',
    holidays: '节假日开工记录',
    agenticSection: 'Agentic 工作流 & 会话深度',
    badgesUnlocked: '成就勋章',
    downloadPng: '下载高清 PNG',
    downloading: '渲染中...',
    copyShareLink: '复制分享链接',
    shareCopied: '分享链接已复制（零后端加密）',
    exportJson: '导出脱敏快照 JSON',
    namePlaceholder: '输入你的署名 / GitHub ID',
    // Device drawer
    drawerTitle: '多机合并与数据源管理',
    drawerSub: '拖入其他电脑导出的 .json 快照或 Magpie .csv，实时重算跨设备热力图、连续打卡与人设',
    drawerAdd: '添加更多设备文件 (.json / .csv / .jsonl)',
    drawerEmpty: '暂无设备',
    drawerDupSkip: '已自动跳过重复导入的快照',
    drawerMergedOk: '已成功合并新数据源！',
    drawerError: '解析失败，请确认文件格式',
    prev: '上一页',
    next: '下一页',
  },
  en: {
    brand: 'AI Token Wrapped',
    tagline: 'Your Year in AI Tokens — Crafted to Share',
    heroSub: '100% local scan · Zero prompt uploads · Claude Code, Codex, Gemini CLI, Qwen Code, Kimi CLI, CodeBuddy, Qoder, Trae, DeepSeek dsh, Antigravity, Pi, OpenCode, Cline/Roo/Kilo, Magpie & Cursor CSV',
    tryDemo: 'Explore Interactive Demo',
    dropTitle: 'Drop Local Usage Files (Multi-Machine Merge Ready)',
    dropSub: 'Accepts .json snapshots, Magpie & Cursor .csv, plus Claude Code, Codex, Gemini, Qwen Code, Kimi, CodeBuddy, Qoder, Trae, DeepSeek dsh, OpenCode, Cline, Pi & Aider logs',
    cliTitle: 'Scan Your Machine in One Command',
    cliMergeHint: 'Multiple machines? Export a tiny snapshot on each and drop them here or run merge:',
    copied: 'Copied',
    copy: 'Copy',
    storyMode: 'Story Mode',
    overviewMode: 'Full Overview',
    devicesBtn: 'Devices & Sources',
    backHome: 'Home / Import',
    soundOn: 'Sound On',
    soundOff: 'Muted',
    switchSkin: 'Switch Skin',
    s1Badge: 'YEAR IN REVIEW',
    s1Title: 'A Year Building Side-by-Side with AI',
    s1First: 'First Hello of the Year',
    s1Last: 'Latest Session',
    s1Sources: 'Data Sources',
    s1Devices: 'Merged Devices',
    s1StartHint: 'Tap right or press → to start your story',
    s2Badge: 'TOTAL TOKEN THROUGHPUT',
    s2Title: 'Across the year, you burned',
    s2Input: 'Fresh Input',
    s2Output: 'AI Output',
    s2Cache: 'Cache Reads',
    s2Reasoning: 'Deep Reasoning',
    s2Reqs: 'Total Requests',
    s3Badge: 'CACHE ALCHEMY & VALUE',
    s3Title: 'Your Prompt Cache Game Is Unreal',
    s3CacheRate: 'Cache Hit Rate',
    s3EstValue: 'Est. API Value',
    s3Saved: 'Saved by Cache',
    s3WaitHours: 'Total AI Thinking Wait',
    s3HoursUnit: 'hrs',
    s3Survived429: '429s / Retries Survived',
    s3SuccessRate: 'Success Rate',
    s4Badge: 'ACTIVITY HEATMAP & GRIND',
    s4Title: 'Every Spark on Your 365-Day Grid',
    s4ActiveDays: 'Active Days',
    s4Streak: 'Longest Streak',
    s4DaysUnit: 'days',
    s4PeakDay: 'Peak Single Day',
    s4Marathon: 'Longest Flow Marathon',
    s4Heaviest: 'Heaviest Single Call',
    s5Badge: 'TOP MODELS & EVOLUTION',
    s5Title: 'The Brains Behind Your Code',
    s5Distinct: 'Models Explored',
    s5Loyalty: '#1 Model Loyalty',
    s5Evolution: 'Quarterly Model Evolution',
    s5PeakSpeed: 'Fastest Speed',
    s5AvgSpeed: 'Avg Output Speed',
    s6Badge: 'CLIENTS · VENDORS · DEVICES',
    s6Title: 'Your AI Stack at a Glance',
    s6Agents: 'Top Clients / Agents',
    s6Providers: 'Vendors (Privacy-Safe)',
    s6Devices: 'Multi-Device Split',
    s7Badge: '24-HOUR BIO-CLOCK',
    s7Title: 'The Quiet Hours You Built Together',
    s7PeakHour: 'Peak Hour',
    s7Weekend: 'Weekend Share',
    s7Latest: 'Latest Night Call',
    s7Earliest: 'Earliest Morning Start',
    s7LateDays: 'Late-Night Nights',
    s7LateDaysSub: 'nights (00:00–04:59) coding with AI',
    s8Badge: 'YOUR AI DEVELOPER PERSONA',
    s8Title: 'Your Unique 2026 Token Totem',
    s8FingerprintNote: 'Mathematically forged from your 24h rhythm, 12-month pulse & model spectrum',
    s9BadgesBadge: 'ACHIEVEMENT BADGE VAULT',
    s9BadgesTitle: 'Your 32 AI Builder Badges',
    s9BadgesSub: 'Spanning token tiers up to 10B, vendor cults, client tribes, agentic depth, speed & rhythm',
    s9Badge: 'COLLECTIBLE SHARE CARD',
    s9Title: 'Pick Your Signature Card to Share',
    skinLabel: 'Material Skin',
    ratioPortrait: 'Portrait 9:16 (Social)',
    ratioLandscape: 'Landscape 16:9 (X / README)',
    hideCost: 'Hide Cost',
    showCost: 'Show Cost',
    hideDevices: 'Hide Devices',
    showDevices: 'Show Devices',
    hideClients: 'Hide Clients',
    showClients: 'Show Clients',
    avgDaily: 'Avg / Active Day',
    avgContext: 'Avg Context Depth',
    ioRatio: 'Input / Output Ratio',
    traffic: 'Text Traffic',
    sessions: 'Total Sessions',
    avgTurns: 'Avg Turns / Session',
    maxSession: 'Deepest Session',
    toolCallRate: 'Agent Tool-Call Rate',
    subagents: 'Subagent Calls',
    highEffort: 'High-Effort Share',
    truncations: 'Max-Token Caps',
    currentStreak: 'Current Streak',
    longestGap: 'Longest Break',
    milestones: 'Token Milestones',
    weekdayRhythm: '7-Day Weekly Rhythm',
    holidays: 'Holiday Coding',
    agenticSection: 'Agentic Workflow & Session Depth',
    badgesUnlocked: 'Badges',
    downloadPng: 'Download HD PNG',
    downloading: 'Rendering...',
    copyShareLink: 'Copy Share Link',
    shareCopied: 'Zero-backend share link copied!',
    exportJson: 'Export Snapshot JSON',
    namePlaceholder: 'Your Handle / Name',
    drawerTitle: 'Multi-Machine & Source Manager',
    drawerSub: 'Drop snapshots (.json) or Magpie .csv from other computers to merge & recompute streaks, heatmaps & personas live',
    drawerAdd: 'Add Device / File (.json / .csv / .jsonl)',
    drawerEmpty: 'No devices loaded',
    drawerDupSkip: 'Skipped duplicate snapshot automatically',
    drawerMergedOk: 'Merged new data source!',
    drawerError: 'Could not parse file',
    prev: 'Prev',
    next: 'Next',
  },
} as const;
