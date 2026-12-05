import { toPng } from 'html-to-image';
import {
  Check,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Laptop,
  Link2,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { encodeSnapshotToHash, type WrappedReport } from '@ai-token-wrapped/core';
import { COPY, type Lang } from '../lib/i18n';
import { soundEngine } from '../lib/sound';
import { THEMES, type ThemeId } from '../lib/themes';
import { PosterCard, type PosterRatio } from './PosterCard';

interface PosterStudioProps {
  report: WrappedReport;
  themeId: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  lang: Lang;
  username: string;
  onUsernameChange: (name: string) => void;
}

export function PosterStudio({
  report,
  themeId,
  onThemeChange,
  lang,
  username,
  onUsernameChange,
}: PosterStudioProps) {
  const t = COPY[lang];
  const cardRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<PosterRatio>('portrait');
  const [showCost, setShowCost] = useState(true);
  const [showDevices, setShowDevices] = useState(true);
  const [showClients, setShowClients] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const isDark = THEMES[themeId].isDark;
  const panelCls = isDark
    ? 'bg-white/[0.04] border border-white/10 text-zinc-100'
    : 'bg-white/80 border border-black/10 text-slate-900 shadow-sm';
  const btnGhostCls = isDark
    ? 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200'
    : 'bg-black/[0.04] hover:bg-black/[0.08] border border-black/10 text-slate-800';

  const handleDownloadPng = async () => {
    if (!cardRef.current || exporting) return;
    soundEngine.playTick();
    setExporting(true);
    // Allow 1 animation frame so 3D tilt resets cleanly to flat before capture
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      const dataUrl = await toPng(cardRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: themeId === 1 ? '#090b12' : themeId === 2 ? undefined : themeId === 3 ? '#f4efe6' : '#ffffff',
      });
      const a = document.createElement('a');
      a.download = `ai-token-wrapped-${report.year}-${THEMES[themeId].key}-${ratio}.png`;
      a.href = dataUrl;
      a.click();
    } catch (err) {
      console.error('PNG export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const PUBLIC_SHARE_BASE_URL = 'https://leeween.github.io/ai-token-wrapped/';

  const handleCopyShareLink = async () => {
    soundEngine.playTick();
    const snapWithName = { ...report.snapshot, username: username.trim() || undefined };
    const encoded = encodeSnapshotToHash(snapWithName);
    const isLocal =
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost' ||
      window.location.protocol === 'file:';
    const base = isLocal
      ? PUBLIC_SHARE_BASE_URL
      : `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#d=${encoded}&theme=${themeId}&lang=${lang}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2600);
    } catch {
      window.location.hash = `d=${encoded}&theme=${themeId}&lang=${lang}`;
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2600);
    }
  };

  const handleExportJson = () => {
    soundEngine.playTick();
    const snapWithName = { ...report.snapshot, username: username.trim() || undefined };
    const blob = new Blob([JSON.stringify(snapWithName, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = `ai-token-wrapped-${report.year}-snapshot.json`;
    a.href = url;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={
        ratio === 'landscape'
          ? 'w-full max-w-5xl mx-auto flex flex-col items-center gap-6'
          : 'w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start'
      }
    >
      {/* Preview Canvas */}
      <div
        className={
          ratio === 'landscape'
            ? 'w-full flex flex-col items-center justify-center py-2 overflow-x-auto'
            : 'lg:col-span-7 flex flex-col items-center justify-center py-1'
        }
      >
        <PosterCard
          ref={cardRef}
          report={report}
          themeId={themeId}
          lang={lang}
          ratio={ratio}
          username={username}
          showCost={showCost}
          showDevices={showDevices}
          showClients={showClients}
          interactiveTilt
          exporting={exporting}
        />
      </div>

      {/* Controls Sidebar / Bar */}
      <div
        className={`${
          ratio === 'landscape'
            ? 'w-full max-w-[760px] grid grid-cols-1 md:grid-cols-2 gap-5'
            : 'lg:col-span-5 space-y-5'
        } rounded-3xl p-5 sm:p-6 backdrop-blur-xl ${panelCls}`}
      >
        {/* Left group in landscape: Skins + Aspect Ratio */}
        <div className="space-y-4">
        {/* 4 Collectible Skins */}
        <div>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 mb-2.5">
            {t.skinLabel}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {([1, 2, 3, 4] as ThemeId[]).map((id) => {
              const meta = THEMES[id];
              const active = themeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick();
                    onThemeChange(id);
                  }}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? isDark
                        ? 'border-violet-400 bg-violet-500/20 ring-1 ring-violet-400/50'
                        : 'border-black bg-black text-white'
                      : isDark
                        ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                        : 'border-black/10 bg-black/[0.02] hover:bg-black/[0.06]'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-lg shrink-0 border border-black/20 shadow-inner"
                    style={{ background: meta.swatch }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {lang === 'zh' ? meta.nameZh : meta.nameEn}
                    </div>
                    <div className="text-[10px] opacity-65 font-mono-tech">theme={id}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Aspect Ratio */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTick();
              setRatio('portrait');
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
              ratio === 'portrait'
                ? isDark
                  ? 'bg-white text-black border-white'
                  : 'bg-black text-white border-black'
                : btnGhostCls
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{t.ratioPortrait}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playTick();
              setRatio('landscape');
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
              ratio === 'landscape'
                ? isDark
                  ? 'bg-white text-black border-white'
                  : 'bg-black text-white border-black'
                : btnGhostCls
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{t.ratioLandscape}</span>
          </button>
        </div>

        </div>

        {/* Right group in landscape: Handle + Privacy + Actions */}
        <div className="space-y-4 flex flex-col justify-between">
        {/* Custom Handle + Privacy Toggles */}
        <div className="space-y-2.5">
          <input
            type="text"
            value={username}
            maxLength={32}
            onChange={(e) => onUsernameChange(e.target.value)}
            placeholder={t.namePlaceholder}
            className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-mono-tech outline-none border transition ${
              isDark
                ? 'bg-black/40 border-white/15 focus:border-violet-400 text-white placeholder:text-zinc-500'
                : 'bg-white border-black/15 focus:border-black text-slate-900 placeholder:text-slate-400'
            }`}
          />
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setShowCost((v) => !v)}
              className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11px] font-medium transition cursor-pointer ${btnGhostCls}`}
            >
              {showCost ? <Eye className="w-3.5 h-3.5 shrink-0" /> : <EyeOff className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{showCost ? t.hideCost : t.showCost}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDevices((v) => !v)}
              className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11px] font-medium transition cursor-pointer ${btnGhostCls}`}
            >
              <Laptop className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{showDevices ? t.hideDevices : t.showDevices}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowClients((v) => !v)}
              className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11px] font-medium transition cursor-pointer ${btnGhostCls}`}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{showClients ? t.hideClients : t.showClients}</span>
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadPng}
            className={`w-full py-3.5 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition shadow-lg cursor-pointer disabled:opacity-60 ${
              themeId === 3
                ? 'bg-[#ff3b1f] hover:bg-[#e63318] text-white'
                : isDark
                  ? 'bg-gradient-to-r from-violet-500 to-cyan-500 hover:brightness-110 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? t.downloading : t.downloadPng}</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${btnGhostCls}`}
            >
              {shareCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{shareCopied ? t.copied : t.copyShareLink}</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${btnGhostCls}`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>{t.exportJson}</span>
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
