import { AnimatePresence, motion } from 'framer-motion';
import { Check, Palette } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { COPY, type Lang } from '../lib/i18n';
import { soundEngine } from '../lib/sound';
import { THEME_IDS, THEMES, type ThemeId } from '../lib/themes';

interface ThemeSwitcherProps {
  themeId: ThemeId;
  onThemeChange: (id: ThemeId) => void;
  lang: Lang;
  buttonClassName: string;
}

export function ThemeSwitcher({
  themeId,
  onThemeChange,
  lang,
  buttonClassName,
}: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const t = COPY[lang];
  const current = THEMES[themeId];
  const isDark = current.isDark;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const panelCls = isDark
    ? 'bg-[#10121c]/95 border border-white/12 text-zinc-100 shadow-2xl shadow-black/50 backdrop-blur-xl rounded-2xl'
    : themeId === 3
      ? 'bg-[#fbf8f3] border-2 border-[#111111] text-[#111111] shadow-[5px_5px_0px_#111111] rounded-none'
      : themeId === 2
        ? 'bg-[#f7f4eb]/98 border border-stone-900/15 text-stone-900 shadow-xl backdrop-blur-xl rounded-2xl'
        : 'bg-white/95 border border-slate-200 text-slate-900 shadow-xl backdrop-blur-xl rounded-2xl';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          soundEngine.playTick();
          setOpen((v) => !v);
        }}
        className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer transition ${buttonClassName}`}
        title={`${t.switchSkin}: ${lang === 'zh' ? current.nameZh : current.nameEn}`}
        aria-label={t.switchSkin}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Palette className="w-3.5 h-3.5" />
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-current/25"
          style={{ background: current.swatch }}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={t.skinLabel}
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`absolute right-0 mt-2 w-60 p-2 z-50 ${panelCls}`}
          >
            <div className="px-2.5 py-1.5 text-[11px] font-mono-tech uppercase tracking-wider opacity-60">
              {t.skinLabel}
            </div>
            <div className="space-y-1">
              {THEME_IDS.map((id) => {
                const meta = THEMES[id];
                const active = id === themeId;
                const itemCls = active
                  ? isDark
                    ? 'bg-violet-500/20 border-violet-400/60 text-white'
                    : themeId === 3
                      ? 'bg-[#111111] border-[#111111] text-[#f4efe6]'
                      : 'bg-black/[0.08] border-black/25'
                  : isDark
                    ? 'border-transparent hover:bg-white/[0.07]'
                    : 'border-transparent hover:bg-black/[0.05]';

                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      soundEngine.playTick();
                      onThemeChange(id);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 border text-left transition cursor-pointer ${
                      themeId === 3 ? 'rounded-none' : 'rounded-xl'
                    } ${itemCls}`}
                  >
                    <span
                      className="w-6 h-6 rounded-lg shrink-0 border border-black/15 shadow-inner"
                      style={{ background: meta.swatch }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {lang === 'zh' ? meta.nameZh : meta.nameEn}
                      </div>
                      <div className="text-[10px] opacity-60 font-mono-tech truncate">
                        {lang === 'zh' ? meta.nameEn : meta.isDark ? 'Dark' : 'Light'}
                      </div>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
