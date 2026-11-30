import React, { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { PortfolioHistoryPoint } from '../types';
import { fmtUSD } from '../utils/format';

interface PortfolioEquityChartProps {
  points: PortfolioHistoryPoint[];
  capital: number;
  equity: number;
  pl: number;
  previewEquity?: number | null;
  title?: string;
  height?: number;
}

interface ChartNode {
  date: string;
  equity: number;
  delta: number;
  netPl: number;
  isPreview?: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartNode }>;
  capital: number;
}

const EquityTooltip: React.FC<CustomTooltipProps> = ({ active, payload, capital }) => {
  if (!active || !payload || payload.length === 0) return null;
  const node = payload[0]?.payload;
  if (!node) return null;
  const up = node.netPl >= 0;
  const stepUp = node.delta >= 0;

  return (
    <div className="vrs-glass rounded-xl px-3.5 py-2.5 text-xs shadow-xl space-y-1 min-w-[175px]">
      <div className="flex items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-1">
        <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
          {node.isPreview ? 'Pending Preview' : node.date}
        </span>
        {node.isPreview && (
          <span className="font-mono-num text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#E8B93F]/20 text-[#8E6B0C] dark:text-[#F3CE68] font-bold">
            Draft
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num">
        <span className="text-slate-500 dark:text-slate-400">Balance</span>
        <strong className="text-[#11141B] dark:text-white">{fmtUSD(node.equity)}</strong>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num">
        <span className="text-slate-500 dark:text-slate-400">Step P/L</span>
        <span
          className={`font-bold ${
            stepUp ? 'text-emerald-600 dark:text-[#22E6B8]' : 'text-rose-500'
          }`}
        >
          {node.delta > 0 ? '+' : ''}
          {fmtUSD(node.delta)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num text-[11px] pt-0.5 border-t border-black/10 dark:border-white/10">
        <span className="text-slate-500 dark:text-slate-400">vs {fmtUSD(capital)}</span>
        <span
          className={`font-bold ${
            up ? 'text-emerald-600 dark:text-[#22E6B8]' : 'text-rose-500'
          }`}
        >
          {node.netPl > 0 ? '+' : ''}
          {fmtUSD(node.netPl)}
        </span>
      </div>
    </div>
  );
};

export const PortfolioEquityChart: React.FC<PortfolioEquityChartProps> = ({
  points,
  capital,
  equity,
  pl,
  previewEquity = null,
  title = 'Live Balance & P/L Line Chart',
  height = 220,
}) => {
  const series = useMemo<ChartNode[]>(() => {
    const base: PortfolioHistoryPoint[] =
      points && points.length > 0
        ? points
        : [
            { date: 'Start', equity: capital },
            { date: 'Current', equity },
          ];

    const normalized: PortfolioHistoryPoint[] =
      base.length === 1 ? [base[0], { date: 'Current', equity }] : base;

    const nodes: ChartNode[] = normalized.map((pt, idx) => {
      const prev = idx === 0 ? capital : normalized[idx - 1].equity;
      const val = Number(pt.equity || 0);
      return {
        date: pt.date,
        equity: val,
        delta: Number((val - prev).toFixed(2)),
        netPl: Number((val - capital).toFixed(2)),
      };
    });

    if (
      previewEquity !== null &&
      Number.isFinite(previewEquity) &&
      previewEquity !== nodes[nodes.length - 1]?.equity
    ) {
      const lastEq = nodes[nodes.length - 1]?.equity ?? equity;
      nodes.push({
        date: 'Preview',
        equity: Number(previewEquity),
        delta: Number((previewEquity - lastEq).toFixed(2)),
        netPl: Number((previewEquity - capital).toFixed(2)),
        isPreview: true,
      });
    }

    return nodes;
  }, [points, capital, equity, previewEquity]);

  const isOverallUp = pl >= 0;
  const lineColor = isOverallUp ? '#10B981' : '#F43F5E';
  const latestNode = series[series.length - 1];

  const [yMin, yMax] = useMemo(() => {
    const vals = series.map((s) => s.equity);
    vals.push(capital);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(25, (max - min) * 0.16);
    return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
  }, [series, capital]);

  return (
    <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isOverallUp ? (
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-[#22E6B8] shrink-0" />
          ) : (
            <TrendingDown className="w-4 h-4 text-rose-500 shrink-0" />
          )}
          <span className="text-xs font-bold text-[#11141B] dark:text-white">{title}</span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono-num">
          <span className="text-slate-600 dark:text-slate-400">
            Balance <strong className="text-[#11141B] dark:text-white">{fmtUSD(equity)}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-400">
            ·
          </span>
          <span
            className={`font-bold ${
              isOverallUp ? 'text-emerald-600 dark:text-[#22E6B8]' : 'text-rose-500'
            }`}
          >
            {pl >= 0 ? '+' : ''}
            {fmtUSD(pl)}
          </span>
        </div>
      </div>

      {/* Recharts Balance Progression Line Chart */}
      <div className="w-full min-w-0" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={series}
            margin={{ top: 10, right: 12, left: 4, bottom: 2 }}
          >
            <defs>
              <linearGradient id="vrsRechartsUpGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id="vrsRechartsDownGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.01} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 4" stroke="rgba(148,163,184,0.16)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
              minTickGap={22}
            />
            <YAxis
              domain={[yMin, yMax]}
              tickFormatter={(v: number) => `$${Math.round(v)}`}
              tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              axisLine={false}
              tickLine={false}
              width={54}
            />
            <Tooltip
              content={<EquityTooltip capital={capital} />}
              cursor={{ stroke: 'rgba(232, 185, 63, 0.45)', strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <ReferenceLine
              y={capital}
              stroke="#D4AF37"
              strokeDasharray="5 4"
              strokeOpacity={0.65}
              label={{
                value: `Capital ${fmtUSD(capital)}`,
                position: 'insideTopRight',
                fill: '#D4AF37',
                fontSize: 9.5,
                fontFamily: 'JetBrains Mono, monospace',
              }}
            />

            <Area
              type="monotone"
              dataKey="equity"
              stroke="none"
              fill={isOverallUp ? 'url(#vrsRechartsUpGrad)' : 'url(#vrsRechartsDownGrad)'}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="equity"
              stroke={lineColor}
              strokeWidth={2.75}
              dot={(dotProps) => {
                const { cx, cy, payload, index } = dotProps as {
                  cx?: number;
                  cy?: number;
                  payload?: ChartNode;
                  index?: number;
                };
                if (typeof cx !== 'number' || typeof cy !== 'number') {
                  return <g key={`empty-${index ?? 0}`} />;
                }
                const isPrev = payload?.isPreview;
                const stepUp = (payload?.delta ?? 0) >= 0;
                const fill = isPrev
                  ? '#E8B93F'
                  : index === 0
                  ? '#D4AF37'
                  : stepUp
                  ? '#10B981'
                  : '#F43F5E';
                return (
                  <circle
                    key={`dot-${index ?? 0}`}
                    cx={cx}
                    cy={cy}
                    r={isPrev ? 4.5 : 3.5}
                    fill={fill}
                    stroke="#090B0E"
                    strokeWidth={1.5}
                  />
                );
              }}
              activeDot={{ r: 5.5, stroke: '#E8B93F', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Checkpoint Summary Footer */}
      {latestNode && (
        <div className="pt-2 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: latestNode.isPreview ? '#E8B93F' : lineColor,
              }}
            />
            <span>
              {latestNode.isPreview ? 'Pending Entry Preview' : `Latest: ${latestNode.date}`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{series.length} checkpoints</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#11141B] dark:text-white">
              {fmtUSD(latestNode.equity)}
            </span>
            {latestNode.delta !== 0 && (
              <span
                className={`font-bold ${
                  latestNode.delta > 0 ? 'text-emerald-600 dark:text-[#22E6B8]' : 'text-rose-500'
                }`}
              >
                ({latestNode.delta > 0 ? '+' : ''}
                {fmtUSD(latestNode.delta)})
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
