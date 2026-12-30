import { useEffect, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { DashboardBundle, GlobalFilters, ThemeMode } from '../types/pharma';
import { formatINR, formatNumber, formatPct } from '../utils/format';
import { KpiCard } from './KpiCard';
import { EChartBox } from './EChartBox';
import { HelpTip } from './HelpTip';
import { pyodideClient } from '../lib/pyodideClient';

interface OverviewViewProps {
  bundle: DashboardBundle;
  theme: ThemeMode;
  onCrossFilter: (patch: Partial<GlobalFilters>) => void;
  onOpenProduct360: (sku: string) => void;
  onUpdateTarget: (targetInr: number) => void;
  forecastTargetInr: number;
}

export function OverviewView({
  bundle,
  theme,
  onCrossFilter,
  onOpenProduct360,
  onUpdateTarget,
  forecastTargetInr,
}: OverviewViewProps) {
  const [trendMode, setTrendMode] = useState<'monthly' | 'quarterly'>('monthly');
  const [targetDraft, setTargetDraft] = useState(forecastTargetInr ? String(forecastTargetInr) : '');
  const [advVisuals, setAdvVisuals] = useState<any>(null);
  const [raceIdx, setRaceIdx] = useState(0);
  const [racePlaying, setRacePlaying] = useState(false);
  const k = bundle.kpis;
  const f = bundle.forecast;
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!pyodideClient.isDataLoaded(bundle.cleaning.fileHash)) return;
    pyodideClient.getAdvancedVisuals().then(setAdvVisuals).catch(() => {});
  }, [bundle.cleaning.fileHash, bundle.kpis.netSales]);

  const raceMonths: string[] = advVisuals?.regionMonth?.monthLabels || [];
  useEffect(() => {
    if (!racePlaying || raceMonths.length < 2) return;
    const t = window.setInterval(() => {
      setRaceIdx((prev) => (prev + 1 >= raceMonths.length ? 0 : prev + 1));
    }, 900);
    return () => window.clearInterval(t);
  }, [racePlaying, raceMonths.length]);

  const raceOption = useMemo(() => {
    const rm = advVisuals?.regionMonth;
    if (!rm || !rm.months?.length) return null;
    const activeMonth = rm.months[Math.min(raceIdx, rm.months.length - 1)];
    const rows = rm.rows
      .filter((r: any) => r.month === activeMonth)
      .sort((a: any, b: any) => b.sales - a.sales)
      .slice(0, 10)
      .reverse();
    return {
      animationDurationUpdate: 450,
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 100, right: 56, top: 14, bottom: 26 },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#64748b',
          fontSize: 10,
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      yAxis: {
        type: 'category',
        data: rows.map((r: any) => r.region),
        axisLabel: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          realtimeSort: true,
          barMaxWidth: 22,
          data: rows.map((r: any) => ({
            value: r.sales,
            itemStyle: {
              color: r.marginPct >= 40 ? '#0e7a4d' : r.marginPct >= 25 ? (isDark ? '#4ba3e3' : '#0f6cbd') : '#b45309',
              borderRadius: [0, 6, 6, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            formatter: (p: any) => formatINR(p.value, true),
            fontSize: 10,
            color: isDark ? '#cbd5e1' : '#334155',
          },
        },
      ],
    };
  }, [advVisuals, raceIdx, isDark]);

  const trendRows = trendMode === 'monthly' ? bundle.monthly : bundle.quarterly;

  const trendOption = useMemo(
    () => ({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
      },
      legend: {
        top: 0,
        textStyle: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 },
      },
      grid: { left: 56, right: 56, top: 36, bottom: 32 },
      xAxis: {
        type: 'category',
        data: trendRows.map((r) => r.label),
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: 'INR',
          axisLabel: {
            color: isDark ? '#94a3b8' : '#64748b',
            fontSize: 10,
            formatter: (v: number) => formatINR(v, true).replace('₹', ''),
          },
          splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
        },
        {
          type: 'value',
          name: 'Margin %',
          axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10, formatter: '{value}%' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Net Sales',
          type: 'bar',
          data: trendRows.map((r) => r.sales),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd', borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 36,
        },
        {
          name: 'Gross Profit',
          type: 'bar',
          data: trendRows.map((r) => r.grossProfit),
          itemStyle: { color: isDark ? '#34d399' : '#0e7a4d', borderRadius: [4, 4, 0, 0] },
          barMaxWidth: 36,
        },
        {
          name: 'Margin %',
          type: 'line',
          yAxisIndex: 1,
          data: trendRows.map((r) => r.marginPct),
          smooth: true,
          itemStyle: { color: isDark ? '#fbbf24' : '#b45309' },
          lineStyle: { width: 2 },
        },
      ],
    }),
    [trendRows, isDark],
  );

  const waterfallOption = useMemo(() => {
    const wf = bundle.profitWaterfall;
    let running = 0;
    const assist: number[] = [];
    const bars: Array<{ value: number; itemStyle: { color: string } }> = [];
    wf.forEach((step) => {
      if (step.kind === 'start' || step.kind === 'total') {
        assist.push(0);
        bars.push({
          value: Math.abs(step.value),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd' },
        });
        running = step.value;
      } else if (step.kind === 'sub') {
        running += step.value;
        assist.push(Math.max(0, running));
        bars.push({
          value: Math.abs(step.value),
          itemStyle: { color: isDark ? '#f87171' : '#b91c1c' },
        });
      } else {
        assist.push(Math.max(0, running));
        bars.push({
          value: Math.abs(step.value),
          itemStyle: { color: isDark ? '#34d399' : '#0e7a4d' },
        });
        running += step.value;
      }
    });
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 58, right: 16, top: 22, bottom: 40 },
      xAxis: {
        type: 'category',
        data: wf.map((s) => s.name),
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10, interval: 0 },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#64748b',
          fontSize: 10,
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      series: [
        { type: 'bar', stack: 'wf', itemStyle: { color: 'transparent' }, data: assist, tooltip: { show: false } },
        { type: 'bar', stack: 'wf', data: bars, barMaxWidth: 42 },
      ],
    };
  }, [bundle.profitWaterfall, isDark]);

  const topSkuOption = useMemo(
    () => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 150, right: 24, top: 12, bottom: 24 },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#64748b',
          fontSize: 10,
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: bundle.topSkus.map((s) => (s.product.length > 22 ? s.product.slice(0, 22) + '…' : s.product)),
        axisLabel: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 10 },
      },
      series: [
        {
          name: 'Sales',
          type: 'bar',
          data: bundle.topSkus.map((s) => ({ value: s.sales, sku: s.sku })),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd', borderRadius: [0, 4, 4, 0] },
          barMaxWidth: 18,
        },
      ],
    }),
    [bundle.topSkus, isDark],
  );

  const forecastOption = useMemo(
    () => ({
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 } },
      grid: { left: 56, right: 24, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: f.monthlySeries.map((s) => s.month),
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#64748b',
          fontSize: 10,
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      series: [
        {
          name: 'Actual',
          type: 'line',
          data: f.monthlySeries.map((s) => s.actual),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd' },
          lineStyle: { width: 2.5 },
        },
        {
          name: 'Forecast / Run-rate',
          type: 'line',
          data: f.monthlySeries.map((s) => s.forecast),
          itemStyle: { color: isDark ? '#fbbf24' : '#b45309' },
          lineStyle: { type: 'dashed', width: 2 },
        },
        {
          name: 'Low',
          type: 'line',
          data: f.monthlySeries.map((s) => s.low),
          lineStyle: { opacity: 0.35, type: 'dotted' },
          symbol: 'none',
          itemStyle: { color: '#64748b' },
        },
        {
          name: 'High',
          type: 'line',
          data: f.monthlySeries.map((s) => s.high),
          lineStyle: { opacity: 0.35, type: 'dotted' },
          symbol: 'none',
          itemStyle: { color: '#64748b' },
        },
      ],
    }),
    [f.monthlySeries, isDark],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Executive Overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {bundle.cleaning.fyLabel} · {k.deltaLabel}
            {bundle.cleaning.mtdMonth && !k.deltaLabel.toLowerCase().includes('per-day')
              ? ` · ${bundle.cleaning.mtdMonth} MTD compared by per-day rate`
              : ''}
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Today (latest bill): {bundle.cleaning.todayDate}
        </div>
      </div>

      {/* Primary KPI Grid (18 metrics with count-up and hover help) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <KpiCard label="Net Sales (ex-GST)" value={formatINR(k.netSales)} numericValue={k.netSales} valueFormatter={(n) => formatINR(n)} helpKey="net_sales" delta={k.deltas.netSales} sparkline={k.sparklines.netSales} />
        <KpiCard label="Billed Value" value={formatINR(k.billedValue)} numericValue={k.billedValue} valueFormatter={(n) => formatINR(n)} helpKey="billed_value" />
        <KpiCard label="GST Amount" value={formatINR(k.gstAmount)} numericValue={k.gstAmount} valueFormatter={(n) => formatINR(n)} helpKey="gst_amount" />
        <KpiCard label="COGS" value={formatINR(k.cogs)} numericValue={k.cogs} valueFormatter={(n) => formatINR(n)} helpKey="cogs" />
        <KpiCard label="Gross Profit" value={formatINR(k.grossProfit)} numericValue={k.grossProfit} valueFormatter={(n) => formatINR(n)} helpKey="gross_profit" delta={k.deltas.grossProfit} sparkline={k.sparklines.grossProfit} />
        <KpiCard label="Margin %" value={formatPct(k.marginPct)} numericValue={k.marginPct} valueFormatter={(n) => formatPct(n)} helpKey="margin_pct" delta={k.deltas.marginPct} deltaIsPts sparkline={k.sparklines.marginPct} />

        <KpiCard label="Paid Qty" value={formatNumber(k.paidQty)} numericValue={k.paidQty} valueFormatter={(n) => formatNumber(n)} helpKey="paid_qty" delta={k.deltas.paidQty} sparkline={k.sparklines.paidQty} />
        <KpiCard label="Free Qty" value={formatNumber(k.freeQty)} numericValue={k.freeQty} valueFormatter={(n) => formatNumber(n)} helpKey="free_qty" delta={k.deltas.freeQty} invertDelta sparkline={k.sparklines.freeQty} />
        <KpiCard label="Scheme Ratio" value={formatPct(k.schemeRatioPct)} numericValue={k.schemeRatioPct} valueFormatter={(n) => formatPct(n)} helpKey="scheme_ratio" delta={k.deltas.schemeRatioPct} deltaIsPts invertDelta sparkline={k.sparklines.schemeRatioPct} />
        <KpiCard label="Scheme Cost" value={formatINR(k.schemeCost)} numericValue={k.schemeCost} valueFormatter={(n) => formatINR(n)} helpKey="scheme_cost" delta={k.deltas.schemeCost} invertDelta sparkline={k.sparklines.schemeCost} />
        <KpiCard label="Earning / Unit" value={`₹${formatNumber(k.earningPerUnit, 2)}`} numericValue={k.earningPerUnit} valueFormatter={(n) => `₹${formatNumber(n, 2)}`} helpKey="earning_per_unit" />
        <KpiCard label="Bills" value={formatNumber(k.bills)} numericValue={k.bills} valueFormatter={(n) => formatNumber(Math.round(n))} helpKey="bills" delta={k.deltas.bills} sparkline={k.sparklines.bills} />

        <KpiCard label="Avg Bill Value" value={formatINR(k.avgBillValue)} numericValue={k.avgBillValue} valueFormatter={(n) => formatINR(n)} helpKey="avg_bill_value" />
        <KpiCard label="Lines / Bill" value={formatNumber(k.linesPerBill, 1)} numericValue={k.linesPerBill} valueFormatter={(n) => formatNumber(n, 1)} helpKey="lines_per_bill" />
        <KpiCard label="Active Stockists" value={formatNumber(k.activeStockists)} numericValue={k.activeStockists} valueFormatter={(n) => formatNumber(Math.round(n))} helpKey="active_stockists" delta={k.deltas.activeStockists} sparkline={k.sparklines.activeStockists} />
        <KpiCard label="New Stockists" value={formatNumber(k.newStockists)} numericValue={k.newStockists} valueFormatter={(n) => formatNumber(Math.round(n))} helpKey="new_stockists" />
        <KpiCard label="Repeat Rate" value={formatPct(k.repeatRatePct)} numericValue={k.repeatRatePct} valueFormatter={(n) => formatPct(n)} helpKey="repeat_rate" />
        <KpiCard label="Active SKUs" value={formatNumber(k.activeSkus)} numericValue={k.activeSkus} valueFormatter={(n) => formatNumber(Math.round(n))} helpKey="active_skus" delta={k.deltas.activeSkus} sparkline={k.sparklines.activeSkus} />
      </div>

      {/* Trends & Waterfall */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2">
          <EChartBox
            title={trendMode === 'monthly' ? 'Monthly Sales, Profit & Margin' : 'Quarterly Sales, Profit & Margin'}
            subtitle="INR ex-GST bars with Margin % line · Click a bar to cross-filter"
            headerAction={
              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
                {(['monthly', 'quarterly'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTrendMode(m)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors capitalize whitespace-nowrap ${
                      trendMode === m
                        ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            }
            option={trendOption}
            height={300}
            theme={theme}
            className="h-full flex flex-col justify-between"
            exportName="sales_profit_trend"
            onPointClick={(p) => {
              const row = trendRows[p.dataIndex];
              if (row) onCrossFilter({ period: row.month });
            }}
          />
        </div>
        <EChartBox
          title="Profit Waterfall"
          subtitle="Sales → COGS → Profit → GST → Billed"
          option={waterfallOption}
          height={300}
          theme={theme}
          className="h-full flex flex-col justify-between"
          exportName="profit_waterfall"
        />
      </div>

      {/* Forecast & Target Probability */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <EChartBox
            title={`Projection: ${f.label}`}
            subtitle={`${f.reason} · ${f.seasonalityNote}`}
            option={forecastOption}
            height={270}
            theme={theme}
            exportName="sales_forecast"
          />
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Forecast summary
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1 flex-wrap">
                <span>Method: {f.model}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  Confidence: {f.confidence}
                  <HelpTip termKey="confidence" />
                </span>
              </p>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Next month</span>
                <span className="font-mono tabular-nums font-medium">{f.nextMonthPoint !== null ? formatINR(f.nextMonthPoint) : 'Not enough data'}</span>
              </div>
              {f.nextMonthLow !== null && f.nextMonthHigh !== null && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    Likely range (P10–P90)
                    <HelpTip termKey="forecast_range" />
                  </span>
                  <span className="font-mono tabular-nums">{formatINR(f.nextMonthLow)} – {formatINR(f.nextMonthHigh)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  Quarter run-rate
                  <HelpTip termKey="run_rate" />
                </span>
                <span className="font-mono tabular-nums font-medium">{f.quarterPoint !== null ? formatINR(f.quarterPoint) : '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">FY year-end projection</span>
                <span className="font-mono tabular-nums font-medium">{f.yearEndPoint !== null ? formatINR(f.yearEndPoint) : '—'}</span>
              </div>
              {f.wapePct !== null && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    Typical error (WAPE)
                    <HelpTip termKey="wape" />
                  </span>
                  <span className="font-mono tabular-nums">{formatPct(f.wapePct)}</span>
                </div>
              )}
            </div>
            {f.modelScores.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                <div className="text-slate-500 dark:text-slate-400 font-medium">Method comparison</div>
                {f.modelScores.map((ms) => (
                  <div key={ms.model} className="flex justify-between font-mono tabular-nums">
                    <span className="font-sans text-slate-700 dark:text-slate-300">{ms.model}</span>
                    <span>{ms.wapePct.toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <label className="flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>FY target likelihood (₹)</span>
              <HelpTip termKey="likelihood_score" />
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={targetDraft}
                onChange={(e) => setTargetDraft(e.target.value)}
                placeholder="e.g. 5000000"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => onUpdateTarget(Number(targetDraft) || 0)}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white whitespace-nowrap"
              >
                Check
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {f.targetProbabilityPct !== null
                ? `Estimated likelihood of reaching ${formatINR(f.targetValue)}: ${f.targetProbabilityPct}%`
                : f.completeMonthsCount < 4
                  ? 'Needs 4 or more complete months to estimate target likelihood.'
                  : 'Enter a target value to see the likelihood.'}
            </p>
          </div>
        </div>
      </div>

      {/* Monthly Region Ranking Race */}
      {raceOption && raceMonths.length >= 2 && (
        <EChartBox
          title={`Monthly Regional Ranking — ${raceMonths[Math.min(raceIdx, raceMonths.length - 1)]}`}
          subtitle="Animated ranking by net sales (bar color shows margin tier)"
          headerAction={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRacePlaying((p) => !p)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f6cbd] text-white text-[11px] font-medium"
              >
                {racePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {racePlaying ? 'Pause' : 'Play'}
              </button>
              <input
                type="range"
                min={0}
                max={raceMonths.length - 1}
                value={Math.min(raceIdx, raceMonths.length - 1)}
                onChange={(e) => {
                  setRacePlaying(false);
                  setRaceIdx(Number(e.target.value));
                }}
                aria-label="Ranking month slider"
                className="w-24 sm:w-32 accent-[#0f6cbd]"
              />
            </div>
          }
          option={raceOption}
          height={260}
          theme={theme}
          exportName="monthly_region_race"
        />
      )}

      {/* Top & Bottom performers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <EChartBox
          title="Top 10 SKUs by Sales"
          subtitle="Click a bar to open Product 360"
          helpKey="net_sales"
          option={topSkuOption}
          height={290}
          theme={theme}
          exportName="top_10_skus"
          onPointClick={(p) => {
            const sku = p?.data?.sku;
            if (sku) onOpenProduct360(sku);
          }}
        />
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Bottom 10 SKUs (by Sales) & Top 5 Stockists
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-600 dark:text-slate-400 pb-1 border-b border-slate-100 dark:border-slate-800">
                Lowest sales SKUs
              </div>
              {bundle.bottomSkus.slice(0, 8).map((s) => (
                <button
                  key={s.sku}
                  type="button"
                  onClick={() => onOpenProduct360(s.sku)}
                  className="w-full flex items-center justify-between gap-2 py-1 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3] text-left"
                >
                  <span className="truncate">{s.product}</span>
                  <span className="font-mono tabular-nums shrink-0">{formatINR(s.sales)}</span>
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-600 dark:text-slate-400 pb-1 border-b border-slate-100 dark:border-slate-800">
                Top stockists
              </div>
              {bundle.topStockists.slice(0, 8).map((st) => (
                <button
                  key={st.stockist}
                  type="button"
                  onClick={() => onCrossFilter({ stockist: st.stockist })}
                  className="w-full flex items-center justify-between gap-2 py-1 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3] text-left"
                >
                  <span className="truncate">{st.stockist}</span>
                  <span className="font-mono tabular-nums shrink-0">{formatINR(st.sales)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
