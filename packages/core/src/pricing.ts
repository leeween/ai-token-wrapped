/**
 * Model pricing table (USD per 1M tokens) and privacy-safe normalizers for
 * model names, agent names, and vendor/provider names.
 */

export interface ModelPrice {
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
}

interface PriceRule {
  pattern: RegExp;
  price: ModelPrice;
}

const PRICE_RULES: PriceRule[] = [
  // Anthropic Claude Opus 4.5+ / 5.x (lowered tier: $5 / $25)
  {
    pattern: /claude[-_./\s]*opus[-_./\s]*(4[.-][5-9]|[5-9])/i,
    price: { inputPerM: 5, outputPerM: 25, cacheReadPerM: 0.5, cacheWritePerM: 6.25 },
  },
  // Anthropic Claude Opus 3 / 4 / 4.1 legacy tier
  {
    pattern: /claude[-_./\s]*(opus|3-opus)/i,
    price: { inputPerM: 15, outputPerM: 75, cacheReadPerM: 1.5, cacheWritePerM: 18.75 },
  },
  // Anthropic Claude Sonnet family
  {
    pattern: /claude[-_./\s]*sonnet/i,
    price: { inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.3, cacheWritePerM: 3.75 },
  },
  // Anthropic Claude Haiku 4.5+
  {
    pattern: /claude[-_./\s]*haiku[-_./\s]*(4[.-][5-9]|[5-9])/i,
    price: { inputPerM: 1, outputPerM: 5, cacheReadPerM: 0.1, cacheWritePerM: 1.25 },
  },
  // Anthropic Claude Haiku 3 / 3.5
  {
    pattern: /claude[-_./\s]*haiku/i,
    price: { inputPerM: 0.8, outputPerM: 4, cacheReadPerM: 0.08, cacheWritePerM: 1 },
  },
  // Google Gemini Flash-Lite / Lite
  {
    pattern: /gemini.*(flash-lite|lite)/i,
    price: { inputPerM: 0.1, outputPerM: 0.4, cacheReadPerM: 0.025, cacheWritePerM: 0.1 },
  },
  // Google Gemini Flash / Hydrogen (3.x / 4.x Flash tier)
  {
    pattern: /gemini[-_./\s]*(3|4).*(flash|hydrogen)/i,
    price: { inputPerM: 0.5, outputPerM: 3.0, cacheReadPerM: 0.05, cacheWritePerM: 0.5 },
  },
  {
    pattern: /gemini.*(flash|hydrogen)/i,
    price: { inputPerM: 0.3, outputPerM: 2.5, cacheReadPerM: 0.03, cacheWritePerM: 0.3 },
  },
  // Google Gemini Ultra / Carbon (flagship tier)
  {
    pattern: /gemini.*(ultra|carbon)/i,
    price: { inputPerM: 2.5, outputPerM: 15, cacheReadPerM: 0.25, cacheWritePerM: 2.5 },
  },
  // Google Gemini 3 / 4 Pro / Neon / Argon
  {
    pattern: /gemini[-_./\s]*(3|4)/i,
    price: { inputPerM: 2.0, outputPerM: 12, cacheReadPerM: 0.2, cacheWritePerM: 2.0 },
  },
  // Google Gemini 2.5 Pro & fallback
  {
    pattern: /gemini/i,
    price: { inputPerM: 1.25, outputPerM: 10, cacheReadPerM: 0.125, cacheWritePerM: 1.25 },
  },
  // OpenAI GPT-4o-mini / o3-mini / o4-mini / nano / mini / terra / luna
  {
    pattern: /(gpt|o[1345]|codex).*(nano|mini|terra|luna)/i,
    price: { inputPerM: 0.4, outputPerM: 2.0, cacheReadPerM: 0.04, cacheWritePerM: 0.4 },
  },
  // OpenAI GPT-5 / GPT-6 / Codex / o1 / o3 / GPT-4.1 / GPT-4o (excludes gpt-image-*)
  {
    pattern: /(gpt[-_.\s]*(4o|4\.1|4\.5|5|6)|codex|^o[134](-|$))/i,
    price: { inputPerM: 2.5, outputPerM: 12, cacheReadPerM: 0.25, cacheWritePerM: 2.5 },
  },
  // DeepSeek
  {
    pattern: /deepseek.*(r1|reasoner)/i,
    price: { inputPerM: 0.55, outputPerM: 2.19, cacheReadPerM: 0.14, cacheWritePerM: 0.55 },
  },
  {
    pattern: /deepseek/i,
    price: { inputPerM: 0.27, outputPerM: 1.1, cacheReadPerM: 0.07, cacheWritePerM: 0.27 },
  },
  // Qwen
  {
    pattern: /qwen.*(coder|max|3\.5|3-max)/i,
    price: { inputPerM: 0.4, outputPerM: 1.6, cacheReadPerM: 0.08, cacheWritePerM: 0.4 },
  },
  {
    pattern: /qwen/i,
    price: { inputPerM: 0.4, outputPerM: 1.2, cacheReadPerM: 0.1, cacheWritePerM: 0.4 },
  },
  // Kimi / Moonshot
  {
    pattern: /(kimi|moonshot)/i,
    price: { inputPerM: 0.6, outputPerM: 2.5, cacheReadPerM: 0.15, cacheWritePerM: 0.6 },
  },
  // GLM / Zhipu
  {
    pattern: /glm/i,
    price: { inputPerM: 0.5, outputPerM: 2.0, cacheReadPerM: 0.1, cacheWritePerM: 0.5 },
  },
  // MiniMax
  {
    pattern: /minimax/i,
    price: { inputPerM: 0.3, outputPerM: 1.2, cacheReadPerM: 0.06, cacheWritePerM: 0.3 },
  },
  // xAI Grok
  {
    pattern: /grok/i,
    price: { inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.75, cacheWritePerM: 3.0 },
  },
  // Llama / Mistral / Doubao / Seed / Hunyuan
  {
    pattern: /(llama|mistral|doubao|seed|hunyuan)/i,
    price: { inputPerM: 0.4, outputPerM: 1.5, cacheReadPerM: 0.1, cacheWritePerM: 0.4 },
  },
];

