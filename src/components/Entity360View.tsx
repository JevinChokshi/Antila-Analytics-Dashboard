import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import type { DashboardBundle, SavedStrategyRecord, ThemeMode } from '../types/pharma';
import { pyodideClient } from '../lib/pyodideClient';
import { formatINR, formatNumber, formatPct } from '../utils/format';
import { KpiCard } from './KpiCard';
import { EChartBox } from './EChartBox';
import { DataTable } from './DataTable';

interface Entity360ViewProps {
  entityType: 'product' | 'region';
  entityName: string;
  bundle: DashboardBundle;
  strategies: SavedStrategyRecord[];
  theme: ThemeMode;
  onChangeEntity: (name: string) => void;
  onBack: () => void;
  onBuildStrategyForIssue: (issueId: string, title: string, sku: string | null, region: string | null) => void;
}

export function Entity360View({
  entityType,
  entityName,
  bundle,
  strategies,
  theme,
  onChangeEntity,
  onBack,
  onBuildStrategyForIssue,
}: Entity360ViewProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isDark = theme === 'dark';

  const options = useMemo(
    () => (entityType === 'product' ? bundle.products.map((p) => p.sku) : bundle.regions.map((r) => r.region)),
    [entityType, bundle.products, bundle.regions],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    pyodideClient
      .getEntity360(entityType, entityName)
      .then((res) => {
        if (cancelled) return;
        if (res?.error) setError(res.error);
        else setData(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || 'Could not load 360 profile.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entityType, entityName]);

  const linkedStrategies = useMemo(
    () =>
      strategies.filter(
        (s) =>
          s.scopeValue?.toLowerCase() === entityName.toLowerCase() ||
          s.question.toLowerCase().includes(entityName.split('|')[0].trim().toLowerCase()),
      ),
    [strategies, entityName],
  );

  const trendOption = useMemo(() => {
    if (!data?.monthly) return {};
    return {
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 } },
      grid: { left: 56, right: 48, top: 32, bottom: 28 },
      xAxis: {
        type: 'category',
        data: data.monthly.map((m: any) => m.label),
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10 },
      },
      yAxis: [
        {
          type: 'value',
          axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10, formatter: (v: number) => formatINR(v).replace('₹', '') },
          splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
        },
        {
          type: 'value',
          axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10, formatter: '{value}%' },
          splitLine: { show: false },
        },
      ],
      series: [
        { name: 'Sales', type: 'bar', data: data.monthly.map((m: any) => m.sales), itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd' } },
        { name: 'Profit', type: 'bar', data: data.monthly.map((m: any) => m.grossProfit), itemStyle: { color: isDark ? '#34d399' : '#0e7a4d' } },
        { name: 'Margin %', type: 'line', yAxisIndex: 1, data: data.monthly.map((m: any) => m.marginPct), itemStyle: { color: '#d97706' } },
      ],
    };
  }, [data, isDark]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
              {entityType === 'product' ? 'Product 360' : 'Region 360'}: {entityName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete trend, forecast, mix, scheme & rate history, issues, gaps, and saved strategies.
            </p>
          </div>
        </div>
        <select
          value={entityName}
          onChange={(e) => onChangeEntity(e.target.value)}
          aria-label={`Select ${entityType}`}
          className="px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111a26] max-w-xs"
        >
          {options.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>

      {loading && <p className="text-xs text-slate-500">Loading profile...</p>}
      {error && <p className="text-xs text-red-600">{error}</p>}

      {!loading && data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <KpiCard label="Net Sales" value={formatINR(data.kpis.netSales)} formula="Sum(Item Amount)" />
            <KpiCard label="Gross Profit" value={formatINR(data.kpis.grossProfit)} formula="Net Sales − COGS" />
            <KpiCard label="Margin %" value={formatPct(data.kpis.marginPct)} formula="Profit / Sales" />
            <KpiCard label="Paid Qty" value={formatNumber(data.kpis.paidQty)} formula="Sum(Qty)" />
            <KpiCard label="Scheme Ratio" value={formatPct(data.kpis.schemeRatioPct)} formula="Free / Paid Qty" />
            <KpiCard label="Forecast" value={data.forecast?.nextMonthPoint ? formatINR(data.forecast.nextMonthPoint) : 'Insufficient'} subtext={data.forecast?.model} formula="Selected forecast model" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <EChartBox title="Monthly Trend & Margin" option={trendOption} height={270} theme={theme} exportName={`${entityType}_360_trend`} />
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4">
              <h3 className="text-sm font-semibold mb-3">
                {entityType === 'product' ? 'Rate & Scheme History' : 'Margin & Scheme History'}
              </h3>
              <div className="space-y-1.5 text-xs font-mono tabular-nums max-h-60 overflow-y-auto">
                {(data.rateHistory || []).map((rh: any) => (
                  <div key={rh.month} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-sans text-slate-600 dark:text-slate-400">{rh.month}</span>
                    {entityType === 'product' ? (
                      <span>PTS ₹{rh.pts} · Cost ₹{rh.purchaseRate} · {rh.schemeRatioPct}%</span>
                    ) : (
                      <span>Margin {rh.marginPct}% · Scheme {rh.schemeRatioPct}%</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DataTable
            title={entityType === 'product' ? 'Region Mix' : 'Top SKU Mix'}
            rows={entityType === 'product' ? data.regionMix : data.skuMix}
            columns={[
              { key: entityType === 'product' ? 'region' : 'sku', label: entityType === 'product' ? 'Region' : 'SKU' },
              { key: 'sales', label: 'Sales', numeric: true, render: (r: any) => formatINR(r.sales) },
              { key: 'profit', label: 'Profit', numeric: true, render: (r: any) => formatINR(r.profit) },
              { key: 'marginPct', label: 'Margin %', numeric: true, render: (r: any) => formatPct(r.marginPct) },
              { key: 'qty', label: 'Paid Qty', numeric: true, render: (r: any) => formatNumber(r.qty) },
              { key: 'free', label: 'Free', numeric: true, render: (r: any) => formatNumber(r.free) },
              { key: 'stockists', label: 'Stockists', numeric: true },
            ]}
            pageSize={10}
            exportFilename={`${entityType}_mix`}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-2">
              <h3 className="text-sm font-semibold">Open Issues ({data.issues?.length || 0})</h3>
              {(data.issues || []).length === 0 ? (
                <p className="text-xs text-slate-500">No open issues detected for this {entityType}.</p>
              ) : (
                data.issues.map((it: any, idx: number) => (
                  <div key={`${it.id}-${idx}`} className="flex items-start justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{it.title}</div>
                      <div className="text-slate-500">{it.id} · {it.severity} · {formatINR(it.inrAtStake)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onBuildStrategyForIssue(it.id, it.title, it.sku, it.region)}
                      className="inline-flex items-center gap-1 text-[#0f6cbd] dark:text-[#4ba3e3] font-medium whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3 h-3" /> Build strategy
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-2">
              <h3 className="text-sm font-semibold">Saved Strategies ({linkedStrategies.length})</h3>
              {linkedStrategies.length === 0 ? (
                <p className="text-xs text-slate-500">No saved strategies linked to this {entityType} yet.</p>
              ) : (
                linkedStrategies.map((s) => (
                  <div key={s.id} className="py-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{s.output.headline_two_lines}</div>
                    <div className="text-slate-500 mt-0.5">{s.id} · {s.status} · {s.createdAt.slice(0, 10)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
