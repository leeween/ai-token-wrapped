import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Flame,
  Gauge,
  Gift,
  Laptop,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Wrench,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { WrappedReport } from '@ai-token-wrapped/core';
import {
  COPY,
  formatBytes,
  formatClock,
  formatCount,
  formatDurationMin,
  formatSourceLabel,
  formatTokens,
  formatUsd,
  formatWeekday,
  type Lang,
} from '../lib/i18n';
import { soundEngine } from '../lib/sound';
import { THEMES, type ThemeId } from '../lib/themes';
import { AnimatedNumber } from './AnimatedNumber';
import { BadgeWall } from './BadgeWall';
import { HeatmapGrid } from './HeatmapGrid';
import { PosterStudio } from './PosterStudio';
import { TokenFingerprint } from './TokenFingerprint';

interface StoryPlayerProps {
  report: WrappedReport;
  themeId: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  lang: Lang;
  username: string;
  onUsernameChange: (name: string) => void;
  initialSlide?: number;
}

const TOTAL_SLIDES = 10;

export function StoryPlayer({
  report,
  themeId,
  onThemeChange,
  lang,
  username,
  onUsernameChange,
  initialSlide = 0,
}: StoryPlayerProps) {
  const [slide, setSlide] = useState(initialSlide);
  const [direction, setDirection] = useState(1);
  const t = COPY[lang];
  const theme = THEMES[themeId];
  const isDark = theme.isDark;

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_SLIDES - 1, next));
      if (clamped === slide) return;
      setDirection(clamped > slide ? 1 : -1);
      setSlide(clamped);
      if (clamped === 7 || clamped === 8 || clamped === 9) soundEngine.playReveal();
      else soundEngine.playTick();
    },
    [slide],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goTo(slide + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(slide - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slide, goTo]);

  const cardCls = isDark
    ? 'bg-white/[0.045] border border-white/10 backdrop-blur-xl rounded-3xl'
    : themeId === 3
      ? 'bg-white/90 border-2 border-[#111111] shadow-[6px_6px_0px_#111111] rounded-none'
      : 'bg-white/85 border border-black/10 shadow-sm backdrop-blur-xl rounded-3xl';

  const pillCls = isDark
    ? 'bg-white/[0.08] border border-white/12 text-zinc-200'
    : themeId === 3
      ? 'bg-[#111111] text-[#f4efe6]'
      : 'bg-black/[0.06] border border-black/10 text-slate-800';

  const yearLabel = report.year === 'all' ? 'ALL TIME' : String(report.year);
  const sources = Object.keys(report.snapshot.sources);

  const renderSlide = () => {
    switch (slide) {
      // SLIDE 1: COVER
      case 0:
        return (
          <div className="max-w-3xl mx-auto text-center space-y-7 py-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-mono-tech uppercase tracking-[0.22em]"
              style={{
                backgroundColor: isDark ? 'rgba(168,85,247,0.16)' : 'rgba(0,0,0,0.06)',
                color: theme.accentHex,
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {t.s1Badge} · {yearLabel}
              </span>
            </motion.div>

            <motion.div
              initial={{ scale: 0.88, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.6 }}
              className="flex justify-center"
            >
              <TokenFingerprint report={report} themeId={themeId} size={186} />
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
              <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05]">
                {t.s1Title}
              </h1>
              <p className="mt-3 text-base sm:text-lg opacity-70 font-mono-tech">
                {username || report.username} · {report.tier.code}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28 }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left"
            >
              <div className={`p-4 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.s1First}</div>
                <div className="font-mono-tech font-bold text-sm mt-1">
                  {report.records.firstCall?.date ?? '-'}
                </div>
                <div className="text-[11px] opacity-60 truncate mt-0.5">
                  {report.records.firstCall?.model ?? ''}
                </div>
              </div>
              <div className={`p-4 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.s1Last}</div>
                <div className="font-mono-tech font-bold text-sm mt-1">
                  {report.records.lastCall?.date ?? '-'}
                </div>
                <div className="text-[11px] opacity-60 truncate mt-0.5">
                  {report.records.lastCall?.model ?? ''}
                </div>
              </div>
              <div className={`p-4 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.s1Sources}</div>
                <div className="font-mono-tech font-bold text-sm mt-1">
                  {sources.length}{' '}
                  {lang === 'zh' ? '个来源' : sources.length === 1 ? 'source' : 'sources'}
                </div>
                <div className="text-[11px] opacity-60 truncate mt-0.5">
                  {sources.map(formatSourceLabel).join(', ')}
                </div>
              </div>
              <div className={`p-4 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.s1Devices}</div>
                <div className="font-mono-tech font-bold text-sm mt-1">
                  {report.devices.length}{' '}
                  {lang === 'zh' ? '台设备' : report.devices.length === 1 ? 'device' : 'devices'}
                </div>
                <div className="text-[11px] opacity-60 truncate mt-0.5">
                  {report.devices.map((d) => d.deviceLabel).join(' + ')}
                </div>
              </div>
            </motion.div>

            <p className="text-xs font-mono-tech opacity-55 pt-2">{t.s1StartHint}</p>
          </div>
        );

      // SLIDE 2: TOTAL TOKENS & THINKING DEPTH
      case 1: {
        const tot = Math.max(1, report.totals.totalTokens);
        const pctIn = (report.totals.inputTokens / tot) * 100;
        const pctOut = (report.totals.outputTokens / tot) * 100;
        const pctCache = ((report.totals.cacheReadTokens + report.totals.cacheWriteTokens) / tot) * 100;
        return (
          <div className="max-w-4xl mx-auto space-y-7 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s2Badge}
              </div>
              <div className="text-xl sm:text-2xl opacity-80">{t.s2Title}</div>
              <div className="font-display font-extrabold text-6xl sm:text-8xl tracking-tight leading-none py-2">
                <AnimatedNumber value={report.totals.totalTokens} formatter={formatTokens} />
                <span className="text-2xl sm:text-3xl font-mono-tech opacity-60 ml-2">TOKENS</span>
              </div>
              <div className="text-sm font-mono-tech opacity-70">
                {t.s2Reqs}: <strong>{formatCount(report.totals.requests)}</strong>
              </div>
            </div>

            {/* Composition bar */}
            <div className={`p-5 ${cardCls} space-y-4`}>
              <div className="h-4 w-full rounded-full overflow-hidden flex bg-black/15">
                <div style={{ width: `${Math.max(2, pctIn)}%`, backgroundColor: theme.accentHex }} />
                <div style={{ width: `${Math.max(2, pctOut)}%`, backgroundColor: theme.secondaryHex }} />
                <div style={{ width: `${Math.max(2, pctCache)}%`, backgroundColor: '#10b981' }} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono-tech">
                <div>
                  <div className="text-xs opacity-65 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: theme.accentHex }} />
                    {t.s2Input}
                  </div>
                  <div className="text-xl font-bold mt-1">{formatTokens(report.totals.inputTokens)}</div>
                </div>
                <div>
                  <div className="text-xs opacity-65 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: theme.secondaryHex }} />
                    {t.s2Output}
                  </div>
                  <div className="text-xl font-bold mt-1">{formatTokens(report.totals.outputTokens)}</div>
                </div>
                <div>
                  <div className="text-xs opacity-65 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    {t.s2Cache}
                  </div>
                  <div className="text-xl font-bold mt-1">
                    {formatTokens(report.totals.cacheReadTokens + report.totals.cacheWriteTokens)}
                  </div>
                </div>
                <div>
                  <div className="text-xs opacity-65">{t.s2Reasoning}</div>
                  <div className="text-xl font-bold mt-1">
                    {report.totals.reasoningTokens > 0 ? formatTokens(report.totals.reasoningTokens) : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Efficiency & Density Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tech">
              <div className={`p-3.5 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.avgDaily}</div>
                <div className="text-lg font-bold mt-0.5">
                  {formatTokens(report.totals.avgDailyTokens)}
                </div>
              </div>
              <div className={`p-3.5 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.avgContext}</div>
                <div className="text-lg font-bold mt-0.5">
                  {formatTokens(report.totals.avgContextTokens)}
                </div>
              </div>
              <div className={`p-3.5 ${cardCls}`}>
                <div className="text-[11px] opacity-60">{t.ioRatio}</div>
                <div className="text-lg font-bold mt-0.5">
                  {report.totals.ioRatio !== null ? `${Math.round(report.totals.ioRatio)}:1` : '—'}
                </div>
              </div>
              <div className={`p-3.5 ${cardCls}`}>
                <div className="text-[11px] opacity-60">
                  {report.agentic.hasTrafficMetrics ? t.traffic : t.sessions}
                </div>
                <div className="text-lg font-bold mt-0.5">
                  {report.agentic.hasTrafficMetrics
                    ? formatBytes(report.agentic.totalTrafficBytes)
                    : report.sessions.hasSessionMetrics
                      ? formatCount(report.sessions.totalSessions)
                      : '—'}
                </div>
              </div>
            </div>

            {/* 3 Fun Analogies */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {report.analogies.map((a) => (
                <div key={a.id} className={`p-5 ${cardCls} text-center`}>
                  <div className="font-display text-3xl sm:text-4xl font-extrabold" style={{ color: theme.accentHex }}>
                    {a.value}
                  </div>
                  <div className="text-xs sm:text-sm opacity-75 mt-1.5">
                    {lang === 'zh' ? a.labelZh : a.labelEn}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      // SLIDE 3: CACHE ALCHEMY, VALUE & RESILIENCE
      case 2: {
        const hitPct = Math.round(report.totals.cacheHitRate * 1000) / 10;
        const circumference = 2 * Math.PI * 56;
        const dashOffset = circumference * (1 - report.totals.cacheHitRate);
        return (
          <div className="max-w-4xl mx-auto space-y-6 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s3Badge}
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
                {t.s3Title}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              {/* Circular Gauge */}
              <div className={`md:col-span-5 p-6 ${cardCls} flex flex-col items-center justify-center`}>
                <div className="relative w-40 h-40">
                  <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r="56"
                      stroke="currentColor"
                      strokeOpacity="0.12"
                      strokeWidth="12"
                      fill="none"
                    />
                    <motion.circle
                      cx="70"
                      cy="70"
                      r="56"
                      stroke={theme.accentHex}
                      strokeWidth="12"
                      strokeLinecap="round"
                      fill="none"
                      strokeDasharray={circumference}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{ strokeDashoffset: dashOffset }}
                      transition={{ duration: 1.1, ease: 'easeOut' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-3xl font-extrabold font-mono-tech">
                      {hitPct.toFixed(1)}%
                    </span>
                    <span className="text-[11px] opacity-65">{t.s3CacheRate}</span>
                  </div>
                </div>
              </div>

              {/* Value & Savings & Optional Wait / 429 */}
              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={`p-5 ${cardCls}`}>
                  <div className="text-xs opacity-65">{t.s3EstValue}</div>
                  <div className="font-display text-4xl font-extrabold font-mono-tech mt-2">
                    <AnimatedNumber value={report.totals.estimatedCostUsd} formatter={formatUsd} />
                  </div>
                  {report.totals.unpricedRequests > 0 && (
                    <div className="text-[11px] opacity-55 font-mono-tech mt-1">
                      +{formatCount(report.totals.unpricedRequests)}{' '}
                      {lang === 'zh' ? '次未计价调用' : 'unpriced calls'}
                    </div>
                  )}
                </div>

                <div className={`p-5 ${cardCls}`}>
                  <div className="text-xs opacity-65">{t.s3Saved}</div>
                  <div className="font-display text-4xl font-extrabold font-mono-tech mt-2 text-emerald-500">
                    <AnimatedNumber value={report.totals.cacheSavingsUsd} formatter={formatUsd} />
                  </div>
                  <div className="text-[11px] opacity-60 mt-1">
                    {formatTokens(report.totals.cacheReadTokens)} {lang === 'zh' ? '缓存读取' : 'cached reads'}
                  </div>
                </div>

                {report.totals.totalWaitHours >= 0.1 && (
                  <div className={`p-5 ${cardCls}`}>
                    <div className="text-xs opacity-65 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      {t.s3WaitHours}
                    </div>
                    <div className="font-display text-3xl font-extrabold font-mono-tech mt-1.5">
                      {report.totals.totalWaitHours.toFixed(1)} {t.s3HoursUnit}
                    </div>
                    {report.totals.avgTtftMs && (
                      <div className="text-[11px] opacity-60 font-mono-tech mt-1">
                        TTFT {(report.totals.avgTtftMs / 1000).toFixed(1)}s
                      </div>
                    )}
                  </div>
                )}

                {report.totals.hasReliabilityMetrics && (
                  <div className={`p-5 ${cardCls}`}>
                    <div className="text-xs opacity-65 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t.s3Survived429}
                    </div>
                    <div className="font-display text-3xl font-extrabold font-mono-tech mt-1.5">
                      {formatCount(report.records.rateLimited429 + report.records.retriedSuccess)}
                    </div>
                    <div className="text-[11px] opacity-60 font-mono-tech mt-1">
                      {t.s3SuccessRate}: {(report.totals.successRate * 100).toFixed(1)}%
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      // SLIDE 4: HEATMAP, STREAK, PEAK DAY & MARATHON
      case 3:
        return (
          <div className="max-w-5xl mx-auto space-y-6 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s4Badge}
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
                {t.s4Title}
              </h2>
            </div>

            <div className={`p-5 sm:p-6 ${cardCls}`}>
              <HeatmapGrid cells={report.heatmap} themeId={themeId} lang={lang} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className={`p-4 ${cardCls}`}>
                <div className="text-xs opacity-65">{t.s4ActiveDays}</div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono-tech mt-1">
                  {report.totals.activeDays}
                  <span className="text-sm ml-1 opacity-60">{t.s4DaysUnit}</span>
                </div>
                {report.streaks.longestGapDays > 0 && (
                  <div className="text-[11px] opacity-55 font-mono-tech mt-1 truncate">
                    {t.longestGap}: {report.streaks.longestGapDays}
                    {t.s4DaysUnit}
                  </div>
                )}
              </div>

              <div className={`p-4 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-orange-500" />
                  {t.s4Streak}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono-tech mt-1">
                  {report.streaks.longestDays}
                  <span className="text-sm ml-1 opacity-60">{t.s4DaysUnit}</span>
                </div>
                <div className="text-[11px] opacity-55 font-mono-tech mt-1 truncate">
                  {report.streaks.currentDays > 0
                    ? `${t.currentStreak}: ${report.streaks.currentDays}${t.s4DaysUnit}`
                    : report.streaks.longestStart
                      ? `${report.streaks.longestStart} → ${report.streaks.longestEnd}`
                      : ''}
                </div>
              </div>

              <div className={`p-4 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  {t.s4PeakDay}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono-tech mt-1">
                  {report.streaks.peakDay ? formatTokens(report.streaks.peakDay.tokens) : '-'}
                </div>
                <div className="text-[11px] opacity-60 font-mono-tech mt-1 truncate">
                  {report.streaks.peakDay?.date} · {report.streaks.peakDay?.requests ?? 0}{' '}
                  {lang === 'zh' ? '次' : 'reqs'}
                </div>
              </div>

              <div className={`p-4 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-cyan-500" />
                  {t.s4Marathon}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono-tech mt-1">
                  {report.records.longestMarathon
                    ? formatDurationMin(report.records.longestMarathon.durationMinutes, lang)
                    : '—'}
                </div>
                {report.records.longestMarathon && (
                  <div className="text-[11px] opacity-60 font-mono-tech mt-1 truncate">
                    {report.records.longestMarathon.date} · {formatTokens(report.records.longestMarathon.tokens)}
                  </div>
                )}
              </div>

              <div className={`p-4 col-span-2 lg:col-span-1 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  {t.s4Heaviest}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono-tech mt-1">
                  {report.records.heaviestRequest
                    ? formatTokens(report.records.heaviestRequest.tokens)
                    : '—'}
                </div>
                {report.records.heaviestRequest && (
                  <div className="text-[11px] opacity-60 font-mono-tech mt-1 truncate">
                    {report.records.heaviestRequest.date} · {report.records.heaviestRequest.model}
                  </div>
                )}
              </div>
            </div>

            {/* Milestones timeline strip */}
            {report.milestones.length > 0 && (
              <div className={`p-4 ${cardCls}`}>
                <div className="text-[11px] font-mono-tech uppercase tracking-wider opacity-60 mb-2">
                  {t.milestones}
                </div>
                <div className="flex flex-wrap gap-2 font-mono-tech text-xs">
                  {report.milestones.map((ms) => (
                    <span key={ms.id} className={`px-2.5 py-1 rounded-xl ${pillCls}`}>
                      <strong>{lang === 'zh' ? ms.labelZh : ms.labelEn}</strong>{' '}
                      <span className="opacity-65">· {ms.date}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      // SLIDE 5: TOP MODELS & EVOLUTION
      case 4: {
        const top5 = report.topModels.slice(0, 5);
        const maxTokens = Math.max(1, top5[0]?.tokens ?? 1);
        return (
          <div className="max-w-4xl mx-auto space-y-6 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s5Badge}
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
                {t.s5Title}
              </h2>
            </div>

            <div className={`p-5 sm:p-6 ${cardCls} space-y-4`}>
              {top5.map((m, idx) => (
                <div key={m.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm font-mono-tech gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="opacity-50 text-xs w-5">0{idx + 1}</span>
                      <span className="font-bold truncate">{m.name}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      {m.avgTps && (
                        <span className="opacity-65 hidden sm:inline">{Math.round(m.avgTps)} tok/s</span>
                      )}
                      <span className="font-bold">{formatTokens(m.tokens)}</span>
                      <span className="opacity-65 w-10 text-right">{Math.round(m.share * 100)}%</span>
                    </div>
                  </div>
                  <div className="h-3 w-full rounded-full overflow-hidden bg-black/15">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(4, (m.tokens / maxTokens) * 100)}%` }}
                      transition={{ duration: 0.85, delay: idx * 0.08 }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: idx === 0 ? theme.accentHex : idx === 1 ? theme.secondaryHex : '#10b981',
                        opacity: 1 - idx * 0.12,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className={`p-4 ${cardCls}`}>
                <div className="text-xs opacity-65">{t.s5Distinct}</div>
                <div className="font-display text-3xl font-extrabold font-mono-tech mt-1">
                  {report.totals.distinctModels}
                </div>
                <div className="text-xs opacity-60 mt-0.5">
                  {t.s5Loyalty}: {Math.round(report.totals.topModelLoyalty * 100)}%
                </div>
              </div>

              {report.totals.peakSpeedModel && (
                <div className={`p-4 ${cardCls}`}>
                  <div className="text-xs opacity-65 flex items-center gap-1">
                    <Gauge className="w-3.5 h-3.5" />
                    {t.s5PeakSpeed}
                  </div>
                  <div className="font-display text-3xl font-extrabold font-mono-tech mt-1">
                    {Math.round(report.totals.peakSpeedModel.tps)} <span className="text-sm opacity-65">tok/s</span>
                  </div>
                  <div className="text-xs opacity-60 truncate mt-0.5">{report.totals.peakSpeedModel.name}</div>
                </div>
              )}

              {report.modelEvolution.length > 0 && (
                <div className={`p-4 ${cardCls} ${report.totals.peakSpeedModel ? '' : 'sm:col-span-2'}`}>
                  <div className="text-xs opacity-65 mb-2">{t.s5Evolution}</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tech">
                    {report.modelEvolution.map((era) => (
                      <div key={era.quarter} className={`px-2 py-1 rounded-lg truncate ${pillCls}`}>
                        <span className="opacity-65 mr-1">{era.quarter}</span>
                        <span className="font-semibold">{era.topModel}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }

      // SLIDE 6: CLIENTS, PROVIDERS & MULTI-DEVICE SPLIT
      case 5:
        return (
          <div className="max-w-5xl mx-auto space-y-6 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s6Badge}
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
                {t.s6Title}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Agents */}
              <div className={`p-5 ${cardCls} space-y-3`}>
                <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" />
                  {t.s6Agents}
                </div>
                {report.topAgents.slice(0, 5).map((a) => (
                  <div key={a.name} className="space-y-1">
                    <div className="flex justify-between text-sm font-mono-tech">
                      <span className="font-semibold">{a.name}</span>
                      <span>
                        {formatTokens(a.tokens)} · {Math.round(a.share * 100)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-black/15 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(3, a.share * 100)}%`, backgroundColor: theme.accentHex }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Providers (Sanitized) */}
              <div className={`p-5 ${cardCls} space-y-3`}>
                <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  {t.s6Providers}
                </div>
                {report.topProviders.slice(0, 5).map((p) => (
                  <div key={p.name} className="space-y-1">
                    <div className="flex justify-between text-sm font-mono-tech">
                      <span className="font-semibold">{p.name}</span>
                      <span>
                        {formatTokens(p.tokens)} · {Math.round(p.share * 100)}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-black/15 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(3, p.share * 100)}%`, backgroundColor: theme.secondaryHex }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Agentic Workflow & Session Depth */}
            {(report.sessions.hasSessionMetrics ||
              report.agentic.hasToolMetrics ||
              report.agentic.hasSubagentMetrics ||
              report.agentic.hasEffortMetrics) && (
              <div className={`p-5 ${cardCls}`}>
                <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 flex items-center gap-1.5 mb-3">
                  <Bot className="w-4 h-4" />
                  {t.agenticSection}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tech">
                  {report.sessions.hasSessionMetrics && (
                    <div className={`p-3 rounded-2xl ${pillCls}`}>
                      <div className="text-[10px] opacity-65 flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        {t.sessions}
                      </div>
                      <div className="text-xl font-bold mt-1">
                        {formatCount(report.sessions.totalSessions)}
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        {t.avgTurns}: {report.sessions.avgTurnsPerSession.toFixed(1)} · Max{' '}
                        {report.sessions.maxSessionTurns}
                      </div>
                    </div>
                  )}
                  {report.agentic.hasToolMetrics && (
                    <div className={`p-3 rounded-2xl ${pillCls}`}>
                      <div className="text-[10px] opacity-65 flex items-center gap-1">
                        <Wrench className="w-3 h-3" />
                        {t.toolCallRate}
                      </div>
                      <div className="text-xl font-bold mt-1">
                        {(report.agentic.toolCallRate * 100).toFixed(1)}%
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        {formatCount(report.agentic.toolCalls)}{' '}
                        {lang === 'zh' ? '次工具' : 'calls'}
                        {report.agentic.maxTokenTruncations > 0
                          ? ` · ${report.agentic.maxTokenTruncations} ${lang === 'zh' ? '截断' : 'caps'}`
                          : ''}
                      </div>
                    </div>
                  )}
                  {report.agentic.hasSubagentMetrics && (
                    <div className={`p-3 rounded-2xl ${pillCls}`}>
                      <div className="text-[10px] opacity-65 flex items-center gap-1">
                        <Bot className="w-3 h-3" />
                        {t.subagents}
                      </div>
                      <div className="text-xl font-bold mt-1">
                        {formatCount(report.agentic.subagentRequests)}
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        {(report.agentic.subagentShare * 100).toFixed(1)}% ·{' '}
                        {formatTokens(report.agentic.subagentTokens)}
                      </div>
                    </div>
                  )}
                  {report.agentic.hasEffortMetrics && (
                    <div className={`p-3 rounded-2xl ${pillCls}`}>
                      <div className="text-[10px] opacity-65">{t.highEffort}</div>
                      <div className="text-xl font-bold mt-1">
                        {(report.agentic.highEffortShare * 100).toFixed(0)}%
                      </div>
                      <div className="text-[10px] opacity-70 mt-0.5">
                        H:{formatCount(report.agentic.effortCounts.high)} · XH:
                        {formatCount(report.agentic.effortCounts.xhigh)}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Devices merged split */}
            {report.devices.length > 0 && (
              <div className={`p-5 ${cardCls}`}>
                <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 flex items-center gap-1.5 mb-3">
                  <Laptop className="w-4 h-4" />
                  {t.s6Devices} ({report.devices.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {report.devices.map((dev) => {
                    const share =
                      report.totals.totalTokens > 0
                        ? Math.round((dev.tokens / report.totals.totalTokens) * 100)
                        : 100;
                    return (
                      <div key={dev.snapshotId} className={`p-3.5 rounded-2xl ${pillCls}`}>
                        <div className="flex justify-between items-center font-mono-tech text-xs font-bold">
                          <span className="truncate">{dev.deviceLabel}</span>
                          <span>{share}%</span>
                        </div>
                        <div className="text-xs opacity-75 font-mono-tech mt-1">
                          {formatTokens(dev.tokens)} · {formatCount(dev.requests)} {lang === 'zh' ? '次' : 'reqs'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );

      // SLIDE 7: 24-HOUR BIO-CLOCK, LATEST NIGHT & EARLIEST MORNING
      case 6: {
        const maxH = Math.max(1, ...report.rhythm.hourly);
        return (
          <div className="max-w-4xl mx-auto space-y-6 py-4">
            <div className="text-center space-y-2">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s7Badge}
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
                {t.s7Title}
              </h2>
            </div>

            {/* 24-hour bar chart */}
            <div className={`p-5 sm:p-6 ${cardCls}`}>
              <div className="h-44 flex items-stretch gap-1 sm:gap-1.5">
                {report.rhythm.hourly.map((val, h) => {
                  const pct = Math.max(4, (val / maxH) * 100);
                  const isPeak = h === report.rhythm.peakHour;
                  const isNight = h >= 0 && h < 5;
                  return (
                    <div key={h} className="flex-1 flex flex-col items-center h-full group">
                      <div className="w-full flex-1 flex items-end">
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${pct}%` }}
                          transition={{ duration: 0.65, delay: h * 0.015 }}
                          className="w-full rounded-t-md"
                          style={{
                            backgroundColor: isPeak
                              ? theme.accentHex
                              : isNight
                                ? theme.secondaryHex
                                : isDark
                                  ? 'rgba(255,255,255,0.22)'
                                  : 'rgba(17,17,17,0.2)',
                          }}
                          title={`${formatClock(h, 0)} — ${formatTokens(val)}`}
                        />
                      </div>
                      <span className="h-4 text-[10px] font-mono-tech opacity-55 mt-1.5 leading-none">
                        {h % 3 === 0 ? `${h}h` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs font-mono-tech opacity-75">
                <span>
                  {t.s7PeakHour}: <strong>{formatClock(report.rhythm.peakHour, 0)}</strong> (
                  {formatWeekday(report.rhythm.peakWeekday, lang)})
                </span>
                <span>
                  {t.s7Weekend}: <strong>{Math.round(report.rhythm.weekendShare * 100)}%</strong>
                </span>
              </div>
            </div>

            {/* Emotional Personal Time Records */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className={`p-5 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5 text-violet-400" />
                  {t.s7Latest}
                </div>
                <div className="font-display text-4xl font-extrabold font-mono-tech mt-1.5">
                  {report.records.latestNight
                    ? formatClock(report.records.latestNight.hour, report.records.latestNight.minute)
                    : '—'}
                </div>
                {report.records.latestNight && (
                  <div className="text-xs opacity-60 font-mono-tech mt-1 truncate">
                    {report.records.latestNight.date} · {report.records.latestNight.model}
                  </div>
                )}
              </div>

              <div className={`p-5 ${cardCls}`}>
                <div className="text-xs opacity-65 flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  {t.s7Earliest}
                </div>
                <div className="font-display text-4xl font-extrabold font-mono-tech mt-1.5">
                  {report.records.earliestMorning
                    ? formatClock(report.records.earliestMorning.hour, report.records.earliestMorning.minute)
                    : '—'}
                </div>
                {report.records.earliestMorning && (
                  <div className="text-xs opacity-60 font-mono-tech mt-1 truncate">
                    {report.records.earliestMorning.date} · {report.records.earliestMorning.model}
                  </div>
                )}
              </div>

              <div className={`p-5 ${cardCls}`}>
                <div className="text-xs opacity-65">{t.s7LateDays}</div>
                <div className="font-display text-4xl font-extrabold font-mono-tech mt-1.5">
                  {report.rhythm.lateNightDaysCount}
                </div>
                <div className="text-xs opacity-65 mt-1">{t.s7LateDaysSub}</div>
              </div>
            </div>

            {/* 7-Day Weekly Rhythm + Holidays */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className={`${report.holidayDates.length > 0 ? 'md:col-span-7' : 'md:col-span-12'} p-4 ${cardCls}`}>
                <div className="text-[11px] font-mono-tech uppercase tracking-wider opacity-65 mb-2.5">
                  {t.weekdayRhythm}
                </div>
                <div className="grid grid-cols-7 gap-2 items-end h-16">
                  {report.rhythm.weekday.map((val, w) => {
                    const maxW = Math.max(1, ...report.rhythm.weekday);
                    const pct = Math.max(8, (val / maxW) * 100);
                    const isPeakW = w === report.rhythm.peakWeekday;
                    return (
                      <div key={w} className="flex flex-col items-center h-full justify-end">
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className="w-full rounded-t"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: isPeakW
                                ? theme.accentHex
                                : w === 0 || w === 6
                                  ? theme.secondaryHex
                                  : isDark
                                    ? 'rgba(255,255,255,0.22)'
                                    : 'rgba(17,17,17,0.2)',
                            }}
                            title={`${formatWeekday(w, lang)}: ${formatTokens(val)}`}
                          />
                        </div>
                        <span className="text-[10px] font-mono-tech opacity-65 mt-1">
                          {formatWeekday(w, lang)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {report.holidayDates.length > 0 && (
                <div className={`md:col-span-5 p-4 ${cardCls}`}>
                  <div className="text-[11px] font-mono-tech uppercase tracking-wider opacity-65 flex items-center gap-1.5 mb-2">
                    <Gift className="w-3.5 h-3.5 text-amber-400" />
                    {t.holidays}
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono-tech text-[11px]">
                    {report.holidayDates.slice(0, 6).map((h) => (
                      <span key={h.date} className={`px-2 py-1 rounded-lg ${pillCls}`}>
                        {lang === 'zh' ? h.labelZh : h.labelEn} ({h.date.slice(5)})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      }

      // SLIDE 8: PERSONA & FINGERPRINT TOTEM REVEAL
      case 7:
        return (
          <div className="max-w-3xl mx-auto text-center space-y-6 py-4">
            <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
              {t.s8Badge}
            </div>

            <motion.div
              initial={{ scale: 0.72, rotate: -12, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 120, damping: 14 }}
              className="flex justify-center"
            >
              <TokenFingerprint report={report} themeId={themeId} size={220} />
            </motion.div>

            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-mono-tech font-bold tracking-[0.2em] border" style={{ borderColor: theme.accentHex, color: theme.accentHex }}>
                {report.tier.code} · {lang === 'zh' ? report.tier.labelZh : report.tier.labelEn}
              </div>

              <h2 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight">
                {lang === 'zh' ? report.persona.titleZh : report.persona.titleEn}
              </h2>

              <p className="text-base sm:text-lg opacity-80 max-w-xl mx-auto">
                {lang === 'zh' ? report.persona.subtitleZh : report.persona.subtitleEn}
              </p>

              <div className={`inline-block px-5 py-3 mt-2 ${cardCls}`}>
                <p className="text-sm font-mono-tech italic opacity-90">
                  “{lang === 'zh' ? report.persona.roastZh : report.persona.roastEn}”
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => goTo(8)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-mono-tech font-semibold cursor-pointer transition hover:opacity-90 ${pillCls}`}
              >
                <Award className="w-4 h-4" style={{ color: theme.accentHex }} />
                <span>
                  {t.badgesUnlocked}: {report.badgeSummary.unlockedCount} / {report.badgeSummary.totalCount}
                </span>
              </button>
            </div>

            <p className="text-xs font-mono-tech opacity-55 max-w-md mx-auto">
              {t.s8FingerprintNote}
            </p>
          </div>
        );

      // SLIDE 9: 32-BADGE ACHIEVEMENT VAULT
      case 8:
        return (
          <div className="w-full max-w-5xl mx-auto space-y-5 py-2">
            <div className="text-center space-y-1.5">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s9BadgesBadge}
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
                {t.s9BadgesTitle}
              </h2>
              <p className="text-xs sm:text-sm opacity-70 max-w-2xl mx-auto">
                {t.s9BadgesSub}
              </p>
            </div>

            <BadgeWall
              badges={report.badges}
              unlockedCount={report.badgeSummary.unlockedCount}
              totalCount={report.badgeSummary.totalCount}
              themeId={themeId}
              lang={lang}
            />
          </div>
        );

      // SLIDE 10: COLLECTIBLE SHARE POSTER STUDIO
      case 9:
      default:
        return (
          <div className="w-full space-y-5 py-2">
            <div className="text-center space-y-1">
              <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
                {t.s9Badge}
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight">
                {t.s9Title}
              </h2>
            </div>

            <PosterStudio
              report={report}
              themeId={themeId}
              onThemeChange={onThemeChange}
              lang={lang}
              username={username}
              onUsernameChange={onUsernameChange}
            />
          </div>
        );
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 pb-12 pt-4 flex flex-col min-h-[calc(100vh-80px)]">
      {/* Story Progress Bars */}
      <div className="flex items-center gap-1.5 max-w-3xl w-full mx-auto mb-6">
        {Array.from({ length: TOTAL_SLIDES }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Slide ${i + 1}`}
            className="h-1.5 flex-1 rounded-full overflow-hidden cursor-pointer transition-opacity hover:opacity-100"
            style={{
              backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)',
            }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: i <= slide ? '100%' : '0%',
                backgroundColor: theme.accentHex,
              }}
            />
          </button>
        ))}
      </div>

      {/* Main Slide Canvas */}
      <div className="flex-1 flex items-center justify-center w-full">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={slide}
            custom={direction}
            initial={{ opacity: 0, x: direction * 36 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -36 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="w-full"
          >
            {renderSlide()}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Navigation Controls */}
      <div className="mt-8 flex items-center justify-center gap-4">
        <button
          type="button"
          disabled={slide === 0}
          onClick={() => goTo(slide - 1)}
          className={`flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-mono-tech font-semibold transition cursor-pointer disabled:opacity-30 ${pillCls}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{t.prev}</span>
        </button>

        <span className="text-xs font-mono-tech opacity-60">
          {slide + 1} / {TOTAL_SLIDES}
        </span>

        <button
          type="button"
          disabled={slide === TOTAL_SLIDES - 1}
          onClick={() => goTo(slide + 1)}
          className="flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-mono-tech font-semibold text-white transition cursor-pointer disabled:opacity-30 shadow-md"
          style={{ backgroundColor: theme.accentHex }}
        >
          <span>{t.next}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
