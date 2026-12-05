import { forwardRef, useState } from 'react';
import type { WrappedReport } from '@ai-token-wrapped/core';
import {
  COPY,
  formatClock,
  formatCount,
  formatDurationMin,
  formatTokens,
  formatUsd,
  type Lang,
} from '../lib/i18n';
import type { ThemeId } from '../lib/themes';
import { BadgeIcon, RARITY_META } from './BadgeWall';
import { HeatmapGrid } from './HeatmapGrid';
import { TokenFingerprint } from './TokenFingerprint';

export type PosterRatio = 'portrait' | 'landscape';

export interface PosterCardProps {
  report: WrappedReport;
  themeId: ThemeId;
  lang: Lang;
  ratio: PosterRatio;
  username: string;
  showCost: boolean;
  showDevices: boolean;
  showClients?: boolean;
  interactiveTilt?: boolean;
  exporting?: boolean;
}

/** Deterministic SVG barcode for Thermal Receipt skin */
function ReceiptBarcode({ seed }: { seed: string }) {
  const bars: Array<{ x: number; w: number }> = [];
  let x = 0;
  for (let i = 0; i < 48; i++) {
    const code = seed.charCodeAt(i % seed.length) + i * 17;
    const w = (code % 3) + 1;
    if (i % 2 === 0) bars.push({ x, w });
    x += w + 1.2;
  }
  return (
    <svg viewBox={`0 0 ${x.toFixed(0)} 28`} className="w-full h-7" fill="currentColor" aria-hidden="true">
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y={0} width={b.w} height={28} />
      ))}
    </svg>
  );
}

/** Authentic serrated tear edge for Thermal Receipt skin */
function ReceiptTearEdge({ flip = false }: { flip?: boolean }) {
  const teeth = 36;
  const pts: string[] = [];
  const step = 360 / teeth;
  if (!flip) {
    pts.push('0,10');
    for (let i = 0; i < teeth; i++) {
      pts.push(`${(i * step + step / 2).toFixed(1)},0`);
      pts.push(`${((i + 1) * step).toFixed(1)},10`);
    }
  } else {
    pts.push('0,0');
    for (let i = 0; i < teeth; i++) {
      pts.push(`${(i * step + step / 2).toFixed(1)},10`);
      pts.push(`${((i + 1) * step).toFixed(1)},0`);
    }
  }
  return (
    <svg viewBox="0 0 360 10" preserveAspectRatio="none" className="w-full h-2.5 block" aria-hidden="true">
      <polygon points={pts.join(' ')} fill="#faf7f0" />
    </svg>
  );
}

