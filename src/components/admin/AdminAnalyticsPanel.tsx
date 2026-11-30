import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeftRight, BarChart3, Download, GraduationCap, TrendingUp } from 'lucide-react';
import type { Enrollment, UsdtOrder } from '../../types';
import { downloadCsv, fmtUSD, tsToMs } from '../../utils/format';

interface AdminAnalyticsPanelProps {
  enrollments: Enrollment[];
  usdtOrders: UsdtOrder[];
  canApprovals: boolean;
  canUsdt: boolean;
  searchActive?: boolean;
  searchQuery?: string;
  onClearSearch?: () => void;
  onOpenDesk?: (desk: 'ledger' | 'usdt') => void;
}

type WindowDays = 7 | 14 | 30;
type StatusScope = 'all' | 'settled';

interface DailyAnalyticsRow {
  dayKey: string;
  label: string;
  fullDate: string;
  enrollmentsTotal: number;
  enrollmentsApproved: number;
  enrollmentsPending: number;
  tuitionUSD: number;
  usdtVolume: number;
  usdtBuy: number;
  usdtSell: number;
  usdtOrderCount: number;
}

function toLocalDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtUsdtCompact(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(0)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function fmtUsdtFull(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n)} USDT`;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyAnalyticsRow }>;
}

const EnrollmentChartTooltip: React.FC<ChartTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="vrs-glass rounded-xl px-3.5 py-2.5 text-xs shadow-xl space-y-1.5 min-w-[185px]">
      <div className="border-b border-black/10 dark:border-white/10 pb-1 font-mono-num font-bold text-[#11141B] dark:text-white">
        {row.fullDate}
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-slate-600 dark:text-slate-400">Total Enrollments</span>
        <strong className="text-[#11141B] dark:text-white">{row.enrollmentsTotal}</strong>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-emerald-700 dark:text-[#22E6B8]">Approved</span>
        <span className="font-bold text-emerald-700 dark:text-[#22E6B8]">
          {row.enrollmentsApproved}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-[#8E6B0C] dark:text-[#F3CE68]">Pending / Unverified</span>
        <span className="font-bold text-[#8E6B0C] dark:text-[#F3CE68]">
          {row.enrollmentsPending}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums pt-1 border-t border-black/10 dark:border-white/10 text-[11px]">
        <span className="text-slate-600 dark:text-slate-400">Tuition Value</span>
        <strong className="text-[#11141B] dark:text-white">{fmtUSD(row.tuitionUSD)}</strong>
      </div>
    </div>
  );
};

const UsdtChartTooltip: React.FC<ChartTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="vrs-glass rounded-xl px-3.5 py-2.5 text-xs shadow-xl space-y-1.5 min-w-[195px]">
      <div className="border-b border-black/10 dark:border-white/10 pb-1 font-mono-num font-bold text-[#11141B] dark:text-white">
        {row.fullDate}
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-slate-600 dark:text-slate-400">Total Volume</span>
        <strong className="text-[#11141B] dark:text-white">{fmtUsdtFull(row.usdtVolume)}</strong>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-[#8E6B0C] dark:text-[#F3CE68]">Buy USDT</span>
        <span className="font-bold text-[#8E6B0C] dark:text-[#F3CE68]">
          {fmtUsdtFull(row.usdtBuy)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums">
        <span className="text-emerald-700 dark:text-[#22E6B8]">Sell USDT</span>
        <span className="font-bold text-emerald-700 dark:text-[#22E6B8]">
          {fmtUsdtFull(row.usdtSell)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 font-mono-num tabular-nums pt-1 border-t border-black/10 dark:border-white/10 text-[11px]">
        <span className="text-slate-600 dark:text-slate-400">Orders</span>
        <strong className="text-[#11141B] dark:text-white">{row.usdtOrderCount}</strong>
      </div>
    </div>
  );
};

export const AdminAnalyticsPanel: React.FC<AdminAnalyticsPanelProps> = ({
  enrollments,
  usdtOrders,
  canApprovals,
  canUsdt,
  searchActive = false,
  searchQuery = '',
  onClearSearch,
  onOpenDesk,
}) => {
  const [windowDays, setWindowDays] = useState<WindowDays>(30);
  const [statusScope, setStatusScope] = useState<StatusScope>('all');

  const analytics = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rows: DailyAnalyticsRow[] = [];
    const byKey = new Map<string, DailyAnalyticsRow>();
    const shortFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
    const fullFmt = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dayKey = toLocalDayKey(d.getTime());
      const row: DailyAnalyticsRow = {
        dayKey,
        label: shortFmt.format(d),
        fullDate: fullFmt.format(d),
        enrollmentsTotal: 0,
        enrollmentsApproved: 0,
        enrollmentsPending: 0,
        tuitionUSD: 0,
        usdtVolume: 0,
        usdtBuy: 0,
        usdtSell: 0,
        usdtOrderCount: 0,
      };
      rows.push(row);
      byKey.set(dayKey, row);
    }

    let totalEnrollments = 0;
    let approvedEnrollments = 0;
    let totalTuitionUSD = 0;

    if (canApprovals) {
      for (const enr of enrollments) {
        if (statusScope === 'settled' && enr.status !== 'approved') continue;
        const ms =
          tsToMs(enr.createdAt) || tsToMs(enr.approvedAt) || tsToMs(enr.updatedAt);
        if (!ms) continue;
        const bucket = byKey.get(toLocalDayKey(ms));
        if (!bucket) continue;

        bucket.enrollmentsTotal += 1;
        totalEnrollments += 1;
        if (enr.status === 'approved') {
          bucket.enrollmentsApproved += 1;
          approvedEnrollments += 1;
        } else {
          bucket.enrollmentsPending += 1;
        }
        const usd = Math.max(0, Number(enr.amountUSD || 0));
        bucket.tuitionUSD = Number((bucket.tuitionUSD + usd).toFixed(2));
        totalTuitionUSD = Number((totalTuitionUSD + usd).toFixed(2));
      }
    }

    let totalUsdtVolume = 0;
    let totalUsdtBuy = 0;
    let totalUsdtSell = 0;
    let totalUsdtOrders = 0;
    let declinedUsdtCount = 0;

    if (canUsdt) {
      for (const ord of usdtOrders) {
        const ms = tsToMs(ord.createdAt) || tsToMs(ord.updatedAt);
        if (!ms) continue;
        const bucket = byKey.get(toLocalDayKey(ms));
        if (!bucket) continue;

        if (ord.status === 'declined') {
          declinedUsdtCount += 1;
          continue;
        }
        if (statusScope === 'settled' && ord.status !== 'completed') {
          continue;
        }

        const amt = Math.max(0, Number(ord.amount || 0));
        if (ord.side === 'buy') {
          bucket.usdtBuy = Number((bucket.usdtBuy + amt).toFixed(2));
          totalUsdtBuy = Number((totalUsdtBuy + amt).toFixed(2));
        } else {
          bucket.usdtSell = Number((bucket.usdtSell + amt).toFixed(2));
          totalUsdtSell = Number((totalUsdtSell + amt).toFixed(2));
        }
        bucket.usdtVolume = Number((bucket.usdtVolume + amt).toFixed(2));
        bucket.usdtOrderCount += 1;
        totalUsdtVolume = Number((totalUsdtVolume + amt).toFixed(2));
        totalUsdtOrders += 1;
      }
    }

    let peakEnrollmentDay: DailyAnalyticsRow | null = null;
    let peakUsdtDay: DailyAnalyticsRow | null = null;
    for (const r of rows) {
      if (
        r.enrollmentsTotal > 0 &&
        (!peakEnrollmentDay || r.enrollmentsTotal > peakEnrollmentDay.enrollmentsTotal)
      ) {
        peakEnrollmentDay = r;
      }
      if (r.usdtVolume > 0 && (!peakUsdtDay || r.usdtVolume > peakUsdtDay.usdtVolume)) {
        peakUsdtDay = r;
      }
    }

    const approvalRate =
      totalEnrollments > 0 ? Math.round((approvedEnrollments / totalEnrollments) * 100) : 0;

    return {
      rows,
      totalEnrollments,
      approvedEnrollments,
      totalTuitionUSD,
      approvalRate,
      totalUsdtVolume,
      totalUsdtBuy,
      totalUsdtSell,
      totalUsdtOrders,
      declinedUsdtCount,
      avgEnrollPerDay: Number((totalEnrollments / windowDays).toFixed(1)),
      avgUsdtPerDay: Number((totalUsdtVolume / windowDays).toFixed(1)),
      peakEnrollmentDay,
      peakUsdtDay,
    };
  }, [enrollments, usdtOrders, canApprovals, canUsdt, windowDays, statusScope]);

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Total Enrollments',
      'Approved Enrollments',
      'Pending Enrollments',
      'Tuition USD',
      'Total USDT Volume',
      'Buy USDT',
      'Sell USDT',
      'USDT Orders',
    ];
    const rows = analytics.rows.map((r) => [
      r.dayKey,
      r.enrollmentsTotal,
      r.enrollmentsApproved,
      r.enrollmentsPending,
      r.tuitionUSD,
      r.usdtVolume,
      r.usdtBuy,
      r.usdtSell,
      r.usdtOrderCount,
    ]);
    downloadCsv(`vrstrade-analytics-${windowDays}d.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Top Filter & Export Bar */}
      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Analytics time window"
            className="inline-flex items-center rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-1 gap-1"
          >
            {([30, 14, 7] as const).map((days) => {
              const active = windowDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setWindowDays(days)}
                  className={`px-3 py-1.5 rounded-md font-mono-num text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#D4AF37] text-[#090B0E]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                  }`}
                >
                  Last {days} Days
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Analytics status filter"
            className="inline-flex items-center rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-1 gap-1"
          >
            <button
              type="button"
              onClick={() => setStatusScope('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                statusScope === 'all'
                  ? 'bg-[#11141B] text-white dark:bg-white dark:text-[#090B0E]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
              }`}
            >
              All Activity
            </button>
            <button
              type="button"
              onClick={() => setStatusScope('settled')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                statusScope === 'settled'
                  ? 'bg-[#11141B] text-white dark:bg-white dark:text-[#090B0E]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
              }`}
            >
              Approved &amp; Completed
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {searchActive && onClearSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="vrs-btn-secondary h-9 px-3 text-xs whitespace-nowrap"
            >
              Clear Search &ldquo;{searchQuery}&rdquo;
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="vrs-btn-gold-outline h-9 px-3.5 text-xs whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download CSV
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {canApprovals && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {windowDays}-Day Enrollments
            </div>
            <div className="font-mono-num tabular-nums text-2xl font-extrabold text-[#11141B] dark:text-white">
              {analytics.totalEnrollments}
            </div>
            <div className="font-mono-num tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
              {analytics.approvedEnrollments} approved · {analytics.approvalRate}% rate ·{' '}
              {analytics.avgEnrollPerDay}/day
            </div>
          </div>
        )}

        {canApprovals && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {windowDays}-Day Tuition Value
            </div>
            <div className="font-mono-num tabular-nums text-2xl font-extrabold text-[#8E6B0C] dark:text-[#F3CE68]">
              {fmtUSD(analytics.totalTuitionUSD)}
            </div>
            <div className="font-mono-num tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
              {analytics.peakEnrollmentDay
                ? `Peak: ${analytics.peakEnrollmentDay.enrollmentsTotal} on ${analytics.peakEnrollmentDay.label}`
                : 'No enrollment spikes yet'}
            </div>
          </div>
        )}

        {canUsdt && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {windowDays}-Day USDT Volume
            </div>
            <div className="font-mono-num tabular-nums text-2xl font-extrabold text-emerald-700 dark:text-[#22E6B8]">
              {fmtUsdtFull(analytics.totalUsdtVolume)}
            </div>
            <div className="font-mono-num tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
              {analytics.totalUsdtOrders} orders · {fmtUsdtCompact(analytics.avgUsdtPerDay)} USDT/day
              {analytics.declinedUsdtCount > 0 ? ` · ${analytics.declinedUsdtCount} declined excl.` : ''}
            </div>
          </div>
        )}

        {canUsdt && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Buy vs Sell Breakdown
            </div>
            <div className="font-mono-num tabular-nums text-lg font-extrabold text-[#11141B] dark:text-white leading-tight pt-0.5">
              {fmtUsdtCompact(analytics.totalUsdtBuy)} Buy / {fmtUsdtCompact(analytics.totalUsdtSell)} Sell
            </div>
            <div className="font-mono-num tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
              {analytics.peakUsdtDay
                ? `Peak: ${fmtUsdtFull(analytics.peakUsdtDay.usdtVolume)} on ${analytics.peakUsdtDay.label}`
                : 'No USDT trades recorded yet'}
            </div>
          </div>
        )}
      </div>

      {/* Charts Grid */}
      <div
        className={`grid grid-cols-1 ${
          canApprovals && canUsdt ? 'xl:grid-cols-2' : ''
        } gap-5`}
      >
        {/* Daily Enrollment Counts Chart */}
        {canApprovals && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-[#8E6B0C] dark:text-[#F3CE68]" />
                  Daily Enrollment Counts
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Approved vs pending/unverified student signups over the last {windowDays} days.
                </p>
              </div>
              {onOpenDesk && (
                <button
                  type="button"
                  onClick={() => onOpenDesk('ledger')}
                  className="text-xs font-semibold text-[#8E6B0C] dark:text-[#F3CE68] hover:underline whitespace-nowrap"
                >
                  Open Ledger
                </button>
              )}
            </div>

            <div className="w-full min-w-0 h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={analytics.rows}
                  margin={{ top: 8, right: 10, left: -12, bottom: 2 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke="rgba(148,163,184,0.18)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'ui-monospace, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'ui-monospace, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    content={<EnrollmentChartTooltip />}
                    cursor={{ fill: 'rgba(212, 175, 55, 0.08)' }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    iconType="circle"
                  />
                  <Bar
                    dataKey="enrollmentsApproved"
                    name="Approved"
                    stackId="enrollments"
                    fill="#10B981"
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="enrollmentsPending"
                    name="Pending / Unverified"
                    stackId="enrollments"
                    fill="#E8B93F"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {analytics.totalEnrollments === 0 && (
              <div className="pt-2 border-t border-black/10 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <TrendingUp className="w-3.5 h-3.5 text-[#8E6B0C] dark:text-[#F3CE68] shrink-0" />
                <span>
                  No enrollments matched the last {windowDays} days yet. Daily bars populate automatically as students enroll.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Daily USDT Volume Chart */}
        {canUsdt && (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-emerald-700 dark:text-[#22E6B8]" />
                  Daily USDT Desk Volume
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Total daily Buy + Sell USDT volume over the last {windowDays} days.
                </p>
              </div>
              {onOpenDesk && (
                <button
                  type="button"
                  onClick={() => onOpenDesk('usdt')}
                  className="text-xs font-semibold text-emerald-700 dark:text-[#22E6B8] hover:underline whitespace-nowrap"
                >
                  Open USDT Desk
                </button>
              )}
            </div>

            <div className="w-full min-w-0 h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={analytics.rows}
                  margin={{ top: 8, right: 10, left: -4, bottom: 2 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke="rgba(148,163,184,0.18)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'ui-monospace, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                  />
                  <YAxis
                    tickFormatter={fmtUsdtCompact}
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'ui-monospace, monospace' }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    content={<UsdtChartTooltip />}
                    cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                    iconType="circle"
                  />
                  <Bar
                    dataKey="usdtBuy"
                    name="Buy USDT"
                    stackId="usdt"
                    fill="#E8B93F"
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="usdtSell"
                    name="Sell USDT"
                    stackId="usdt"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {analytics.totalUsdtVolume === 0 && (
              <div className="pt-2 border-t border-black/10 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <BarChart3 className="w-3.5 h-3.5 text-emerald-700 dark:text-[#22E6B8] shrink-0" />
                <span>
                  No USDT volume matched the last {windowDays} days yet. Daily bars populate automatically as Buy/Sell orders are placed.
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
