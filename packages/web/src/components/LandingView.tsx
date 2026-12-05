import { Check, Copy, Layers, Shield, Sparkles, Terminal, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { createDemoReport, parseUploadedFile, type WrappedSnapshot } from '@ai-token-wrapped/core';
import { COPY, type Lang } from '../lib/i18n';
import { THEMES, type ThemeId } from '../lib/themes';
import { TokenFingerprint } from './TokenFingerprint';

interface LandingViewProps {
  lang: Lang;
  themeId: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  onLoadDemo: () => void;
  onImportSnapshots: (snaps: WrappedSnapshot[]) => void;
}

const DEMO_PREVIEW = createDemoReport();

export function LandingView({
  lang,
  themeId,
  onThemeChange,
  onLoadDemo,
  onImportSnapshots,
}: LandingViewProps) {
  const t = COPY[lang];
  const theme = THEMES[themeId];
  const isDark = theme.isDark;
  const inputRef = useRef<HTMLInputElement>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const parsed: WrappedSnapshot[] = [];
    for (const f of Array.from(files)) {
      try {
        const text = await f.text();
        const res = parseUploadedFile(f.name, text);
        parsed.push(res.snapshot);
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : t.drawerError}`);
      }
    }
    if (parsed.length > 0) {
      onImportSnapshots(parsed);
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.04] border border-white/10 rounded-3xl backdrop-blur-xl'
    : themeId === 3
      ? 'bg-white/90 border-2 border-[#111111] shadow-[8px_8px_0px_#111111]'
      : 'bg-white/85 border border-slate-200 rounded-3xl shadow-sm backdrop-blur-xl';

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 sm:py-16 space-y-12">
      {/* Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-mono-tech border border-current/15">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            <span>100% LOCAL · ZERO SERVER · OPEN SOURCE</span>
          </div>

          <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">
            {t.brand}
            <span className="block text-2xl sm:text-3xl font-semibold opacity-75 mt-2">
              {t.tagline}
            </span>
          </h1>

          <p className="text-sm sm:text-base opacity-75 leading-relaxed max-w-2xl">
            {t.heroSub}
          </p>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-6 py-3.5 rounded-2xl text-sm font-bold text-white flex items-center gap-2 shadow-xl transition hover:brightness-110 cursor-pointer"
              style={{ backgroundColor: theme.accentHex }}
            >
              <Sparkles className="w-4 h-4" />
              <span>{t.tryDemo}</span>
            </button>

            <div className="flex items-center gap-1.5 p-1.5 rounded-2xl border border-current/15">
              {([1, 2, 3, 4] as ThemeId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onThemeChange(id)}
                  title={lang === 'zh' ? THEMES[id].nameZh : THEMES[id].nameEn}
                  className={`w-7 h-7 rounded-xl transition cursor-pointer ${
                    themeId === id ? 'ring-2 ring-offset-2 ring-violet-500 scale-105' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ background: THEMES[id].swatch }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Visual Emblem Teaser */}
        <div className={`lg:col-span-5 p-7 ${cardCls} flex flex-col items-center text-center relative overflow-hidden`}>
          <TokenFingerprint report={DEMO_PREVIEW} themeId={themeId} size={210} />
          <div className="mt-4 font-mono-tech text-xs uppercase tracking-[0.22em] opacity-60">
            4 COLLECTIBLE MATERIAL SKINS
          </div>
          <div className="mt-1.5 font-display text-lg font-bold">
            {lang === 'zh'
              ? '暗黑全息 · 算力小票 · 瑞士海报 · 磨砂白卡'
              : 'Obsidian Holo · Thermal Receipt · Swiss · Frosted'}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[11px] font-mono-tech opacity-75">
            {[
              'Claude Code',
              'Codex',
              'Gemini CLI',
              'Qwen Code',
              'Kimi CLI',
              'CodeBuddy',
              'Qoder',
              'Trae Agent',
              'DeepSeek dsh',
              'Antigravity',
              'OpenCode',
              'Cline/Roo/Kilo',
              'Pi',
              'Aider',
              'Magpie',
              'Cursor CSV',
            ].map((s) => (
              <span key={s} className="px-2 py-0.5 rounded-md bg-current/10">
                {s}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* CLI & Multi-File Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CLI Box */}
        <div className={`p-6 ${cardCls} space-y-4`}>
          <div className="flex items-center gap-2 font-display font-bold text-lg">
            <Terminal className="w-5 h-5" style={{ color: theme.accentHex }} />
            <span>{t.cliTitle}</span>
          </div>

          <div
            className={`flex items-center justify-between gap-2 px-4 py-3.5 rounded-2xl font-mono-tech text-sm ${
              isDark ? 'bg-black/50 border border-white/10' : 'bg-slate-900 text-zinc-100'
            }`}
          >
            <code>$ npx ai-token-wrapped</code>
            <button
              type="button"
              onClick={() => copyCommand('npx ai-token-wrapped')}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs flex items-center gap-1 cursor-pointer"
            >
              {copiedCmd === 'npx ai-token-wrapped' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCmd === 'npx ai-token-wrapped' ? t.copied : t.copy}</span>
            </button>
          </div>

          <div className="pt-1 space-y-2">
            <div className="text-xs opacity-70 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>{t.cliMergeHint}</span>
            </div>
            <div
              className={`p-3.5 rounded-2xl font-mono-tech text-xs space-y-1.5 overflow-x-auto ${
                isDark ? 'bg-black/40 border border-white/10 text-zinc-300' : 'bg-slate-900/95 text-zinc-200'
              }`}
            >
              <div># Machine A (Work Mac)</div>
              <div className="text-cyan-300">npx ai-token-wrapped --export mac.json --device &quot;MacBook Pro&quot;</div>
              <div className="pt-1"># Machine B (Merge with current machine)</div>
              <div className="text-violet-300">npx ai-token-wrapped --merge mac.json --device &quot;Home PC&quot;</div>
            </div>
          </div>
        </div>

        {/* Multi-file Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`p-6 ${cardCls} border-2 border-dashed flex flex-col items-center justify-center text-center cursor-pointer transition min-h-[240px] ${
            dragging ? 'ring-2 ring-violet-400 scale-[1.01]' : ''
          }`}
        >
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
            style={{ backgroundColor: `${theme.accentHex}22`, color: theme.accentHex }}
          >
            <Upload className="w-7 h-7" />
          </div>
          <div className="font-display font-bold text-lg">{t.dropTitle}</div>
          <p className="text-xs opacity-70 mt-2 max-w-md leading-relaxed">{t.dropSub}</p>
          {error && (
            <div className="mt-3 text-xs text-rose-400 font-mono-tech bg-rose-500/10 px-3 py-1.5 rounded-lg">
              {error}
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".json,.jsonl,.csv"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </div>
  );
}
