import { useEffect, useMemo, useState } from 'react';
import type { DashboardBundle, StockistSummary, ThemeMode } from '../types/pharma';
import { formatINR, formatNumber, formatPct } from '../utils/format';
import { pyodideClient } from '../lib/pyodideClient';
import { DataTable, type TableColumn } from './DataTable';
import { EChartBox } from './EChartBox';
import { DetailDrawer } from './MotionPrimitives';
import { HelpTip } from './HelpTip';

interface StockistViewProps {
  bundle: DashboardBundle;
  theme: ThemeMode;
}

export function StockistView({ bundle, theme }: StockistViewProps) {
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL');
  const [selected, setSelected] = useState<StockistSummary | null>(null);
  const [advVisuals, setAdvVisuals] = useState<any>(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!pyodideClient.isDataLoaded(bundle.cleaning.fileHash)) return;
    pyodideClient.getAdvancedVisuals().then(setAdvVisuals).catch(() => {});
  }, [bundle.cleaning.fileHash, bundle.kpis.netSales]);

  const segments = useMemo(() => {
    const map = new Map<string, { count: number; sales: number }>();
    for (const s of bundle.stockists) {
      const cur = map.get(s.rfmSegment) || { count: 0, sales: 0 };
      cur.count += 1;
      cur.sales += s.sales;
      map.set(s.rfmSegment, cur);
    }
    return Array.from(map.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.sales - a.sales);
  }, [bundle.stockists]);

  const filtered = useMemo(
    () => (segmentFilter === 'ALL' ? bundle.stockists : bundle.stockists.filter((s) => s.rfmSegment === segmentFilter)),
    [bundle.stockists, segmentFilter],
  );

  // RFM Radar comparing selected stockist (or top stockist) vs median
  const radarOption = useMemo(() => {
    const ref = selected || bundle.stockists[0];
    if (!ref || bundle.stockists.length === 0) return null;
    const maxS = Math.max(...bundle.stockists.map((s) => s.sales), 1);
    const maxB = Math.max(...bundle.stockists.map((s) => s.bills), 1);
    const maxW = Math.max(...bundle.stockists.map((s) => s.skuWidth), 1);
    const maxDays = Math.max(...bundle.stockists.map((s) => s.daysSinceLast), 1);
    const score = (s: StockistSummary) => [
      Math.round((1 - Math.min(1, s.daysSinceLast / maxDays)) * 100),
      Math.round((s.bills / maxB) * 100),
      Math.round((s.sales / maxS) * 100),
      Math.round((s.skuWidth / maxW) * 100),
      Math.round(Math.max(0, Math.min(100, s.marginPct))),
    ];
    const med = (fn: (s: StockistSummary) => number) => {
      const arr = bundle.stockists.map(fn).sort((a, b) => a - b);
      return arr[Math.floor(arr.length / 2)] || 0;
    };
    const medScores = [
      Math.round((1 - Math.min(1, med((s) => s.daysSinceLast) / maxDays)) * 100),
      Math.round((med((s) => s.bills) / maxB) * 100),
      Math.round((med((s) => s.sales) / maxS) * 100),
      Math.round((med((s) => s.skuWidth) / maxW) * 100),
      Math.round(Math.max(0, Math.min(100, med((s) => s.marginPct)))),
    ];
    return {
      tooltip: {},
      legend: { bottom: 0, textStyle: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 } },
      radar: {
        indicator: [
          { name: 'Recency', max: 100 },
          { name: 'Frequency', max: 100 },
          { name: 'Sales', max: 100 },
          { name: 'SKU Width', max: 100 },
          { name: 'Margin %', max: 100 },
        ],
        axisName: { color: isDark ? '#94a3b8' : '#475569', fontSize: 10 },
      },
      series: [
        {
          type: 'radar',
          data: [
            {
              value: score(ref),
              name: ref.stockist.slice(0, 18),
              areaStyle: { color: 'rgba(15, 108, 189, 0.22)' },
              itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd' },
            },
            {
              value: medScores,
              name: 'Typical stockist',
              lineStyle: { type: 'dashed' },
              itemStyle: { color: '#0e7a4d' },
            },
          ],
        },
      ],
    };
  }, [bundle.stockists, selected, isDark]);

  const rfmOption = useMemo(
    () => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 108, right: 24, top: 12, bottom: 28 },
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
        data: segments.map((s) => s.name),
        axisLabel: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          data: segments.map((s) => s.sales),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd', borderRadius: [0, 6, 6, 0] },
          barMaxWidth: 24,
        },
      ],
    }),
    [segments, isDark],
  );

  const cols: TableColumn<StockistSummary>[] = [
    { key: 'stockist', label: 'Stockist' },
    { key: 'region', label: 'Region' },
    { key: 'rfmSegment', label: 'Segment' },
    { key: 'sales', label: 'Sales', numeric: true, render: (s) => formatINR(s.sales) },
    { key: 'contributionPct', label: 'Share %', numeric: true, render: (s) => formatPct(s.contributionPct) },
    { key: 'marginPct', label: 'Margin %', numeric: true, render: (s) => formatPct(s.marginPct) },
    { key: 'bills', label: 'Bills', numeric: true, render: (s) => formatNumber(s.bills) },
    { key: 'skuWidth', label: 'Products', numeric: true },
    { key: 'daysSinceLast', label: 'Days Since', numeric: true },
    { key: 'avgIntervalDays', label: 'Avg Gap (d)', numeric: true, render: (s) => (s.avgIntervalDays !== null ? s.avgIntervalDays.toFixed(1) : '—') },
    { key: 'reorderProb30d', label: '30d Reorder', numeric: true, render: (s) => (s.reorderProb30d !== null ? formatPct(s.reorderProb30d) : 'Not enough data') },
    {
      key: 'churnRisk',
      label: 'Churn Risk',
      render: (s) => (
        <span
          className={
            s.churnRisk === 'High'
              ? 'text-red-700 dark:text-red-400 font-medium'
              : s.churnRisk === 'Medium'
                ? 'text-amber-700 dark:text-amber-400 font-medium'
                : 'text-slate-600 dark:text-slate-400'
          }
        >
          {s.churnRisk}
        </span>
      ),
    },
  ];

  const topSkusForSelected = selected ? advVisuals?.stockistTopSkus?.[selected.stockist] || [] : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Stockist Relationships &amp; Retention
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
          <HelpTip termKey="rfm" label="RFM segments" dotted />
          <span>·</span>
          <HelpTip termKey="reorder_prob" label="30-day reorder chance" dotted />
          <span>·</span>
          <HelpTip termKey="churn_risk" label="Churn risk" dotted />
          <span>· Click any stockist row to inspect details.</span>
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <EChartBox
          title="Sales by Buyer Segment"
          subtitle="Click a bar to filter the table below"
          helpKey="rfm"
          option={rfmOption}
          height={275}
          theme={theme}
          exportName="stockist_segments"
          onPointClick={(p) => {
            const seg = segments[p.dataIndex]?.name;
            if (seg) setSegmentFilter((cur) => (cur === seg ? 'ALL' : seg));
          }}
        />
        {radarOption && (
          <EChartBox
            title={`Buyer Profile Radar (${(selected || bundle.stockists[0])?.stockist || ''})`}
            subtitle="Compared against a typical stockist across 5 health factors"
            helpKey="rfm"
            option={radarOption}
            height={275}
            theme={theme}
            exportName="stockist_radar"
          />
        )}
      </div>

      <DataTable
        title="Stockist Directory"
        rows={filtered}
        columns={cols}
        defaultSortKey="sales"
        exportFilename="stockists_directory"
        onRowClick={(s) => setSelected(s)}
        extraHeader={
          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            aria-label="Filter by buyer segment"
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334]"
          >
            <option value="ALL">All segments</option>
            {segments.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({s.count})
              </option>
            ))}
          </select>
        }
      />

      <DetailDrawer
        open={Boolean(selected)}
        title={selected?.stockist || ''}
        subtitle={selected ? `${selected.region} · ${selected.rfmSegment}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Net Sales</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatINR(selected.sales)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Margin %</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatPct(selected.marginPct)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">30-Day Reorder Chance</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">
                  {selected.reorderProb30d !== null ? formatPct(selected.reorderProb30d) : 'Not enough data'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Days Since Last Order</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{selected.daysSinceLast} days</div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Top Products Ordered
              </h3>
              {topSkusForSelected.length === 0 ? (
                <p className="text-slate-500">No product breakdown available.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {topSkusForSelected.map((p: any) => (
                    <div key={p.sku} className="px-3 py-2 flex items-center justify-between gap-2 bg-white/60 dark:bg-[#182334]/40">
                      <span className="font-medium truncate">{p.sku}</span>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        {formatINR(p.sales)} ({formatNumber(p.qty)} paid)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
