import {
  Award,
  Bot,
  Brain,
  Calendar,
  Clock,
  Compass,
  Cpu,
  Crown,
  Database,
  Flame,
  Gauge,
  Gem,
  Gift,
  Heart,
  Laptop,
  Layers,
  Lock,
  MessageSquare,
  Monitor,
  Moon,
  Orbit,
  PiggyBank,
  Rocket,
  Scale,
  Scissors,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Terminal,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import type { AchievementBadge, BadgeCategory, BadgeRarity } from '@ai-token-wrapped/core';
import type { Lang } from '../lib/i18n';
import { THEMES, type ThemeId } from '../lib/themes';

export function BadgeIcon({ icon, className = 'w-4 h-4' }: { icon: string; className?: string }) {
  switch (icon) {
    case 'flame':
      return <Flame className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'orbit':
      return <Orbit className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'heart':
      return <Heart className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'gem':
      return <Gem className={className} />;
    case 'sunrise':
      return <Sunrise className={className} />;
    case 'scale':
      return <Scale className={className} />;
    case 'terminal':
      return <Terminal className={className} />;
    case 'monitor':
      return <Monitor className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    case 'messages':
      return <MessageSquare className={className} />;
    case 'wrench':
      return <Wrench className={className} />;
    case 'bot':
      return <Bot className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'anvil':
      return <Zap className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'piggy':
      return <PiggyBank className={className} />;
    case 'gauge':
      return <Gauge className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'sun':
      return <Sun className={className} />;
    case 'rocket':
      return <Rocket className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    default:
      return <Award className={className} />;
  }
}

export const RARITY_META: Record<
  BadgeRarity,
  { labelZh: string; labelEn: string; hex: string; bgDark: string; bgLight: string }
> = {
  legendary: {
    labelZh: '传说',
    labelEn: 'LEGENDARY',
    hex: '#f59e0b',
    bgDark: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
    bgLight: 'bg-amber-100 border-amber-500/60 text-amber-800',
  },
  epic: {
    labelZh: '史诗',
    labelEn: 'EPIC',
    hex: '#c084fc',
    bgDark: 'bg-violet-500/15 border-violet-400/45 text-violet-200',
    bgLight: 'bg-violet-100 border-violet-500/50 text-violet-800',
  },
  rare: {
    labelZh: '稀有',
    labelEn: 'RARE',
    hex: '#38bdf8',
    bgDark: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
    bgLight: 'bg-sky-100 border-sky-500/45 text-sky-800',
  },
  common: {
    labelZh: '普通',
    labelEn: 'COMMON',
    hex: '#34d399',
    bgDark: 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200',
    bgLight: 'bg-emerald-100 border-emerald-500/40 text-emerald-800',
  },
};

const CATEGORIES: Array<{ id: 'all' | BadgeCategory; zh: string; en: string }> = [
  { id: 'all', zh: '全部', en: 'All' },
  { id: 'scale', zh: '算力阶梯', en: 'Scale' },
  { id: 'cult', zh: '厂牌信仰', en: 'Cults' },
  { id: 'stack', zh: '多端生态', en: 'Stack' },
  { id: 'agentic', zh: 'Agentic', en: 'Agentic' },
  { id: 'efficiency', zh: '效率极速', en: 'Speed' },
  { id: 'rhythm', zh: '生物钟肝度', en: 'Rhythm' },
];

interface BadgeWallProps {
  badges: AchievementBadge[];
  unlockedCount: number;
  totalCount: number;
  themeId: ThemeId;
  lang: Lang;
  compact?: boolean;
}

export function BadgeWall({
  badges,
  unlockedCount,
  totalCount,
  themeId,
  lang,
  compact = false,
}: BadgeWallProps) {
  const [category, setCategory] = useState<'all' | BadgeCategory>('all');
  const [onlyUnlocked, setOnlyUnlocked] = useState(false);

  const theme = THEMES[themeId];
  const isDark = theme.isDark;
  const isSwiss = themeId === 3;

  const filtered = badges.filter((b) => {
    if (category !== 'all' && b.category !== category) return false;
    if (onlyUnlocked && !b.unlocked) return false;
    return true;
  });

  // Show unlocked first inside filtered view
  const ordered = [...filtered].sort((a, b) => Number(b.unlocked) - Number(a.unlocked));

  const countsByRarity = (r: BadgeRarity) => ({
    unlocked: badges.filter((b) => b.rarity === r && b.unlocked).length,
    total: badges.filter((b) => b.rarity === r).length,
  });

  const pct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Summary Header */}
      <div
        className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isDark
            ? 'bg-white/[0.045] border border-white/10 rounded-3xl'
            : isSwiss
              ? 'bg-white/90 border-2 border-[#111111] shadow-[5px_5px_0px_#111111]'
              : 'bg-white/85 border border-black/10 rounded-3xl shadow-sm'
        }`}
      >
        <div className="space-y-1.5 flex-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-3xl font-extrabold font-mono-tech">
              {unlockedCount}
              <span className="text-base opacity-50"> / {totalCount}</span>
            </span>
            <span className="text-xs font-mono-tech uppercase tracking-wider opacity-70">
              {lang === 'zh' ? `已点亮 ${pct}% 勋章` : `${pct}% Unlocked`}
            </span>
          </div>
          <div className="h-2 w-full max-w-md rounded-full bg-current/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.max(3, pct)}%`, backgroundColor: theme.accentHex }}
            />
          </div>
        </div>

        {/* Rarity Breakdown */}
        <div className="flex flex-wrap gap-1.5 font-mono-tech text-[11px]">
          {(['legendary', 'epic', 'rare', 'common'] as BadgeRarity[]).map((r) => {
            const c = countsByRarity(r);
            const meta = RARITY_META[r];
            return (
              <span
                key={r}
                className={`px-2.5 py-1 rounded-full border ${isDark ? meta.bgDark : meta.bgLight}`}
              >
                {lang === 'zh' ? meta.labelZh : meta.labelEn} {c.unlocked}/{c.total}
              </span>
            );
          })}
        </div>
      </div>

      {/* Category Filter + Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 text-xs font-mono-tech transition cursor-pointer ${
                  isSwiss ? 'rounded-none border border-[#111111]' : 'rounded-full border border-current/12'
                } ${active ? 'text-white font-semibold' : 'opacity-70 hover:opacity-100'}`}
                style={active ? { backgroundColor: theme.accentHex, borderColor: theme.accentHex } : undefined}
              >
                {lang === 'zh' ? c.zh : c.en}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setOnlyUnlocked((v) => !v)}
          className={`px-3 py-1.5 text-xs font-mono-tech border transition cursor-pointer ${
            isSwiss ? 'rounded-none border-[#111111]' : 'rounded-full border-current/15'
          } ${onlyUnlocked ? 'font-semibold opacity-100 bg-current/10' : 'opacity-65 hover:opacity-100'}`}
        >
          {onlyUnlocked
            ? lang === 'zh'
              ? '仅看已解锁 ✓'
              : 'Unlocked Only ✓'
            : lang === 'zh'
              ? '显示全部（含剪影）'
              : 'Show All + Locked'}
        </button>
      </div>

      {/* 4-column Grid */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          compact ? 'lg:grid-cols-4' : 'lg:grid-cols-4'
        } gap-3`}
      >
        {ordered.map((b) => {
          const meta = RARITY_META[b.rarity];
          const unlockedCardCls = isDark
            ? 'bg-white/[0.06] border-white/15'
            : isSwiss
              ? 'bg-white border-2 border-[#111111] shadow-[4px_4px_0px_#111111]'
              : 'bg-white/95 border-slate-200 shadow-sm';
          const lockedCardCls = isDark
            ? 'bg-white/[0.02] border-white/[0.06] opacity-55'
            : isSwiss
              ? 'bg-stone-200/50 border border-dashed border-[#111111]/40 opacity-65'
              : 'bg-slate-100/70 border-slate-200/70 opacity-60';

          return (
            <div
              key={b.id}
              className={`p-3.5 border transition flex flex-col justify-between gap-2.5 ${
                isSwiss ? 'rounded-none' : 'rounded-2xl'
              } ${b.unlocked ? unlockedCardCls : lockedCardCls}`}
              style={
                b.unlocked && isDark
                  ? { boxShadow: `inset 0 1px 0 0 ${meta.hex}40` }
                  : undefined
              }
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`w-9 h-9 flex items-center justify-center shrink-0 ${
                      isSwiss ? 'rounded-none' : 'rounded-xl'
                    }`}
                    style={{
                      backgroundColor: b.unlocked ? `${meta.hex}24` : 'rgba(128,128,128,0.14)',
                      color: b.unlocked ? meta.hex : 'currentColor',
                    }}
                  >
                    {b.unlocked ? (
                      <BadgeIcon icon={b.icon} className="w-4 h-4" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 opacity-60" />
                    )}
                  </div>

                  <span
                    className={`text-[10px] font-mono-tech px-2 py-0.5 border ${
                      isSwiss ? 'rounded-none' : 'rounded-full'
                    } ${b.unlocked ? (isDark ? meta.bgDark : meta.bgLight) : 'border-current/15 opacity-70'}`}
                  >
                    {lang === 'zh' ? meta.labelZh : meta.labelEn}
                  </span>
                </div>

                <div>
                  <div className="font-display font-bold text-sm leading-snug">
                    {lang === 'zh' ? b.titleZh : b.titleEn}
                  </div>
                  <div className="text-[11px] opacity-70 mt-0.5 leading-relaxed">
                    {b.unlocked
                      ? lang === 'zh'
                        ? b.roastZh
                        : b.roastEn
                      : lang === 'zh'
                        ? b.descZh
                        : b.descEn}
                  </div>
                </div>
              </div>

              {/* Progress Footer */}
              <div className="space-y-1 pt-1">
                {b.telemetryUnavailable && !b.unlocked ? (
                  <div className="text-[10px] font-mono-tech opacity-75 italic">
                    {lang === 'zh' ? b.telemetryHintZh : b.telemetryHintEn}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[10px] font-mono-tech opacity-75">
                      <span className="truncate">
                        {lang === 'zh' ? b.progressLabelZh : b.progressLabelEn}
                      </span>
                      <span>{b.unlocked ? '✓' : `${Math.round(b.progress * 100)}%`}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-current/10 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(b.unlocked ? 100 : 4, Math.round(b.progress * 100))}%`,
                          backgroundColor: b.unlocked ? meta.hex : 'currentColor',
                          opacity: b.unlocked ? 1 : 0.35,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