export function lookupModelPrice(model: string): ModelPrice | null {
  if (!model) return null;
  for (const rule of PRICE_RULES) {
    if (rule.pattern.test(model)) return rule.price;
  }
  return null;
}

export function estimateEventCost(params: {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  explicitCostUsd?: number;
}): { costUsd: number; cacheSavingsUsd: number; priced: boolean } {
  const price = lookupModelPrice(params.model);
  const cacheSavingsUsd = price
    ? Math.max(0, (params.cacheReadTokens / 1_000_000) * (price.inputPerM - price.cacheReadPerM))
    : 0;

  if (typeof params.explicitCostUsd === 'number' && Number.isFinite(params.explicitCostUsd) && params.explicitCostUsd >= 0) {
    return {
      costUsd: params.explicitCostUsd,
      cacheSavingsUsd,
      priced: true,
    };
  }

  if (!price) {
    return { costUsd: 0, cacheSavingsUsd: 0, priced: false };
  }

  const costUsd =
    (params.inputTokens / 1_000_000) * price.inputPerM +
    (params.outputTokens / 1_000_000) * price.outputPerM +
    (params.cacheReadTokens / 1_000_000) * price.cacheReadPerM +
    (params.cacheWriteTokens / 1_000_000) * price.cacheWritePerM;

  return {
    costUsd: Math.max(0, costUsd),
    cacheSavingsUsd,
    priced: true,
  };
}

/**
 * Normalize model display name: strip private routing prefixes like `relay/` or `group/`
 * while preserving meaningful model identifiers.
 */