export const PosterCard = forwardRef<HTMLDivElement, PosterCardProps>(function PosterCard(
  {
    report,
    themeId,
    lang,
    ratio,
    username,
    showCost,
    showDevices,
    showClients = true,
    interactiveTilt = true,
    exporting = false,
  },
  ref,
) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const t = COPY[lang];
  const yearLabel = report.year === 'all' ? 'ALL TIME' : String(report.year);
  const top3 = report.topModels.slice(0, 3);
  const top3Clients = report.topAgents.slice(0, 3);
  const top3Badges = report.badgeSummary.topUnlocked.slice(0, 3);
  const latestNightStr = report.records.latestNight
    ? formatClock(report.records.latestNight.hour, report.records.latestNight.minute)
    : `${formatClock(report.rhythm.peakHour, 0)}`;
  const marathonStr = report.records.longestMarathon
    ? formatDurationMin(report.records.longestMarathon.durationMinutes, lang)
    : `${report.streaks.longestDays}${lang === 'zh' ? '天' : 'd'}`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactiveTilt || exporting) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 9,
      ry: (px - 0.5) * 9,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const tiltStyle =
    interactiveTilt && !exporting
      ? {
          transform: `perspective(1100px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
          transition: tilt.active ? 'transform 80ms ease-out' : 'transform 450ms cubic-bezier(0.22,1,0.36,1)',
        }
      : undefined;

  const isLandscape = ratio === 'landscape';
  const sizeClass = isLandscape
    ? 'w-[740px] max-w-full min-h-[410px]'
    : 'w-[410px] max-w-full min-h-[630px]';

  // =========================================================================
  // SKIN 2: THERMAL RECEIPT — Viral AI Compute Receipt Aesthetic
  // =========================================================================
  if (themeId === 2) {
    return (
      <div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={tiltStyle}
        className="inline-block select-none"
      >
        <div
          ref={ref}
          className={`${isLandscape ? 'w-[740px]' : 'w-[410px]'} max-w-full text-[#1a1815] font-mono-tech drop-shadow-[0_24px_50px_rgba(24,21,18,0.22)]`}
        >
          <ReceiptTearEdge />
          <div className="bg-[#faf7f0] paper-grain px-6 py-5 relative">
            {/* Header */}
            <div className="text-center border-b border-dashed border-stone-400 pb-3">
              <div className="text-[10px] tracking-[0.28em] uppercase text-stone-500">
                AI COMPUTE RECEIPT · #{report.snapshot.snapshotId.slice(0, 8).toUpperCase()}
              </div>
              <div className="mt-1 text-xl font-bold tracking-tight uppercase">
                AI TOKEN WRAPPED {yearLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-600 flex items-center justify-center gap-2 flex-wrap">
                <span>CUST: {username || 'AI DEVELOPER'}</span>
                <span>·</span>
                <span>{report.tier.code}</span>
                {showDevices && report.devices.length > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      {report.devices.length} {lang === 'zh' ? '台设备' : 'DEV'}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Main body: Portrait vs Landscape split */}
            <div className={isLandscape ? 'grid grid-cols-12 gap-5 py-4 items-center' : 'py-4 space-y-4'}>
              {/* Left / Top: Total & Fingerprint */}
              <div className={isLandscape ? 'col-span-5 border-r border-dashed border-stone-400 pr-4' : ''}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-stone-500">
                      {lang === 'zh' ? '年度总消耗' : 'TOTAL TOKENS'}
                    </div>
                    <div className="text-4xl font-extrabold tracking-tighter leading-none mt-1">
                      {formatTokens(report.totals.totalTokens)}
                    </div>
                    <div className="text-[11px] text-stone-600 mt-1.5">
                      {formatCount(report.totals.requests)} {lang === 'zh' ? '次调用' : 'CALLS'} ·{' '}
                      {(report.totals.cacheHitRate * 100).toFixed(1)}% CACHE
                    </div>
                  </div>
                  <TokenFingerprint report={report} themeId={2} size={84} className="shrink-0" />
                </div>

                {/* Mini 365 heatmap */}
                <div className="mt-3 pt-3 border-t border-dashed border-stone-300">
                  <div className="flex justify-between text-[9px] uppercase tracking-wider text-stone-500 mb-1">
                    <span>{lang === 'zh' ? '365天算力轨迹' : '365D ACTIVITY'}</span>
                    <span>
                      {report.totals.activeDays}d · STREAK {report.streaks.longestDays}d
                    </span>
                  </div>
                  <HeatmapGrid cells={report.heatmap} themeId={2} lang={lang} compact />
                </div>
              </div>

              {/* Right / Bottom: Itemized models + records */}
              <div className={isLandscape ? 'col-span-7 space-y-3' : 'space-y-3'}>
                <div className="border-t border-b border-dashed border-stone-400 py-2.5 space-y-1.5 text-[11px]">
                  <div className="flex justify-between text-[10px] text-stone-500 uppercase">
                    <span>ITEM / MODEL</span>
                    <span>TOKENS / SHARE</span>
                  </div>
                  {top3.map((m, i) => (
                    <div key={m.name} className="flex justify-between gap-2">
                      <span className="truncate font-semibold">
                        0{i + 1} {m.name}
                      </span>
                      <span className="shrink-0">
                        {formatTokens(m.tokens)} ({Math.round(m.share * 100)}%)
                      </span>
                    </div>
                  ))}
                  {showCost && (
                    <div className="pt-1.5 mt-1.5 border-t border-dotted border-stone-300 space-y-1">
                      <div className="flex justify-between">
                        <span>{lang === 'zh' ? '估算等效 API 价值' : 'EST. API VALUE'}</span>
                        <span className="font-bold">{formatUsd(report.totals.estimatedCostUsd)}</span>
                      </div>
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span>{lang === 'zh' ? 'PROMPT CACHE 立省' : 'CACHE REBATE'}</span>
                        <span>-{formatUsd(report.totals.cacheSavingsUsd)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Clients strip on Receipt */}
                {showClients && top3Clients.length > 0 && (
                  <div className="border-b border-dashed border-stone-300 pb-2 text-[10px]">
                    <div className="text-[9px] uppercase text-stone-500 mb-1">
                      {lang === 'zh' ? '常用客户端 / CLIENTS' : 'TOP CLIENTS'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {top3Clients.map((c) => (
                        <span
                          key={c.name}
                          className="px-1.5 py-0.5 bg-stone-200/80 text-stone-800 font-semibold"
                        >
                          {c.name} {Math.round(c.share * 100)}%
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Extreme records */}
                <div className="grid grid-cols-3 gap-2 text-center bg-stone-200/60 py-2 px-2 rounded-sm">
                  <div>
                    <div className="text-[9px] uppercase text-stone-500">
                      {lang === 'zh' ? '最晚熬夜' : 'LATEST'}
                    </div>
                    <div className="text-xs font-bold mt-0.5">{latestNightStr}</div>
                  </div>
                  <div className="border-x border-stone-300">
                    <div className="text-[9px] uppercase text-stone-500">
                      {lang === 'zh' ? '最长心流' : 'MARATHON'}
                    </div>
                    <div className="text-xs font-bold mt-0.5">{marathonStr}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-stone-500">
                      {lang === 'zh' ? '最肝单日' : 'PEAK DAY'}
                    </div>
                    <div className="text-xs font-bold mt-0.5">
                      {report.streaks.peakDay ? formatTokens(report.streaks.peakDay.tokens) : '-'}
                    </div>
                  </div>
                </div>

                {/* Top Badges + Count on Receipt */}
                {top3Badges.length > 0 && (
                  <div className="border-t border-dashed border-stone-300 pt-2">
                    <div className="flex justify-between text-[9px] uppercase text-stone-500 mb-1">
                      <span>{lang === 'zh' ? '成就勋章' : 'BADGES'}</span>
                      <span className="font-bold text-stone-800">
                        {report.badgeSummary.unlockedCount}/{report.badgeSummary.totalCount}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {top3Badges.map((b) => (
                        <span
                          key={b.id}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-stone-500 text-[10px] font-bold"
                        >
                          <BadgeIcon icon={b.icon} className="w-2.5 h-2.5" />
                          <span>{lang === 'zh' ? b.titleZh : b.titleEn}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Persona stamp */}
                <div className="text-center pt-1">
                  <span className="inline-block border-2 border-stone-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-widest">
                    {lang === 'zh' ? report.persona.titleZh : report.persona.titleEn}
                  </span>
                  <p className="text-[10px] text-stone-600 mt-1.5 leading-relaxed">
                    “{lang === 'zh' ? report.persona.roastZh : report.persona.roastEn}”
                  </p>
                </div>
              </div>
            </div>

            {/* Barcode Footer */}
            <div className="border-t border-dashed border-stone-400 pt-3 text-center">
              <div className="max-w-[260px] mx-auto text-stone-900">
                <ReceiptBarcode seed={report.snapshot.snapshotId + report.persona.id} />
              </div>
              <div className="mt-1.5 text-[10px] tracking-widest text-stone-600 font-semibold">
                RUN: npx ai-token-wrapped
              </div>
            </div>
          </div>
          <ReceiptTearEdge flip />
        </div>
      </div>
    );
  }

  // =========================================================================
  // SKINS 1 (OBSIDIAN HOLO), 3 (SWISS EDITORIAL), 4 (FROSTED STUDIO)
  // =========================================================================
  const isObsidian = themeId === 1;
  const isSwiss = themeId === 3;
  const isFrosted = themeId === 4;

  const containerCls = isObsidian
    ? 'bg-[#090b12] text-zinc-100 border border-white/15 shadow-[0_30px_90px_rgba(88,28,135,0.42)] holo-grid rounded-[28px]'
    : isSwiss
      ? 'bg-[#f4efe6] text-[#111111] border-[3px] border-[#111111] shadow-[12px_12px_0px_#111111] swiss-grid rounded-none'
      : 'bg-gradient-to-br from-white via-[#f7f9ff] to-[#eef2ff] text-slate-900 border border-slate-200/90 shadow-[0_28px_70px_rgba(79,70,229,0.16)] rounded-[28px]';

  const cardSurfaceCls = isObsidian
    ? 'bg-white/[0.045] border border-white/10 rounded-2xl'
    : isSwiss
      ? 'bg-white/85 border-2 border-[#111111] rounded-none'
      : 'bg-white/80 border border-slate-200/80 rounded-2xl shadow-sm';

  const mutedTextCls = isObsidian
    ? 'text-zinc-400'
    : isSwiss
      ? 'text-neutral-600'
      : 'text-slate-500';

  const accentBadgeCls = isObsidian
    ? 'bg-gradient-to-r from-violet-500/20 to-cyan-500/20 border border-violet-400/40 text-violet-200 rounded-full'
    : isSwiss
      ? 'bg-[#ff3b1f] text-white border-2 border-[#111111] rounded-none font-bold'
      : 'bg-indigo-600/10 text-indigo-700 border border-indigo-200 rounded-full';

  const barColors = isObsidian
    ? ['#c084fc', '#38bdf8', '#34d399']
    : isSwiss
      ? ['#ff3b1f', '#111111', '#0047ff']
      : ['#4f46e5', '#0ea5e9', '#8b5cf6'];

  const totalMetricClass = isObsidian
    ? 'bg-gradient-to-r from-white via-violet-200 to-cyan-200 bg-clip-text text-transparent'
    : isSwiss
      ? 'text-[#111111]'
      : 'bg-gradient-to-r from-slate-900 via-indigo-900 to-sky-700 bg-clip-text text-transparent';

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={tiltStyle}
      className="inline-block select-none"
    >
      <div
        ref={ref}
        className={`${sizeClass} ${containerCls} relative overflow-hidden p-6 flex flex-col justify-between`}
      >
        {/* Ambient lighting accents */}
        {isObsidian && (
          <>
            <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-violet-600/25 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-cyan-500/20 blur-3xl" />
            {interactiveTilt && !exporting && tilt.active && (
              <div
                className="pointer-events-none absolute inset-0 opacity-60 transition-opacity"
                style={{
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.16), transparent 55%)`,
                }}
              />
            )}
          </>
        )}
        {isFrosted && (
          <>
            <div className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full bg-indigo-200/50 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-sky-200/50 blur-3xl" />
          </>
        )}

        {/* TOP BAR */}
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] font-mono-tech uppercase tracking-[0.22em] px-2.5 py-0.5 ${accentBadgeCls}`}
              >
                {report.tier.code}
              </span>
              {showDevices && report.devices.length > 1 && (
                <span className={`text-[10px] font-mono-tech uppercase tracking-wider ${mutedTextCls}`}>
                  {report.devices.length} {lang === 'zh' ? '台设备合并' : 'DEVICES'}
                </span>
              )}
            </div>
            <div className={`mt-2 text-xs font-mono-tech uppercase tracking-[0.18em] ${mutedTextCls}`}>
              AI TOKEN WRAPPED · {yearLabel}
            </div>
            <div className="text-lg font-bold tracking-tight mt-0.5 truncate max-w-[230px]">
              {username || 'AI Developer'}
            </div>
          </div>

          <div className="flex flex-col items-end">
            <TokenFingerprint
              report={report}
              themeId={themeId}
              size={isLandscape ? 88 : 96}
              className="shrink-0"
            />
          </div>
        </div>

        {/* BODY: Portrait vs Landscape */}
        <div
          className={`relative z-10 my-4 ${
            isLandscape ? 'grid grid-cols-12 gap-5 items-end' : 'space-y-4'
          }`}
        >
          {/* Hero Total + Persona */}
          <div className={isLandscape ? 'col-span-6 space-y-3' : 'space-y-3'}>
            <div>
              <div className={`text-[11px] font-mono-tech uppercase tracking-[0.18em] ${mutedTextCls}`}>
                {lang === 'zh' ? '年度总 TOKEN 吞吐' : 'ANNUAL TOKEN VOLUME'}
              </div>
              <div
                className={`font-display font-extrabold tracking-tight leading-none mt-1 ${
                  isLandscape ? 'text-6xl' : 'text-[58px]'
                } ${totalMetricClass}`}
              >
                {formatTokens(report.totals.totalTokens)}
              </div>
              <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tech ${mutedTextCls}`}>
                <span>
                  {formatCount(report.totals.requests)} {lang === 'zh' ? '次调用' : 'reqs'}
                </span>
                <span>·</span>
                <span>
                  {(report.totals.cacheHitRate * 100).toFixed(1)}% {lang === 'zh' ? '缓存命中' : 'cache'}
                </span>
                {report.totals.avgOutputTps && (
                  <>
                    <span>·</span>
                    <span>{Math.round(report.totals.avgOutputTps)} tok/s</span>
                  </>
                )}
              </div>
            </div>

            {/* Persona Quote Box */}
            <div className={`p-3.5 ${cardSurfaceCls}`}>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-bold ${
                    isSwiss ? 'font-serif-editorial text-lg italic tracking-normal' : 'font-display'
                  }`}
                >
                  {lang === 'zh' ? report.persona.titleZh : report.persona.titleEn}
                </span>
                <span className={`text-[10px] font-mono-tech ${mutedTextCls}`}>
                  {report.persona.badgeCode}
                </span>
              </div>
              <p className={`text-xs mt-1 leading-relaxed ${mutedTextCls}`}>
                “{lang === 'zh' ? report.persona.roastZh : report.persona.roastEn}”
              </p>
            </div>

            {/* 3 Golden Focal Highlights */}
            <div className="grid grid-cols-3 gap-2">
              <div className={`p-2.5 ${cardSurfaceCls}`}>
                <div className={`text-[10px] ${mutedTextCls}`}>
                  {showCost
                    ? lang === 'zh'
                      ? '缓存省下'
                      : 'Cache Saved'
                    : lang === 'zh'
                      ? '活跃天数'
                      : 'Active Days'}
                </div>
                <div className="text-sm font-bold font-mono-tech mt-0.5 truncate">
                  {showCost
                    ? formatUsd(report.totals.cacheSavingsUsd)
                    : `${report.totals.activeDays}${lang === 'zh' ? '天' : 'd'}`}
                </div>
                <div className={`text-[9px] font-mono-tech truncate ${mutedTextCls}`}>
                  {showCost
                    ? `${lang === 'zh' ? '估值' : 'Val'} ${formatUsd(report.totals.estimatedCostUsd)}`
                    : `${report.totals.distinctModels} ${lang === 'zh' ? '模型' : 'models'}`}
                </div>
              </div>

              <div className={`p-2.5 ${cardSurfaceCls}`}>
                <div className={`text-[10px] ${mutedTextCls}`}>
                  {lang === 'zh' ? '最长连胜' : 'Streak'}
                </div>
                <div className="text-sm font-bold font-mono-tech mt-0.5">
                  {report.streaks.longestDays} {lang === 'zh' ? '天' : 'days'}
                </div>
                <div className={`text-[9px] font-mono-tech truncate ${mutedTextCls}`}>
                  {lang === 'zh' ? '心流' : 'Flow'} {marathonStr}
                </div>
              </div>

              <div className={`p-2.5 ${cardSurfaceCls}`}>
                <div className={`text-[10px] ${mutedTextCls}`}>
                  {lang === 'zh' ? '最晚时刻' : 'Latest'}
                </div>
                <div className="text-sm font-bold font-mono-tech mt-0.5">{latestNightStr}</div>
                <div className={`text-[9px] font-mono-tech truncate ${mutedTextCls}`}>
                  {lang === 'zh' ? '峰值' : 'Peak'}{' '}
                  {report.streaks.peakDay ? formatTokens(report.streaks.peakDay.tokens) : '-'}
                </div>
              </div>
            </div>
          </div>

          {/* Right / Bottom: Mini Heatmap + Top 3 Models */}
          <div className={isLandscape ? 'col-span-6 space-y-3' : 'space-y-3'}>
            <div className={`p-3 ${cardSurfaceCls}`}>
              <div className="flex items-center justify-between text-[10px] font-mono-tech mb-1.5">
                <span className={`uppercase tracking-wider ${mutedTextCls}`}>
                  {lang === 'zh' ? '全年 365 天热力星图' : '365-DAY TOKEN HEATMAP'}
                </span>
                <span className="font-semibold">
                  {report.totals.activeDays} {lang === 'zh' ? '天点亮' : 'active'}
                </span>
              </div>
              <HeatmapGrid cells={report.heatmap} themeId={themeId} lang={lang} compact />
            </div>

            <div className={`p-3 ${cardSurfaceCls} space-y-2`}>
              <div className={`text-[10px] font-mono-tech uppercase tracking-wider ${mutedTextCls}`}>
                {lang === 'zh' ? 'TOP 3 本命模型' : 'TOP 3 MODELS'}
              </div>
              {top3.map((m, i) => (
                <div key={m.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono-tech">
                    <span className="truncate font-semibold max-w-[195px]">{m.name}</span>
                    <span className={mutedTextCls}>
                      {formatTokens(m.tokens)} · {Math.round(m.share * 100)}%
                    </span>
                  </div>
                  <div
                    className={`h-1.5 w-full overflow-hidden ${
                      isSwiss ? 'bg-black/10 rounded-none' : isObsidian ? 'bg-white/10 rounded-full' : 'bg-slate-200 rounded-full'
                    }`}
                  >
                    <div
                      className={isSwiss ? 'h-full' : 'h-full rounded-full'}
                      style={{
                        width: `${Math.max(4, Math.round(m.share * 100))}%`,
                        backgroundColor: barColors[i % barColors.length],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Compact Clients + Unlocked Badges Row */}
            {(showClients && top3Clients.length > 0) || top3Badges.length > 0 ? (
              <div className={`p-3 ${cardSurfaceCls} space-y-2.5`}>
                {showClients && top3Clients.length > 0 && (
                  <div>
                    <div className={`text-[10px] font-mono-tech uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
                      {lang === 'zh' ? '常用客户端' : 'TOP CLIENTS'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {top3Clients.map((c) => (
                        <span
                          key={c.name}
                          className={`text-[10px] font-mono-tech px-2 py-0.5 font-semibold ${
                            isSwiss
                              ? 'bg-[#111111] text-[#f4efe6] rounded-none'
                              : isObsidian
                                ? 'bg-white/10 text-zinc-100 rounded-md'
                                : 'bg-slate-900/10 text-slate-800 rounded-md'
                          }`}
                        >
                          {c.name} {Math.round(c.share * 100)}%
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {top3Badges.length > 0 && (
                  <div className={showClients && top3Clients.length > 0 ? 'pt-2 border-t border-current/10' : ''}>
                    <div className="flex items-center justify-between text-[10px] font-mono-tech mb-1.5">
                      <span className={`uppercase tracking-wider ${mutedTextCls}`}>
                        {lang === 'zh' ? '精选成就勋章' : 'TOP BADGES'}
                      </span>
                      <span className="font-bold">
                        {report.badgeSummary.unlockedCount}/{report.badgeSummary.totalCount}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {top3Badges.map((b) => {
                        const rMeta = RARITY_META[b.rarity];
                        return (
                          <span
                            key={b.id}
                            className={`inline-flex items-center gap-1 text-[10px] font-mono-tech font-semibold px-2 py-0.5 border ${
                              isSwiss ? 'rounded-none' : 'rounded-full'
                            } ${isObsidian ? rMeta.bgDark : rMeta.bgLight}`}
                          >
                            <BadgeIcon icon={b.icon} className="w-2.5 h-2.5" />
                            <span>{lang === 'zh' ? b.titleZh : b.titleEn}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* FOOTER VIRAL COMMAND WATERMARK */}
        <div
          className={`relative z-10 pt-3 flex items-center justify-between text-[11px] font-mono-tech border-t ${
            isObsidian
              ? 'border-white/10 text-zinc-400'
              : isSwiss
                ? 'border-[#111111] text-[#111111] font-bold'
                : 'border-slate-200 text-slate-500'
          }`}
        >
          <span>{t.brand}</span>
          <span
            className={`px-2 py-0.5 ${
              isObsidian
                ? 'bg-white/10 text-zinc-200 rounded-md'
                : isSwiss
                  ? 'bg-[#111111] text-[#f4efe6]'
                  : 'bg-slate-900 text-white rounded-md'
            }`}
          >
            $ npx ai-token-wrapped
          </span>
        </div>
      </div>
    </div>
  );
});
