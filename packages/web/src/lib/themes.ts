export type ThemeId = 1 | 2 | 3 | 4;

export interface ThemeMeta {
  id: ThemeId;
  key: 'obsidian' | 'receipt' | 'swiss' | 'frosted';
  nameEn: string;
  nameZh: string;
  swatch: string;
  isDark: boolean;
  pageBg: string;
  accentHex: string;
  secondaryHex: string;
  heatmapPalette: [string, string, string, string, string];
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  1: {
    id: 1,
    key: 'obsidian',
    nameEn: 'Obsidian Holo',
    nameZh: '暗黑全息金属',
    swatch: 'linear-gradient(135deg, #0b0d14 0%, #5b21b6 55%, #06b6d4 100%)',
    isDark: true,
    pageBg: 'bg-[#07080d] text-zinc-100',
    accentHex: '#a855f7',
    secondaryHex: '#38bdf8',
    heatmapPalette: ['#151824', '#3b1f6e', '#6d28d9', '#a855f7', '#38bdf8'],
  },
  2: {
    id: 2,
    key: 'receipt',
    nameEn: 'Thermal Receipt',
    nameZh: '算力热敏小票',
    swatch: 'linear-gradient(135deg, #f7f4eb 0%, #e5dfd0 60%, #1c1917 100%)',
    isDark: false,
    pageBg: 'bg-[#e9e4d7] text-stone-900',
    accentHex: '#1c1917',
    secondaryHex: '#d97706',
    heatmapPalette: ['#e2ddd0', '#c7bfb0', '#8c8374', '#4a453c', '#181512'],
  },
  3: {
    id: 3,
    key: 'swiss',
    nameEn: 'Swiss Editorial',
    nameZh: '瑞士撞色海报',
    swatch: 'linear-gradient(135deg, #f4efe6 0%, #ff3b1f 55%, #111111 100%)',
    isDark: false,
    pageBg: 'bg-[#f4efe6] text-[#111111]',
    accentHex: '#ff3b1f',
    secondaryHex: '#0047ff',
    heatmapPalette: ['#e6dfd3', '#ffb4a6', '#ff745c', '#ff3b1f', '#111111'],
  },
  4: {
    id: 4,
    key: 'frosted',
    nameEn: 'Frosted Studio',
    nameZh: '极简磨砂白卡',
    swatch: 'linear-gradient(135deg, #ffffff 0%, #e0e7ff 55%, #bae6fd 100%)',
    isDark: false,
    pageBg: 'bg-[#f4f6fb] text-slate-900',
    accentHex: '#4f46e5',
    secondaryHex: '#0ea5e9',
    heatmapPalette: ['#e6eaf4', '#c7d2fe', '#818cf8', '#4f46e5', '#0284c7'],
  },
};

export const THEME_IDS: ThemeId[] = [1, 2, 3, 4];

const THEME_STORAGE_KEY = 'ai-token-wrapped-theme';

function parseThemeId(raw: string | null | undefined): ThemeId | null {
  const num = Number(raw);
  if (num === 1 || num === 2 || num === 3 || num === 4) return num;
  return null;
}

export function saveThemePreference(id: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, String(id));
  } catch {
    // ignore storage errors (e.g. private browsing)
  }
}

export function detectInitialTheme(): ThemeId {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const fromUrl = parseThemeId(params.get('theme') ?? hashParams.get('theme'));
  if (fromUrl) return fromUrl;

  try {
    const fromStorage = parseThemeId(window.localStorage.getItem(THEME_STORAGE_KEY));
    if (fromStorage) return fromStorage;
  } catch {
    // ignore storage errors
  }

  return 1;
}
