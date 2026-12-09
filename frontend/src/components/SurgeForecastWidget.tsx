import React from 'react';
import { TrendingUp } from 'lucide-react';
import { Hospital } from '../types';

interface SurgeForecastWidgetProps {
  hospital: Hospital;
  incomingCount: number;
}

export const SurgeForecastWidget: React.FC<SurgeForecastWidgetProps> = ({
  hospital,
  incomingCount,
}) => {
  const totalCriticalCap = hospital.totalBeds.icu + hospital.totalBeds.ventilator;
  const openCritical = hospital.beds.icu + hospital.beds.ventilator;
  const currentOccPct = Math.min(
    100,
    Math.round(((totalCriticalCap - openCritical) / Math.max(1, totalCriticalCap)) * 100)
  );

  const hourlyPressure = Math.round(hospital.inflowRate * 2.2 + incomingCount * 4);
  const points = [
    { label: 'Now', pct: currentOccPct },
    { label: '+30m', pct: Math.min(100, currentOccPct + Math.round(hourlyPressure * 0.45)) },
    { label: '+60m', pct: Math.min(100, currentOccPct + Math.round(hourlyPressure * 0.85)) },
    { label: '+90m', pct: Math.min(100, currentOccPct + Math.round(hourlyPressure * 1.15)) },
    { label: '+120m', pct: Math.min(100, currentOccPct + Math.round(hourlyPressure * 1.35)) },
  ];

  const peakPct = points[points.length - 1].pct;
  const highSurge = peakPct >= 88;

  const width = 340;
  const height = 100;
  const padX = 24;
  const padY = 14;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const coords = points.map((p, idx) => {
    const x = padX + (idx / (points.length - 1)) * usableW;
    const y = padY + (1 - p.pct / 100) * usableH;
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
    height - padY
  ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const strokeColor = highSurge ? '#FB7185' : '#38BDF8';
  const lastCoord = coords[coords.length - 1];

  return (
    <div className="premium-card rounded-2xl p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
            AI 2-Hour Surge Forecast
          </div>
          <h3 className="mt-0.5 text-sm font-bold text-white">
            Critical Occupancy Trend
          </h3>
        </div>
        <span
          className={`font-mono-data tabular-nums rounded-md px-2 py-0.5 text-xs font-bold ${
            highSurge
              ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
              : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
          }`}
        >
          {peakPct}% Peak (+2h)
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height + 18}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id="surgeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[50, 85].map((pct) => {
          const y = padY + (1 - pct / 100) * usableH;
          return (
            <line
              key={pct}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke={pct === 85 ? 'rgba(251,113,133,0.45)' : 'rgba(255,255,255,0.1)'}
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill="url(#surgeGrad)" />
        <path
          key={`${hospital.id}-${peakPct}`}
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          className="animate-draw-line"
        />

        <circle cx={lastCoord.x} cy={lastCoord.y} r="7" fill={strokeColor} opacity="0.22">
          <animate attributeName="r" values="4;10;4" dur="2.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.35;0;0.35" dur="2.2s" repeatCount="indefinite" />
        </circle>

        {coords.map((c) => (
          <g key={c.label}>
            <circle cx={c.x} cy={c.y} r="3.4" fill="#0A0E17" stroke={strokeColor} strokeWidth="2.2" />
            <text
              x={c.x}
              y={c.y - 8}
              textAnchor="middle"
              className="fill-slate-200 text-[9px] font-semibold"
              style={{ fontFamily: 'JetBrains Mono, monospace' }}
            >
              {c.pct}%
            </text>
            <text
              x={c.x}
              y={height + 10}
              textAnchor="middle"
              className="fill-slate-400 text-[9px] font-medium"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>

      <p className="mt-2 border-t border-slate-800 pt-2.5 text-xs text-slate-400">
        Inflow rate{' '}
        <span className="font-mono-data font-semibold text-white">{hospital.inflowRate}/hr</span>
        {incomingCount > 0 ? ` + ${incomingCount} incoming EMS` : ''}.{' '}
        {highSurge
          ? 'Recommend preparing step-down transfers to protect ICU buffer.'
          : 'Adequate capacity buffer projected.'}
      </p>
    </div>
  );
};
