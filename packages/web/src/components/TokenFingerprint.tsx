import type { WrappedReport } from '@ai-token-wrapped/core';
import type { ThemeId } from '../lib/themes';

interface TokenFingerprintProps {
  report: WrappedReport;
  themeId: ThemeId;
  size?: number;
  className?: string;
}

const PALETTES: Record<ThemeId, string[]> = {
  1: ['#c084fc', '#38bdf8', '#34d399', '#f472b6', '#fbbf24'],
  2: ['#181512', '#57534e', '#a8a29e', '#d97706', '#292524'],
  3: ['#ff3b1f', '#111111', '#0047ff', '#d97706', '#059669'],
  4: ['#4f46e5', '#0ea5e9', '#8b5cf6', '#10b981', '#ec4899'],
};

function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const safeEnd = Math.min(endAngle, startAngle + 359.5);
  const [x1, y1] = polar(cx, cy, r, startAngle);
  const [x2, y2] = polar(cx, cy, r, safeEnd);
  const largeArc = safeEnd - startAngle > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Pure deterministic generative vector totem forged from:
 * - Outer orbital wave: 12 monthly token energy levels
 * - Middle segmented arcs: Top 5 model share spectrum
 * - Inner 24 radial rays: 24-hour coding bio-clock rhythm
 * 100% pure SVG — renders razor-sharp in both browser preview and 2x Retina PNG export.
 */
export function TokenFingerprint({ report, themeId, size = 180, className = '' }: TokenFingerprintProps) {
  const colors = PALETTES[themeId];
  const cx = 100;
  const cy = 100;

  const hourly = report.rhythm.hourly;
  const maxHour = Math.max(1, ...hourly);

  const monthly = report.monthly;
  const maxMonth = Math.max(1, ...monthly.map((m) => m.tokens));

  // Build 12-month closed energy polygon
  const monthPoints: string[] = [];
  for (let i = 0; i < 12; i++) {
    const val = monthly[i]?.tokens ?? 0;
    const norm = Math.pow(val / maxMonth, 0.65);
    const r = 68 + norm * 22;
    const angle = i * 30;
    const [x, y] = polar(cx, cy, r, angle);
    monthPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  // Build model spectrum arcs
  const top5 = report.topModels.slice(0, 5);
  const sumTop = Math.max(
    0.0001,
    top5.reduce((acc, m) => acc + m.share, 0),
  );
  const arcs: Array<{ d: string; color: string; strokeWidth: number }> = [];
  let cursorAngle = 0;
  top5.forEach((m, idx) => {
    const sweep = (m.share / sumTop) * 340;
    if (sweep > 4) {
      arcs.push({
        d: describeArc(cx, cy, 55, cursorAngle + 2, cursorAngle + sweep - 2),
        color: colors[idx % colors.length]!,
        strokeWidth: idx === 0 ? 5.5 : 4,
      });
    }
    cursorAngle += sweep + 4;
  });

  // Inner 24-hour radial ticks
  const rays = hourly.map((val, h) => {
    const norm = Math.pow(val / maxHour, 0.55);
    const r1 = 22;
    const r2 = 24 + norm * 23;
    const angle = h * 15;
    const [x1, y1] = polar(cx, cy, r1, angle);
    const [x2, y2] = polar(cx, cy, r2, angle);
    const isNight = h >= 0 && h < 5;
    return {
      x1,
      y1,
      x2,
      y2,
      color: isNight ? colors[3]! : h === report.rhythm.peakHour ? colors[0]! : colors[1]!,
      opacity: 0.35 + norm * 0.65,
      width: h === report.rhythm.peakHour ? 2.8 : 1.7,
    };
  });

  const ringStroke = themeId === 1 ? 'rgba(255,255,255,0.14)' : 'rgba(17,17,17,0.14)';
  const subtleFill = themeId === 1 ? 'rgba(168,85,247,0.09)' : themeId === 3 ? 'rgba(255,59,31,0.08)' : 'rgba(79,70,229,0.07)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Unique Token Fingerprint Totem"
    >
      {/* Precision orbital reference circles */}
      <circle cx={cx} cy={cy} r={92} stroke={ringStroke} strokeWidth="0.75" strokeDasharray="2 4" />
      <circle cx={cx} cy={cy} r={66} stroke={ringStroke} strokeWidth="0.75" />
      <circle cx={cx} cy={cy} r={20} stroke={ringStroke} strokeWidth="1" />

      {/* 12-month energy polygon */}
      <polygon
        points={monthPoints.join(' ')}
        fill={subtleFill}
        stroke={colors[0]}
        strokeWidth="1.4"
        strokeLinejoin="round"
        opacity="0.9"
      />

      {/* Top model spectrum arcs */}
      {arcs.map((arc, i) => (
        <path
          key={i}
          d={arc.d}
          stroke={arc.color}
          strokeWidth={arc.strokeWidth}
          strokeLinecap="round"
        />
      ))}

      {/* 24-hour coding rhythm rays */}
      {rays.map((ray, i) => (
        <line
          key={i}
          x1={ray.x1.toFixed(2)}
          y1={ray.y1.toFixed(2)}
          x2={ray.x2.toFixed(2)}
          y2={ray.y2.toFixed(2)}
          stroke={ray.color}
          strokeWidth={ray.width}
          strokeLinecap="round"
          opacity={ray.opacity.toFixed(2)}
        />
      ))}

      {/* Core sigil */}
      <circle cx={cx} cy={cy} r={10} fill={colors[0]} opacity="0.2" />
      <circle cx={cx} cy={cy} r={4.5} fill={colors[0]} />
    </svg>
  );
}
