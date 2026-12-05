import {
  Globe,
  Home,
  Laptop,
  LayoutGrid,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDemoSnapshots,
  decodeSnapshotFromHash,
  mergeSnapshots,
  type WrappedSnapshot,
} from '@ai-token-wrapped/core';
import { BentoOverview } from './components/BentoOverview';
import { DeviceManagerDrawer, type LoadedDeviceItem } from './components/DeviceManagerDrawer';
import { LandingView } from './components/LandingView';
import { StoryPlayer } from './components/StoryPlayer';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { COPY, detectInitialLang, type Lang } from './lib/i18n';
import { soundEngine } from './lib/sound';
import { detectInitialTheme, saveThemePreference, THEMES, type ThemeId } from './lib/themes';

declare global {
  interface Window {
    __WRAPPED_SNAPSHOT__?: WrappedSnapshot;
  }
}

function snapshotToItem(snap: WrappedSnapshot): LoadedDeviceItem {
  const tokens = Object.values(snap.daily).reduce((acc, d) => acc + d.tokens, 0);
  const requests = Object.values(snap.daily).reduce((acc, d) => acc + d.requests, 0);
  return {
    id: snap.snapshotId,
    snapshot: snap,
    enabled: true,
    label: snap.deviceLabel || 'My Machine',
    tokens,
    requests,
    sources: Object.keys(snap.sources),
  };
}