export function normalizeModelName(rawModel: string | undefined): string {
  if (!rawModel) return 'unknown';
  let name = rawModel.trim();
  if (!name) return 'unknown';

  // Strip gateway group/routing prefixes like "group/auto-", "relay/", "agy-cli/", "custom/"
  if (name.includes('/')) {
    const parts = name.split('/').filter(Boolean);
    const prefix = parts[0]?.toLowerCase() ?? '';
    const knownPublicNamespaces = new Set([
      'anthropic',
      'openai',
      'google',
      'deepseek',
      'qwen',
      'meta-llama',
      'x-ai',
      'mistralai',
    ]);
    if (!knownPublicNamespaces.has(prefix) && parts.length >= 2) {
      name = parts.slice(1).join('/');
    } else if (parts.length >= 2) {
      name = parts.slice(1).join('/');
    }
  }

  // Strip trailing routing/effort suffixes sometimes added by gateways/CLIs
  name = name
    .replace(/^auto-/, '')
    .replace(/:(minimal|low|medium|high|xhigh|max)$/i, '')
    .trim();
  return name || 'unknown';
}

const KNOWN_PROVIDERS: Array<[RegExp, string]> = [
  [/^antigravity|agy/i, 'Antigravity'],
  [/^anthropic|claude/i, 'Anthropic'],
  [/^openai|codex|chatgpt/i, 'OpenAI'],
  [/^google|gemini|vertex|cloudcode/i, 'Google'],
  [/^openrouter/i, 'OpenRouter'],
  [/^deepseek/i, 'DeepSeek'],
  [/^xai|x-ai|grok/i, 'xAI'],
  [/^moonshot|kimi/i, 'Moonshot'],
  [/^zhipu|glm|bigmodel/i, 'Zhipu'],
  [/^qwen|dashscope|alibaba|aliyun/i, 'Alibaba Qwen'],
  [/^bedrock|aws/i, 'AWS Bedrock'],
  [/^azure/i, 'Azure OpenAI'],
  [/^groq/i, 'Groq'],
  [/^together/i, 'Together'],
  [/^fireworks/i, 'Fireworks'],
  [/^copilot|github/i, 'GitHub Copilot'],
  [/^siliconflow/i, 'SiliconFlow'],
  [/^volcengine|ark|doubao|bytedance/i, 'Volcengine'],
  [/^minimax/i, 'MiniMax'],
  [/^tencent|hunyuan|codebuddy/i, 'Tencent'],
  [/^ollama|lmstudio|local/i, 'Local LLM'],
];

export function inferVendorFromModel(model: string): string {
  const m = model.toLowerCase();
  if (m.includes('claude')) return 'Anthropic';
  if (m.includes('gemini')) return 'Google';
  if (m.includes('gpt') || m.includes('codex') || /^o[134](-|$)/.test(m)) return 'OpenAI';
  if (m.includes('deepseek')) return 'DeepSeek';
  if (m.includes('qwen')) return 'Alibaba Qwen';
  if (m.includes('kimi') || m.includes('moonshot')) return 'Moonshot';
  if (m.includes('glm')) return 'Zhipu';
  if (m.includes('minimax')) return 'MiniMax';
  if (m.includes('doubao') || m.includes('seed')) return 'Volcengine';
  if (m.includes('hunyuan')) return 'Tencent';
  if (m.includes('grok')) return 'xAI';
  if (m.includes('llama')) return 'Meta';
  if (m.includes('mistral')) return 'Mistral';
  return 'Other';
}

/**
 * Privacy-safe provider classification:
 * - Recognizes known official vendors & public platforms
 * - Sanitizes any private relay hostname, IP, port, or unrecognized custom alias into "Custom Relay"
 * - Falls back to inferring vendor from model name when provider is omitted (e.g. native CLI logs)
 */
export function normalizeProvider(rawProvider: string | undefined, model: string): string {
  const p = (rawProvider ?? '').trim();
  if (!p) {
    return inferVendorFromModel(model);
  }
  // If it looks like a hostname, URL, or IP:port, NEVER leak it
  if (/[.:/]/.test(p) || /^https?:/i.test(p)) {
    for (const [re, label] of KNOWN_PROVIDERS) {
      if (re.test(p)) return label;
    }
    return 'Custom Relay';
  }
  for (const [re, label] of KNOWN_PROVIDERS) {
    if (re.test(p)) return label;
  }
  // Unrecognized short alias (e.g., private relay nickname like "myrelay") -> sanitize
  return 'Custom Relay';
}

