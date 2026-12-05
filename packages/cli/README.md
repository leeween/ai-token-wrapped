# AI Token Wrapped

> **Spotify Wrapped for your local AI token usage — crafted to share.**
> 100% local · Zero telemetry · Zero prompt uploads · Multi-machine merge ready.

<p align="center">
  <img src="https://raw.githubusercontent.com/leeween/ai-token-wrapped/main/docs/assets/en/hero-skins.png" alt="AI Token Wrapped — 4 Collectible Material Skins" width="100%" />
</p>

## Quick Start

```bash
npx ai-token-wrapped
```

Scans local logs from **Magpie**, **Claude Code**, **Codex** (including `.jsonl.zst` archives), **Gemini CLI**, **Antigravity**, **Qwen Code**, **Kimi CLI**, **CodeBuddy CLI**, **Qoder CLI**, **Trae Agent**, **DeepSeek Harness (`dsh`)**, **OpenCode**, **Pi**, **Aider**, and **Cline / Roo Code / Kilo Code** (across VS Code / Cursor / Windsurf / Trae / Qoder / CodeBuddy), performs cross-source deduplication, and opens an interactive 9-slide Story + 4-skin Collectible Share Card Studio in your browser (`127.0.0.1` only).

## Multi-Machine Merge

```bash
# Machine A (e.g. Work Mac)
npx ai-token-wrapped --export mac.json --device "MacBook Pro"

# Machine B (e.g. Home PC) — scan this machine and merge Machine A
npx ai-token-wrapped --merge mac.json --device "Home PC"

# Merge multiple exported snapshots / Magpie CSVs directly
npx ai-token-wrapped merge mac.json home.json server.json --name "YourHandle"
```

## Features

- **4 Collectible Material Skins (`?theme=1..4`)**: Obsidian Holo (3D tilt), Thermal Compute Receipt (serrated edges + barcode), Swiss Editorial Poster, and Frosted Studio.
- **Generative SVG Token Fingerprint + Rarity Tier Stamp**: Unique vector totem forged mathematically from your 24h bio-clock, 12-month energy curve, and model spectrum.
- **Personal Records**: Total tokens & thinking depth, Prompt Cache savings, 365-day heatmap, longest streak, peak day, longest continuous flow marathon, latest night call, earliest morning start, and quarterly model evolution.
- **Zero-Backend Sharing**: Export 2x Retina Portrait (9:16) or Landscape (16:9) PNG posters, or share via compressed `#d=...` URL Hash links.
- **100% Privacy-First**: Never reads or exports prompt text, code, file paths, emails, API keys, or private relay domains.

## License

MIT