function loadInitialSnapshots(): LoadedDeviceItem[] {
  // 1. CLI injected local data
  if (typeof window !== 'undefined' && window.__WRAPPED_SNAPSHOT__) {
    return [snapshotToItem(window.__WRAPPED_SNAPSHOT__)];
  }

  // 2. Shared zero-backend URL Hash `#d=...`
  if (typeof window !== 'undefined' && window.location.hash.includes('d=')) {
    try {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const d = hashParams.get('d');
      if (d) {
        const snap = decodeSnapshotFromHash(d);
        return [snapshotToItem(snap)];
      }
    } catch (err) {
      console.error('Failed to decode shared hash:', err);
    }
  }

  return [];
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => detectInitialLang());
  const [themeId, setThemeId] = useState<ThemeId>(() => detectInitialTheme());
  const [soundOn, setSoundOn] = useState(false);
  const [mode, setMode] = useState<'story' | 'overview'>('story');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [items, setItems] = useState<LoadedDeviceItem[]>(() => loadInitialSnapshots());
  const [username, setUsername] = useState<string>(() => {
    const initial = loadInitialSnapshots();
    return initial[0]?.snapshot.username || 'AI Developer';
  });

  // Fetch /api/snapshot.json ONLY ONCE on initial mount when running under local CLI server
  const didInitFetch = useRef(false);
  useEffect(() => {
    if (didInitFetch.current) return;
    didInitFetch.current = true;
    if (items.length > 0) return;
    const isLocal = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
    if (!isLocal) return;
    fetch('./api/snapshot.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((snap: WrappedSnapshot | null) => {
        if (snap && snap.schemaVersion === 1) {
          setItems([snapshotToItem(snap)]);
          if (snap.username) setUsername(snap.username);
        }
      })
      .catch(() => {
        // Standalone vite dev server — show landing page cleanly
      });
  }, []);

  const activeReport = useMemo(() => {
    const enabledSnaps = items.filter((i) => i.enabled).map((i) => i.snapshot);
    if (enabledSnaps.length === 0) return null;
    return mergeSnapshots(enabledSnaps, { username }).report;
  }, [items, username]);

  const t = COPY[lang];
  const theme = THEMES[themeId];
  const isDark = theme.isDark;

  const handleThemeChange = (next: ThemeId) => {
    setThemeId(next);
    saveThemePreference(next);
  };

  const toggleSound = () => {
    const next = !soundOn;
    soundEngine.enabled = next;
    setSoundOn(next);
    if (next) soundEngine.playTick();
  };

  const handleLoadDemo = () => {
    soundEngine.playReveal();
    const demoSnaps = createDemoSnapshots();
    setItems(demoSnaps.map(snapshotToItem));
    setUsername('Vibe Architect');
    setMode('story');
  };

  const handleAddSnapshots = (snaps: WrappedSnapshot[]) => {
    let added = 0;
    let skipped = 0;
    setItems((prev) => {
      const existingIds = new Set(prev.map((x) => x.id));
      const next = [...prev];
      for (const snap of snaps) {
        if (existingIds.has(snap.snapshotId)) {
          skipped++;
          continue;
        }
        existingIds.add(snap.snapshotId);
        next.push(snapshotToItem(snap));
        added++;
      }
      return next;
    });
    const firstWithName = snaps.find((s) => s.username);
    if (firstWithName?.username && username === 'AI Developer') {
      setUsername(firstWithName.username);
    }
    return { added, skipped };
  };

  const handleToggleItem = (id: string) => {
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const topBtnCls = isDark
    ? 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200'
    : 'bg-black/[0.05] hover:bg-black/[0.1] border border-black/10 text-slate-800';

  return (
    <div className={`min-h-screen transition-colors duration-300 ${theme.pageBg}`}>
      {/* Subtle full-page ambient texture */}
      {themeId === 1 && (
        <div className="pointer-events-none fixed inset-0 holo-grid opacity-70" />
      )}
      {themeId === 2 && (
        <div className="pointer-events-none fixed inset-0 paper-grain opacity-75" />
      )}
      {themeId === 3 && (
        <div className="pointer-events-none fixed inset-0 swiss-grid opacity-75" />
      )}

      {/* Floating Top Bar */}
      <header className="sticky top-0 z-40 backdrop-blur-xl border-b border-current/10">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setItems([])}
            className="flex items-center gap-2 font-display font-bold text-sm sm:text-base tracking-tight cursor-pointer"
          >
            <span
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: theme.accentHex }}
            />
            <span>{t.brand}</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {activeReport && (
              <>
                <div className="hidden sm:flex items-center p-1 rounded-xl border border-current/12">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTick();
                      setMode('story');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition ${
                      mode === 'story' ? 'text-white' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={mode === 'story' ? { backgroundColor: theme.accentHex } : undefined}
                  >
                    <Play className="w-3 h-3" />
                    <span>{t.storyMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTick();
                      setMode('overview');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition ${
                      mode === 'overview' ? 'text-white' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={mode === 'overview' ? { backgroundColor: theme.accentHex } : undefined}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span>{t.overviewMode}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer transition ${topBtnCls}`}
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t.devicesBtn}</span>
                  <span className="font-mono-tech text-[11px] px-1.5 py-0.2 rounded bg-current/10">
                    {activeReport.devices.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setItems([])}
                  className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer transition ${topBtnCls}`}
                  title={t.backHome}
                >
                  <Home className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {/* Theme Skin Switcher */}
            <ThemeSwitcher
              themeId={themeId}
              onThemeChange={handleThemeChange}
              lang={lang}
              buttonClassName={topBtnCls}
            />

            {/* Sound Toggle */}
            <button
              type="button"
              onClick={toggleSound}
              className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer transition ${topBtnCls}`}
              title={soundOn ? t.soundOn : t.soundOff}
            >
              {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 opacity-60" />}
            </button>

            {/* Bilingual ZH / EN Toggle */}
            <button
              type="button"
              onClick={() => {
                soundEngine.playTick();
                setLang((l) => (l === 'zh' ? 'en' : 'zh'));
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-mono-tech font-semibold flex items-center gap-1 cursor-pointer transition ${topBtnCls}`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? 'EN' : '中文'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10">
        {!activeReport ? (
          <LandingView
            lang={lang}
            themeId={themeId}
            onThemeChange={handleThemeChange}
            onLoadDemo={handleLoadDemo}
            onImportSnapshots={(snaps) => {
              handleAddSnapshots(snaps);
              setMode('story');
            }}
          />
        ) : mode === 'story' ? (
          <StoryPlayer
            report={activeReport}
            themeId={themeId}
            onThemeChange={handleThemeChange}
            lang={lang}
            username={username}
            onUsernameChange={setUsername}
          />
        ) : (
          <BentoOverview
            report={activeReport}
            themeId={themeId}
            onThemeChange={handleThemeChange}
            lang={lang}
            username={username}
            onUsernameChange={setUsername}
          />
        )}
      </main>

      {/* Multi-Machine Drawer */}
      <DeviceManagerDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        items={items}
        onToggle={handleToggleItem}
        onRemove={handleRemoveItem}
        onAddSnapshots={handleAddSnapshots}
        themeId={themeId}
        lang={lang}
      />
    </div>
  );
}