export function normalizeAgentName(rawAgent: string | undefined, fallbackSource: string): string {
  const raw = (rawAgent ?? '').trim();
  const a = raw.toLowerCase();
  if (!a || a === 'unknown') {
    return formatSourceAsAgent(fallbackSource);
  }
  if (a === 'claude' || a === 'claude-code' || a.includes('claude-code')) return 'Claude Code';
  if (a === 'claude-desktop' || a.includes('claude desktop')) return 'Claude Desktop';
  if (a === 'codex desktop' || a === 'codex-desktop' || a.includes('codex desktop')) return 'Codex Desktop';
  if (a === 'codex cli' || a === 'codex-cli' || a.includes('codex_cli')) return 'Codex CLI';
  if (a === 'codex ide' || a === 'codex-ide' || a.includes('codex_vscode') || a.includes('codex ide')) return 'Codex IDE';
  if (a === 'codex' || a.includes('codex')) return 'Codex';
  if (a === 'antigravity' || a === 'agy' || a === 'agy-cli' || a.startsWith('antigravity ')) return 'Antigravity';
  if (a === 'pi' || a === 'pi-agent') return 'Pi';
  if (a === 'gemini' || a === 'gemini-cli') return 'Gemini CLI';
  if (a === 'qwen-code' || a === 'qwen code' || a === 'qwen-cli') return 'Qwen Code';
  if (a === 'kimi-cli' || a === 'kimi cli' || a === 'kimi-code' || a === 'kimi code') return 'Kimi CLI';
  if (a === 'codebuddy' || a === 'codebuddy-cli' || a === 'codebuddy cli' || a === 'codebuddy-code') {
    return 'CodeBuddy CLI';
  }
  if (a === 'qoder' || a === 'qoder-cli' || a === 'qoder cli') return 'Qoder CLI';
  if (a === 'trae-agent' || a === 'trae agent' || a === 'trae-cli' || a === 'trae cli') return 'Trae Agent';
  if (a === 'deepseek-dsh' || a === 'deepseek harness' || a === 'dsh') return 'DeepSeek Harness';
  if (a === 'opencode') return 'OpenCode';
  if (a.startsWith('cline (')) return raw;
  if (a.startsWith('roo code (')) return raw;
  if (a.startsWith('kilo code (')) return raw;
  if (a === 'cline' || a === 'claude-dev') return 'Cline';
  if (a === 'roo' || a === 'roo-code' || a === 'roo-cline') return 'Roo Code';
  if (a === 'kilo' || a === 'kilo-code' || a === 'kilocode') return 'Kilo Code';
  if (a === 'aider') return 'Aider';
  if (a === 'cursor' || a === 'cursor-csv') return 'Cursor';
  if (a === 'windsurf') return 'Windsurf';
  if (a === 'cherry-studio' || a === 'cherrystudio') return 'Cherry Studio';
  if (a === 'continue') return 'Continue';
  if (a === 'trae') return 'Trae';
  if (a === 'magpie') return 'Magpie Gateway';
  if (a.includes('python') || a.includes('urllib') || a.includes('requests') || a.includes('httpx')) {
    return 'Python SDK';
  }
  if (a.includes('openai') || a.includes('anthropic') || a.includes('langchain')) return 'API SDK';
  if (a === 'node' || a === 'undici' || a === 'fetch' || a === 'bun' || a === 'deno') return 'Node.js';
  if (a === 'curl') return 'cURL';
  if (a.includes('mozilla')) return 'Web Client';
  return raw;
}

function formatSourceAsAgent(source: string): string {
  switch (source) {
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
      return 'Cursor';
    case 'magpie':
      return 'Magpie Gateway';
    case 'antigravity':
      return 'Antigravity';
    case 'pi':
      return 'Pi';
    default:
      return 'AI Client';
  }
}
