import { useState } from 'react';
import type { HeatmapCell } from '@ai-token-wrapped/core';
import { formatTokens, type Lang } from '../lib/i18n';
import { THEMES, type ThemeId } from '../lib/themes';

interface HeatmapGridProps {
  cells: HeatmapCell[];
  themeId: ThemeId;
  lang: Lang;
  compact?: boolean;
}

export function HeatmapGrid({ cells, themeId, lang, compact = false }: HeatmapGridProps) {
  const palette = THEMES[themeId].heatmapPalette;
  const [hovered, setHovered] = useState<HeatmapCell | null>(null);

  // Organize cells into week columns (7 rows, Sun..Sat)
  if (cells.length === 0) return null;

  const firstDow = new Date(`${cells[0]!.date}T00:00:00Z`).getUTCDay();
  const padded: Array<HeatmapCell | null> = [
    ...Array.from({ length: firstDow }, () => null),
    ...cells,
  ];
  const weeks: Array<Array<HeatmapCell | null>> = [];
  for (let i = 0; i < padded.length; i += 7) {
    const col = padded.slice(i, i + 7);
    while (col.length < 7) col.push(null);
    weeks.push(col);
  }

  const cellSize = compact ? 5.5 : 10;
  const gap = compact ? 1.8 : 2.8;
  const width = weeks.length * (cellSize + gap);
  const height = 7 * (cellSize + gap);

  return (
    <div className="w-full">
      <div className={compact ? 'w-full overflow-hidden' : 'w-full overflow-x-auto pb-1'}>
        <svg
          viewBox={`0 0 ${width.toFixed(1)} ${height.toFixed(1)}`}
          className={compact ? 'w-full h-auto block' : 'min-w-[540px] w-full h-auto block'}
          role="img"
          aria-label="Annual AI Token Activity Heatmap"
        >
          {weeks.map((week, wi) =>
            week.map((cell, di) => {
              if (!cell) return null;
              const x = wi * (cellSize + gap);
              const y = di * (cellSize + gap);
              const fill = palette[cell.level];
              return (
                <rect
                  key={cell.date}
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  rx={compact ? 1.2 : 2.2}
                  fill={fill}
                  className={compact ? '' : 'transition-opacity hover:opacity-80 cursor-pointer'}
                  onMouseEnter={compact ? undefined : () => setHovered(cell)}
                  onMouseLeave={compact ? undefined : () => setHovered(null)}
                />
              );
            }),
          )}
        </svg>
      </div>

      {!compact && (
        <div className="mt-2 flex items-center justify-between text-xs opacity-75 font-mono-tech">
          <div>
            {hovered ? (
              <span>
                {hovered.date} · <strong>{formatTokens(hovered.tokens)}</strong> tokens ·{' '}
                {hovered.requests} {lang === 'zh' ? '次调用' : 'reqs'}
              </span>
            ) : (
              <span>{lang === 'zh' ? '悬停方格查看每日算力消耗' : 'Hover a cell to inspect daily tokens'}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <span>{lang === 'zh' ? '少' : 'Less'}</span>
            {palette.map((c, idx) => (
              <span
                key={idx}
                className="inline-block w-2.5 h-2.5 rounded-[2px]"
                style={{ backgroundColor: c }}
              />
            ))}
            <span>{lang === 'zh' ? '多' : 'More'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
