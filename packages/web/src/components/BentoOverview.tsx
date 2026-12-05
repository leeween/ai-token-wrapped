import type { WrappedReport } from '@ai-token-wrapped/core';
import {
  COPY,
  formatBytes,
  formatClock,
  formatCount,
  formatDurationMin,
  formatTokens,
  formatUsd,
  formatWeekday,
  type Lang,
} from '../lib/i18n';
import { THEMES, type ThemeId } from '../lib/themes';
import { BadgeWall } from './BadgeWall';
import { HeatmapGrid } from './HeatmapGrid';
import { PosterStudio } from './PosterStudio';
import { TokenFingerprint } from './TokenFingerprint';

interface BentoOverviewProps {
  report: WrappedReport;
  themeId: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  lang: Lang;
  username: string;
  onUsernameChange: (name: string) => void;
}

export function BentoOverview({
  report,
  themeId,
  onThemeChange,
  lang,
  username,
  onUsernameChange,
}: BentoOverviewProps) {
  const t = COPY[lang];
  const theme = THEMES[themeId];
  const isDark = theme.isDark;
  const cardCls = isDark
    ? 'bg-white/[0.045] border border-white/10 rounded-3xl p-5'
    : themeId === 3
      ? 'bg-white/90 border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-5'
      : 'bg-white/85 border border-black/10 rounded-3xl p-5 shadow-sm';

  const maxMonthly = Math.max(1, ...report.monthly.map((m) => m.tokens));

  return (
    <div className="w-full max-w-6xl mx-auto px-4 py-6 space-y-8">
      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className={`md:col-span-6 ${cardCls} flex items-center justify-between gap-4`}>
          <div>
            <div className="text-xs font-mono-tech uppercase tracking-widest opacity-60">
              {report.tier.code} · {report.year === 'all' ? 'ALL TIME' : report.year}
            </div>
            <div className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight mt-1">
              {formatTokens(report.totals.totalTokens)}
            </div>
            <div className="text-xs font-mono-tech opacity-70 mt-2">
              {formatCount(report.totals.requests)} {lang === 'zh' ? '次调用' : 'reqs'} ·{' '}
              {(report.totals.cacheHitRate * 100).toFixed(1)}% {lang === 'zh' ? '缓存命中' : 'cache'} ·{' '}
              {formatUsd(report.totals.estimatedCostUsd)}
            </div>
            <div className="mt-3 text-sm font-bold" style={{ color: theme.accentHex }}>
              {lang === 'zh' ? report.persona.titleZh : report.persona.titleEn}
            </div>
          </div>
          <TokenFingerprint report={report} themeId={themeId} size={120} className="shrink-0" />
        </div>

        <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s3Saved}</div>
            <div className="font-mono-tech text-2xl font-bold text-emerald-500 mt-1">
              {formatUsd(report.totals.cacheSavingsUsd)}
            </div>
          </div>
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s4Streak}</div>
            <div className="font-mono-tech text-2xl font-bold mt-1">
              {report.streaks.longestDays} {t.s4DaysUnit}
            </div>
            {report.streaks.currentDays > 0 && (
              <div className="text-[10px] opacity-55 font-mono-tech">
                {t.currentStreak}: {report.streaks.currentDays}
                {t.s4DaysUnit}
              </div>
            )}
          </div>
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s4Marathon}</div>
            <div className="font-mono-tech text-2xl font-bold mt-1">
              {report.records.longestMarathon
                ? formatDurationMin(report.records.longestMarathon.durationMinutes, lang)
                : '—'}
            </div>
          </div>
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s7Latest}</div>
            <div className="font-mono-tech text-2xl font-bold mt-1">
              {report.records.latestNight
                ? formatClock(report.records.latestNight.hour, report.records.latestNight.minute)
                : '—'}
            </div>
          </div>
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s7Earliest}</div>
            <div className="font-mono-tech text-2xl font-bold mt-1">
              {report.records.earliestMorning
                ? formatClock(report.records.earliestMorning.hour, report.records.earliestMorning.minute)
                : '—'}
            </div>
          </div>
          <div className={cardCls}>
            <div className="text-[11px] opacity-60">{t.s4PeakDay}</div>
            <div className="font-mono-tech text-xl font-bold mt-1">
              {report.streaks.peakDay ? formatTokens(report.streaks.peakDay.tokens) : '—'}
            </div>
            <div className="text-[10px] opacity-55 font-mono-tech">{report.streaks.peakDay?.date}</div>
          </div>
        </div>
      </div>

      {/* Full 365-day Heatmap */}
      <div className={cardCls}>
        <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 mb-3">
          {t.s4Badge}
        </div>
        <HeatmapGrid cells={report.heatmap} themeId={themeId} lang={lang} />
      </div>

      {/* Monthly Bar Chart + Model Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-5 ${cardCls}`}>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 mb-4">
            {lang === 'zh' ? '月度算力曲线' : 'Monthly Token Curve'}
          </div>
          <div className="h-44 flex items-end gap-2">
            {report.monthly.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center h-full justify-end">
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{
                    height: `${Math.max(4, (m.tokens / maxMonthly) * 100)}%`,
                    backgroundColor: theme.accentHex,
                    opacity: m.tokens > 0 ? 0.9 : 0.15,
                  }}
                  title={`${m.labelEn}: ${formatTokens(m.tokens)}`}
                />
                <span className="text-[10px] font-mono-tech opacity-60 mt-1.5">
                  {lang === 'zh' ? m.labelZh : m.labelEn}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={`lg:col-span-7 ${cardCls} overflow-x-auto`}>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65 mb-3">
            {t.s5Badge}
          </div>
          <table className="w-full text-xs font-mono-tech">
            <thead>
              <tr className="opacity-60 border-b border-current/10 text-left">
                <th className="py-2 pr-3">{lang === 'zh' ? '模型' : 'Model'}</th>
                <th className="py-2 px-2 text-right">Tokens</th>
                <th className="py-2 px-2 text-right">{lang === 'zh' ? '请求' : 'Reqs'}</th>
                <th className="py-2 px-2 text-right">{lang === 'zh' ? '缓存%' : 'Cache'}</th>
                <th className="py-2 pl-2 text-right">{lang === 'zh' ? '速度' : 'TPS'}</th>
              </tr>
            </thead>
            <tbody>
              {report.topModels.slice(0, 8).map((m) => (
                <tr key={m.name} className="border-b border-current/5">
                  <td className="py-2 pr-3 font-semibold max-w-[190px] truncate">{m.name}</td>
                  <td className="py-2 px-2 text-right">{formatTokens(m.tokens)}</td>
                  <td className="py-2 px-2 text-right opacity-75">{formatCount(m.requests)}</td>
                  <td className="py-2 px-2 text-right opacity-75">{(m.cacheHitRate * 100).toFixed(0)}%</td>
                  <td className="py-2 pl-2 text-right opacity-75">
                    {m.avgTps ? `${Math.round(m.avgTps)}/s` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clients, Vendors & Agentic Depth */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-4 ${cardCls} space-y-3`}>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65">
            {t.s6Agents} ({report.totals.distinctClients})
          </div>
          {report.topAgents.slice(0, 6).map((a) => (
            <div key={a.name} className="space-y-1">
              <div className="flex justify-between text-xs font-mono-tech gap-2">
                <span className="font-semibold truncate">{a.name}</span>
                <span className="shrink-0">
                  {formatTokens(a.tokens)} · {Math.round(a.share * 100)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-current/10 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(3, a.share * 100)}%`, backgroundColor: theme.accentHex }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className={`lg:col-span-4 ${cardCls} space-y-3`}>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65">
            {t.s6Providers}
          </div>
          {report.topProviders.slice(0, 6).map((p) => (
            <div key={p.name} className="space-y-1">
              <div className="flex justify-between text-xs font-mono-tech gap-2">
                <span className="font-semibold truncate">{p.name}</span>
                <span className="shrink-0">
                  {formatTokens(p.tokens)} · {Math.round(p.share * 100)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-current/10 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(3, p.share * 100)}%`, backgroundColor: theme.secondaryHex }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className={`lg:col-span-4 ${cardCls} space-y-3`}>
          <div className="text-xs font-mono-tech uppercase tracking-wider opacity-65">
            {t.agenticSection}
          </div>
          <div className="grid grid-cols-2 gap-2.5 font-mono-tech text-xs">
            <div className="p-2.5 rounded-xl bg-current/[0.05]">
              <div className="text-[10px] opacity-60">{t.s4Heaviest}</div>
              <div className="text-base font-bold mt-0.5">
                {report.records.heaviestRequest ? formatTokens(report.records.heaviestRequest.tokens) : '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-current/[0.05]">
              <div className="text-[10px] opacity-60">{t.avgDaily}</div>
              <div className="text-base font-bold mt-0.5">
                {formatTokens(report.totals.avgDailyTokens)}
              </div>
            </div>
            {report.sessions.hasSessionMetrics && (
              <div className="p-2.5 rounded-xl bg-current/[0.05]">
                <div className="text-[10px] opacity-60">{t.sessions}</div>
                <div className="text-base font-bold mt-0.5">
                  {formatCount(report.sessions.totalSessions)}
                </div>
                <div className="text-[10px] opacity-60">
                  {t.avgTurns} {report.sessions.avgTurnsPerSession.toFixed(1)}
                </div>
              </div>
            )}
            {report.agentic.hasToolMetrics && (
              <div className="p-2.5 rounded-xl bg-current/[0.05]">
                <div className="text-[10px] opacity-60">{t.toolCallRate}</div>
                <div className="text-base font-bold mt-0.5">
                  {(report.agentic.toolCallRate * 100).toFixed(1)}%
                </div>
                <div className="text-[10px] opacity-60">
                  {formatCount(report.agentic.toolCalls)} {lang === 'zh' ? '次' : 'calls'}
                </div>
              </div>
            )}
            {report.agentic.hasSubagentMetrics && (
              <div className="p-2.5 rounded-xl bg-current/[0.05]">
                <div className="text-[10px] opacity-60">{t.subagents}</div>
                <div className="text-base font-bold mt-0.5">
                  {formatCount(report.agentic.subagentRequests)}
                </div>
                <div className="text-[10px] opacity-60">
                  {(report.agentic.subagentShare * 100).toFixed(1)}%
                </div>
              </div>
            )}
            {report.agentic.hasTrafficMetrics && (
              <div className="p-2.5 rounded-xl bg-current/[0.05]">
                <div className="text-[10px] opacity-60">{t.traffic}</div>
                <div className="text-base font-bold mt-0.5">
                  {formatBytes(report.agentic.totalTrafficBytes)}
                </div>
              </div>
            )}
          </div>

          {/* Mini 7-day weekday strip */}
          <div className="pt-2 border-t border-current/10">
            <div className="text-[10px] font-mono-tech opacity-60 mb-1.5">{t.weekdayRhythm}</div>
            <div className="grid grid-cols-7 gap-1.5 items-end h-12">
              {report.rhythm.weekday.map((val, w) => {
                const maxW = Math.max(1, ...report.rhythm.weekday);
                const pct = Math.max(10, (val / maxW) * 100);
                return (
                  <div key={w} className="flex flex-col items-center h-full justify-end">
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className="w-full rounded-t"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: w === report.rhythm.peakWeekday ? theme.accentHex : 'currentColor',
                          opacity: w === report.rhythm.peakWeekday ? 1 : 0.25,
                        }}
                      />
                    </div>
                    <span className="text-[9px] font-mono-tech opacity-60 mt-0.5">
                      {formatWeekday(w, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Full 32-Badge Achievement Wall */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
              {t.s9BadgesBadge}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold mt-0.5">
              {t.s9BadgesTitle}
            </h2>
          </div>
          {report.milestones.length > 0 && (
            <div className="flex flex-wrap gap-1.5 font-mono-tech text-[11px]">
              {report.milestones.map((ms) => (
                <span key={ms.id} className="px-2 py-0.5 rounded-lg bg-current/10">
                  {lang === 'zh' ? ms.labelZh : ms.labelEn} · {ms.date}
                </span>
              ))}
            </div>
          )}
        </div>
        <BadgeWall
          badges={report.badges}
          unlockedCount={report.badgeSummary.unlockedCount}
          totalCount={report.badgeSummary.totalCount}
          themeId={themeId}
          lang={lang}
        />
      </div>

      {/* Embedded Share Poster Studio */}
      <div className="pt-4">
        <div className="text-center mb-6">
          <div className="text-xs font-mono-tech uppercase tracking-[0.22em] opacity-65">
            {t.s9Badge}
          </div>
          <h2 className="font-display text-3xl font-extrabold mt-1">{t.s9Title}</h2>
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
    </div>
  );
}
