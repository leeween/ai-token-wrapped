# AI Token Wrapped

> **属于开发者的 AI 年度 Token 总结与收藏级算力名片**
> 100% 本地扫描 · 零隐私上传 · 支持多台电脑合并 · 4 套不同材质收藏皮肤

**简体中文** | [English](./README.md) | **[线上演示站](https://leeween.github.io/ai-token-wrapped/)**

---

## 核心特色

- **全主流本地数据源自动扫描（17 类原生源 + 跨源智能去重）**
  自动发现并汇总本机 17 类 AI 工具日志（若同时使用 Magpie 与原生 Agent，自动按 `response_id` 与 `session` 去重，绝不重复计算）：
  - **Magpie 网关日志**（`~/.config/magpie/usage.jsonl` 及面板导出的 `.csv`，完整支持输出速度 TPS、首字耗时 TTFT、429 限流重试）
  - **Claude Code**（`~/.claude/projects/**/*.jsonl`，自动合并流式分片）
  - **Codex CLI / Desktop / IDE**（`~/.codex/sessions/**/*.jsonl[.zst|.gz]`，增量快照去重）
  - **Gemini CLI**（`~/.gemini/tmp/**/chats/session-*.json`）
  - **Antigravity**（`~/.gemini/antigravity*/conversations/*.db`）
  - **Qwen Code（通义）**（`~/.qwen/projects/**/*.jsonl` 及旧版 `~/.qwen/tmp/**/chats/session-*.json`）
  - **Kimi CLI / Kimi Code**（`~/.kimi/sessions/**/wire.jsonl` 及 `~/.kimi-code/sessions/**/wire.jsonl`）
  - **CodeBuddy CLI（腾讯）**（`~/.codebuddy/projects/**/*.jsonl` 及 `sessions/**/*.jsonl`）
  - **Qoder CLI（阿里）**（`~/.qoder/projects/**/*.jsonl` 及 `logs/sessions/**/segments/*.jsonl`，严格过滤 0-token 云端占位记录）
  - **Trae Agent / Trae CLI（字节）**（`~/.trae/**/*trajectory*.json` 及当前目录 `./trajectories/*.json`，任意项目轨迹支持直接拖入网页）
  - **DeepSeek Harness (`dsh`)**（`~/.dsh/sessions/**/*.jsonl[.zstd|.zst|.gz]`）
  - **OpenCode**（`~/.local/share/opencode/storage/message/**/*.json`）
  - **Pi Agent**（`~/.pi/agent/sessions/**/*.jsonl`）
  - **Aider**（`~/.aider.analytics.jsonl` 及 `~/.config/aider/analytics.jsonl`）
  - **Cline / Roo Code / Kilo Code**（自动扫描 VS Code / Cursor / Windsurf / Trae / Qoder / CodeBuddy 的 `globalStorage`）
  - **Cursor 后台导出 CSV**（网页拖拽或 `--merge` 导入）
- **多台电脑无缝合并（Multi-Machine Merge）**
  公司 Mac + 家里 Windows + WSL / 云端主机？每台电脑导出一份仅几 KB 的脱敏快照 `.json`，通过命令行或直接拖进网页实时合并，**精准重算跨设备 365 天热力图、最长连续打卡、年度最肝日、加权平均速度与 AI 人设**，自带防重复导入保护。
- **4 套不同材质的收藏级皮肤（`?theme=1..4`）**
  1. **Obsidian Holo（暗黑全息金属卡）** — 碳纤微网格 + 鼠标跟随 3D 全息镭射反光
  2. **Thermal Receipt（算力热敏小票）** — 暖白热敏纸纹理 + 真实锯齿撕边 + 缓存立省账单行 + 条形码
  3. **Swiss Editorial（瑞士撞色杂志海报）** — 强冲击力国际主义网格与撞色排版
  4. **Frosted Studio（极简磨砂白卡）** — 苹果质感温润瓷白与磨砂玻璃层次
- **千人千面的专属视觉锚点**
  根据你的 **24 小时编码生物钟 + 12 个月波动 + Top 模型光谱** 数学实时生成独一无二的 **SVG 矢量星环图腾**，搭配稀有度段位印章（如 `MYTHIC · 1B+ CLUB`）。
- **直击情绪的个人极限纪录**
  年度最晚熬夜时刻（`00:00–04:59`）、最早清醒开工时刻、最长连续心流马拉松、最长连续打卡天数、单日最高 Token（最肝日）、季度主力模型迁徙史、深度思考 Reasoning Token、缓存省钱金额、以及脱敏后的厂家分布。
- **极速分享闭环**
  支持一键导出 **2× Retina 高清 PNG 海报**（竖版 9:16 适配朋友圈/小红书/即刻，横版 16:9 适配 X / GitHub README）、隐私微调开关（一键隐藏金额或设备名）以及 **零后端 URL Hash 压缩分享链接（`#d=...`）**。

---

## 快速开始

### 1. 一行命令生成你的年度报告

```bash
npx ai-token-wrapped
```

命令会在本地扫描所有已安装的 AI 工具日志，在终端输出摘要，并在 `127.0.0.1` 启动纯本地网页服务器自动打开浏览器体验 9 幕 Story 与海报工坊。

### 2. 多台电脑合并教程

```bash
# 在电脑 A（如公司 Mac）导出轻量脱敏快照
npx ai-token-wrapped --export mac.json --device "MacBook Pro"

# 在电脑 B（如家里台式机）扫描本机并自动合并电脑 A
npx ai-token-wrapped --merge mac.json --device "Home PC"

# 或直接合并多份快照 / Magpie CSV
npx ai-token-wrapped merge mac.json home.json server.json --name "你的昵称"
```

也可以直接在网页端拖入多个 `.json` 快照、Magpie / Cursor `.csv`，或各 CLI 导出的原始 `.json` / `.jsonl` 日志文件，在右上角「设备与数据源」抽屉中自由勾选、追加或移除设备！

---

## 命令行参数

| 参数 | 说明 |
| :--- | :--- |
| `--year <2026\|all>` | 统计目标年份（默认当前年份） |
| `--name <handle>` | 显示在分享海报上的昵称 / GitHub Handle |
| `--device <label>` | 多机合并时的设备名称（默认主机名） |
| `--source <list>` | 仅扫描指定数据源（`magpie,antigravity,pi,claude-code,codex,gemini-cli,qwen-code,kimi-cli,codebuddy,qoder,trae-agent,deepseek-dsh,opencode,cline,roo-code,kilo-code,aider`） |
| `--export <file>` | 导出轻量脱敏快照 `.json`（不启动浏览器，配合 `--serve` 可同时预览） |
| `--merge <file>` | 将额外快照 / CSV / 日志文件与本机扫描结果合并（可重复传入） |
| `--port <num>` | 本地预览服务端口（默认自动分配） |
| `--no-open` | 不自动打开浏览器 |

---

## 隐私安全承诺

- **绝不读取、绝不导出**任何对话内容（Prompt / Response）、代码片段、本地项目路径、账号邮箱、API Key 或 IP。
- 网关日志中的私有中转站域名或别名会自动脱敏归类为 `Custom Relay`。
- 零后端、零数据库、零埋点，所有解析、渲染与分享压缩全部在你本机完成。

---

## 本地开发

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
```

## License

MIT
