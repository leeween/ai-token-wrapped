# AI Token Wrapped

> **Spotify Wrapped for your local AI token usage — crafted to share.**
> 100% local · Zero telemetry · Zero prompt uploads · Multi-machine merge ready.

[简体中文](./README.zh-CN.md) | **English** | **[Live Demo](https://leeween.github.io/ai-token-wrapped/)**

<p align="center">
  <img src="./docs/assets/en/hero-skins.png" alt="AI Token Wrapped — 4 Collectible Material Skins (Obsidian Holo, Thermal Receipt, Swiss Editorial, Frosted Studio)" width="100%" />
</p>
<p align="center">
  <sub>4 collectible skins rendered from built-in Demo data: <b>Obsidian Holo</b> · <b>Thermal Receipt</b> · <b>Swiss Editorial</b> · <b>Frosted Studio</b></sub>
</p>

---

## Highlights

- **Universal Local Scanner (17 Sources + Smart Cross-Source Dedup)**
  Automatically discovers and merges logs from:
  - **Magpie Gateway** (`~/.config/magpie/usage.jsonl` + exported CSV)
  - **Claude Code** (`~/.claude/projects/**/*.jsonl`, coalescing streaming `message.id` chunks)
  - **Codex CLI / Desktop / IDE** (`~/.codex/sessions/**/*.jsonl[.zst|.gz]`, exact delta deduplication)
  - **Gemini CLI** (`~/.gemini/tmp/**/chats/session-*.json`)
  - **Antigravity** (`~/.gemini/antigravity*/conversations/*.db`, via Node `node:sqlite`)
  - **Qwen Code** (`~/.qwen/projects/**/*.jsonl` & `~/.qwen/tmp/**/chats/session-*.json`)
  - **Kimi CLI / Kimi Code** (`~/.kimi/sessions/**/wire.jsonl` & `~/.kimi-code/sessions/**/wire.jsonl`)
  - **CodeBuddy CLI** (`~/.codebuddy/projects/**/*.jsonl` & `sessions/**/*.jsonl`)
  - **Qoder CLI** (`~/.qoder/projects/**/*.jsonl` & `logs/sessions/**/segments/*.jsonl`, strict non-zero token filter)
  - **Trae Agent / Trae CLI** (`~/.trae/**/*trajectory*.json` & `./trajectories/*.json` + drag-and-drop import)
  - **DeepSeek Harness (`dsh`)** (`~/.dsh/sessions/**/*.jsonl[.zstd|.zst|.gz]`)
  - **OpenCode** (`~/.local/share/opencode/storage/message/**/*.json`)
  - **Pi Agent** (`~/.pi/agent/sessions/**/*.jsonl`)
  - **Aider** (`~/.aider.analytics.jsonl` & `~/.config/aider/analytics.jsonl`)
  - **Cline / Roo Code / Kilo Code** (VS Code / Cursor / Windsurf / Trae / Qoder / CodeBuddy `globalStorage`)
  - **Cursor Dashboard CSV** (via browser drag-and-drop or `--merge`)
- **Multi-Machine Merge (Work Mac + Home PC + WSL/Server)**
  Export a tiny 2–3 KB privacy-safe snapshot on each computer and merge them via CLI (`merge` / `--merge`) or by dragging multiple files into the web app. Streaks, 365-day heatmaps, peak days, weighted output speeds (TPS), and AI personas are **mathematically recomputed** across devices — with built-in duplicate protection.
- **4 Collectible Material Skins (`?theme=1..4`)**
  1. **Obsidian Holo** — Dark brushed obsidian metallic card with 3D cursor holographic tilt
  2. **Thermal Receipt** — Viral AI compute receipt with serrated tear edges, cache rebates & barcode
  3. **Swiss Editorial** — High-contrast International Typographic Style poster
  4. **Frosted Studio** — Apple-grade luminous porcelain & glass minimalism
- **Generative SVG Token Fingerprint + Rarity Tier Stamp**
  Every report forges a mathematically unique vector totem from your 24-hour bio-clock, 12-month energy curve, and model spectrum — razor-sharp in 2× Retina PNG exports.
- **Unforgettable Personal Records**
  Total tokens & thinking depth, Prompt Cache hit rate & estimated savings, 365-day heatmap, longest streak, peak single day, **longest continuous flow marathon**, **latest night call** (`00:00–04:59`), **earliest morning start**, quarterly model evolution, and privacy-sanitized vendor breakdown.
- **Zero-Backend Shareable Links & HD PNG Export**
  Export **Portrait (9:16)** or **Landscape (16:9)** 2× Retina PNG posters, or copy a self-contained `#d=...` compressed URL Hash link with zero server storage.

---

## Preview

<sub>All screenshots below are rendered in <b>Obsidian Holo</b> using the built-in Demo dataset. Click any image to view full resolution.</sub>

<table>
  <tr>
    <td width="50%" valign="top">
      <b>Your AI Arsenal</b><br/>
      <sub>Clients, sanitized providers, agentic depth &amp; multi-machine contribution</sub><br/><br/>
      <img src="./docs/assets/en/arsenal.png" alt="Your AI Arsenal" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>Moments with AI</b><br/>
      <sub>24h coding bio-clock, latest night call, earliest start &amp; weekly rhythm</sub><br/><br/>
      <img src="./docs/assets/en/bioclock.png" alt="Moments with AI" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>Collectible Share Card Studio</b><br/>
      <sub>Live 4-skin switcher, 9:16 &amp; 16:9 2× PNG export, privacy toggles &amp; <code>#d=...</code> share link</sub><br/><br/>
      <img src="./docs/assets/en/poster-studio.png" alt="Collectible Share Card Studio" width="100%" />
    </td>
    <td width="50%" valign="top">
      <b>32 AI Builder Badges</b><br/>
      <sub>Unlockable achievements spanning token tiers (up to 10B), vendor cults, stack &amp; rhythm</sub><br/><br/>
      <img src="./docs/assets/en/badges.png" alt="32 AI Builder Badges" width="100%" />
    </td>
  </tr>
</table>

---

## Quick Start

### 1. Run locally on your machine (Zero install)

```bash
npx ai-token-wrapped
```

This scans your local AI logs, prints a terminal recap, starts a `127.0.0.1`-only preview server, and opens your interactive 9-slide Story + Collectible Poster Studio in the browser.

### 2. Multi-Machine Merge Workflow

```bash
# On Machine A (e.g. Work MacBook)
npx ai-token-wrapped --export work-mac.json --device "MacBook Pro"

# On Machine B (e.g. Home Windows PC) — scan this machine AND merge Machine A
npx ai-token-wrapped --merge work-mac.json --device "Home PC"

# Or merge multiple exported snapshots / Magpie CSVs directly
npx ai-token-wrapped merge work-mac.json home-pc.json server.json --name "YourHandle"
```

You can also drag & drop multiple `.json` snapshots, Magpie / Cursor `.csv`, or raw CLI `.json`/`.jsonl` logs straight into the web UI to merge and toggle devices live!

---

## CLI Options

| Flag | Description |
| :--- | :--- |
| `--year <2026\|all>` | Target year (default: current year) |
| `--name <handle>` | Display handle printed on your share poster |
| `--device <label>` | Device label used when exporting or merging |
| `--source <list>` | Filter sources (`magpie,antigravity,pi,claude-code,codex,gemini-cli,qwen-code,kimi-cli,codebuddy,qoder,trae-agent,deepseek-dsh,opencode,cline,roo-code,kilo-code,aider`) |
| `--export <file>` | Export a privacy-safe snapshot JSON without launching the browser |
| `--merge <file>` | Merge extra snapshot/CSV files with this machine's local scan (repeatable) |
| `--port <num>` | Local server port (default: auto) |
| `--no-open` | Do not auto-open browser |

---

## Privacy Guarantee

AI Token Wrapped is **strictly metadata-only**:
- **Never reads or stores** prompt text, assistant responses, source code, file paths, emails, API keys, or IPs.
- Custom/private relay domains in gateway logs are automatically sanitized to `Custom Relay`.
- Zero analytics, zero backend servers — everything runs locally in your terminal or browser.

---

## Development

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
```

## Community & Links

- [LINUX DO](https://linux.do/) — Developer & tech community

## License

MIT © 2026 AI Token Wrapped Contributors
