import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import type { DashboardBundle, ProductSummary, ThemeMode } from '../types/pharma';
import { formatDelta, formatINR, formatNumber, formatPct } from '../utils/format';
import { pyodideClient } from '../lib/pyodideClient';
import { DataTable, type TableColumn } from './DataTable';
import { EChartBox } from './EChartBox';
import { HelpTip } from './HelpTip';
import { SkeletonBlock } from './MotionPrimitives';

const ECharts3DBox = lazy(() => import('./ECharts3DBox'));

interface ProductViewProps {
  bundle: DashboardBundle;
  theme: ThemeMode;
  onOpenProduct360: (sku: string) => void;
}

export function ProductView({ bundle, theme, onOpenProduct360 }: ProductViewProps) {
  const [subTab, setSubTab] = useState<'sku' | 'pack' | 'batch' | 'pairs'>('sku');
  const [abcFilter, setAbcFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
  const [quadMode, setQuadMode] = useState<'2d' | '3d'>('2d');
  const [mixMode, setMixMode] = useState<'treemap' | 'sunburst'>('treemap');
  const [advVisuals, setAdvVisuals] = useState<any>(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!pyodideClient.isDataLoaded(bundle.cleaning.fileHash)) return;
    pyodideClient.getAdvancedVisuals().then(setAdvVisuals).catch(() => {});
  }, [bundle.cleaning.fileHash, bundle.kpis.netSales]);

  const filteredProducts = useMemo(
    () => (abcFilter === 'ALL' ? bundle.products : bundle.products.filter((p) => p.abcClass === abcFilter)),
    [bundle.products, abcFilter],
  );

  // Pareto chart
  const paretoOption = useMemo(() => {
    const top = bundle.products.slice(0, 25);
    const total = bundle.products.reduce((a, b) => a + b.sales, 0) || 1;
    let run = 0;
    const cumPct = top.map((p) => {
      run += p.sales;
      return Number(((run / total) * 100).toFixed(1));
    });
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 56, right: 48, top: 24, bottom: 72 },
      xAxis: {
        type: 'category',
        data: top.map((p) => (p.product.length > 14 ? p.product.slice(0, 14) + '…' : p.product)),
        axisLabel: { rotate: 40, fontSize: 10, color: isDark ? '#94a3b8' : '#64748b' },
      },
      yAxis: [
        {
          type: 'value',
          axisLabel: {
            fontSize: 10,
            color: isDark ? '#94a3b8' : '#64748b',
            formatter: (v: number) => formatINR(v, true).replace('₹', ''),
          },
          splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
        },
        {
          type: 'value',
          max: 100,
          axisLabel: { fontSize: 10, color: isDark ? '#94a3b8' : '#64748b', formatter: '{value}%' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Sales',
          type: 'bar',
          data: top.map((p) => ({ value: p.sales, sku: p.sku })),
          itemStyle: { color: isDark ? '#4ba3e3' : '#0f6cbd', borderRadius: [4, 4, 0, 0] },
        },
        {
          name: 'Cumulative %',
          type: 'line',
          yAxisIndex: 1,
          data: cumPct,
          smooth: true,
          itemStyle: { color: isDark ? '#fbbf24' : '#b45309' },
        },
      ],
    };
  }, [bundle.products, isDark]);

  // 2D Quadrant
  const quadrantOption = useMemo(() => {
    const pts = bundle.products.filter((p) => p.growthPct !== null && p.sales > 0).slice(0, 80);
    const maxS = Math.max(...pts.map((p) => p.sales), 1);
    return {
      tooltip: {
        formatter: (p: any) => {
          const d = p.data;
          return `<strong>${d.sku}</strong><br/>Growth: ${formatDelta(d.value[0])}<br/>Margin: ${formatPct(d.value[1])}<br/>Sales: ${formatINR(d.sales)}`;
        },
      },
      grid: { left: 50, right: 24, top: 20, bottom: 38 },
      xAxis: {
        type: 'value',
        name: 'Growth %',
        nameLocation: 'middle',
        nameGap: 24,
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      yAxis: {
        type: 'value',
        name: 'Margin %',
        axisLabel: { color: isDark ? '#94a3b8' : '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      series: [
        {
          type: 'scatter',
          data: pts.map((p) => ({
            value: [p.growthPct, p.marginPct],
            sku: p.sku,
            sales: p.sales,
            symbolSize: 8 + Math.sqrt(p.sales / maxS) * 28,
            itemStyle: {
              color:
                p.abcClass === 'A'
                  ? isDark ? '#4ba3e3' : '#0f6cbd'
                  : p.abcClass === 'B'
                    ? isDark ? '#34d399' : '#0e7a4d'
                    : '#64748b',
              opacity: 0.78,
            },
          })),
        },
      ],
    };
  }, [bundle.products, isDark]);

  // 3D Product Bubble Cloud (sales, margin, growth)
  const bubble3DOption = useMemo(() => {
    const pts = bundle.products.filter((p) => p.sales > 0).slice(0, 80);
    const maxS = Math.max(...pts.map((p) => p.sales), 1);
    return {
      tooltip: {
        formatter: (p: any) => {
          const d = p.data.meta;
          return `<strong>${d.sku}</strong><br/>Sales: ${formatINR(d.sales)}<br/>Margin: ${formatPct(d.marginPct)}<br/>Growth: ${formatDelta(d.growthPct)}`;
        },
      },
      xAxis3D: {
        name: 'Sales',
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#475569',
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
      },
      yAxis3D: { name: 'Margin %', type: 'value', axisLabel: { color: isDark ? '#94a3b8' : '#475569' } },
      zAxis3D: { name: 'Growth %', type: 'value', axisLabel: { color: isDark ? '#94a3b8' : '#475569' } },
      grid3D: {
        viewControl: { projection: 'perspective', alpha: 18, beta: 32 },
        boxWidth: 100,
        boxDepth: 85,
      },
      series: [
        {
          type: 'scatter3D',
          data: pts.map((p) => ({
            value: [p.sales, p.marginPct, p.growthPct ?? 0],
            symbolSize: 8 + Math.sqrt(p.sales / maxS) * 22,
            meta: p,
            itemStyle: {
              color:
                p.abcClass === 'A'
                  ? '#0f6cbd'
                  : p.abcClass === 'B'
                    ? '#0e7a4d'
                    : '#b45309',
              opacity: 0.85,
            },
          })),
        },
      ],
    };
  }, [bundle.products, isDark]);

  // Treemap / Sunburst of Product -> Pack
  const mixOption = useMemo(() => {
    const tree = advVisuals?.sunburst || [];
    if (!tree.length) return null;
    if (mixMode === 'treemap') {
      return {
        tooltip: {
          formatter: (p: any) => `${p.name}<br/>Sales: ${formatINR(p.value || 0)}`,
        },
        series: [
          {
            type: 'treemap',
            roam: false,
            breadcrumb: { show: false },
            label: { show: true, formatter: '{b}', fontSize: 11 },
            data: tree.map((n: any, idx: number) => ({
              ...n,
              itemStyle: {
                color:
                  idx % 3 === 0
                    ? isDark ? '#2b77b5' : '#0f6cbd'
                    : idx % 3 === 1
                      ? isDark ? '#1a8b5d' : '#0e7a4d'
                      : isDark ? '#466185' : '#3b82f6',
              },
            })),
          },
        ],
      };
    }
    return {
      tooltip: {
        formatter: (p: any) => `${p.name}<br/>Sales: ${formatINR(p.value || 0)}`,
      },
      series: [
        {
          type: 'sunburst',
          radius: ['16%', '92%'],
          label: { rotate: 'radial', fontSize: 9, color: isDark ? '#f1f5f9' : '#0f172a' },
          data: tree,
        },
      ],
    };
  }, [advVisuals, mixMode, isDark]);

  const skuCols: TableColumn<ProductSummary>[] = [
    {
      key: 'sku',
      label: 'Product & Pack',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProduct360(p.sku);
          }}
          className="font-medium text-[#0f6cbd] dark:text-[#4ba3e3] hover:underline max-w-[260px] truncate block text-left"
        >
          {p.sku}
        </button>
      ),
    },
    { key: 'abcClass', label: 'Class', render: (p) => `${p.abcClass}${p.xyzClass}`, exportValue: (p) => `${p.abcClass}${p.xyzClass}` },
    { key: 'sales', label: 'Sales', numeric: true, render: (p) => formatINR(p.sales) },
    { key: 'grossProfit', label: 'Profit', numeric: true, render: (p) => formatINR(p.grossProfit) },
    { key: 'marginPct', label: 'Margin %', numeric: true, render: (p) => formatPct(p.marginPct) },
    { key: 'qty', label: 'Paid Qty', numeric: true, render: (p) => formatNumber(p.qty) },
    { key: 'freeQty', label: 'Free', numeric: true, render: (p) => formatNumber(p.freeQty) },
    { key: 'schemeRatioPct', label: 'Scheme %', numeric: true, render: (p) => formatPct(p.schemeRatioPct) },
    { key: 'stockistReach', label: 'Reach', numeric: true, render: (p) => formatNumber(p.stockistReach) },
    { key: 'growthPct', label: 'Growth', numeric: true, render: (p) => formatDelta(p.growthPct) },
    { key: 'quadrant', label: 'Group' },
    {
      key: 'open360',
      label: '360',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProduct360(p.sku);
          }}
          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]"
        >
          <Eye className="w-3.5 h-3.5" /> Open
        </button>
      ),
      exportValue: () => '',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Product &amp; Portfolio Analysis
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
            <HelpTip termKey="abc" label="ABC sales class" dotted />
            <span>·</span>
            <HelpTip termKey="xyz" label="XYZ stability class" dotted />
            <span>· Click any product for full details.</span>
          </p>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          {([
            ['sku', 'Products'],
            ['pack', 'Packs'],
            ['batch', 'Batches'],
            ['pairs', 'Bought Together'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                subTab === k
                  ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <EChartBox
          title="Pareto Curve (Top 25 Products)"
          subtitle="Sales contribution & cumulative share"
          helpKey="pareto"
          option={paretoOption}
          height={295}
          theme={theme}
          exportName="product_pareto"
          onPointClick={(p) => p?.data?.sku && onOpenProduct360(p.data.sku)}
        />

        <div className="rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {quadMode === '3d' ? '3D Product Cloud (Sales · Margin · Growth)' : 'Growth vs Margin Quadrant'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {quadMode === '3d' ? 'Drag to spin · Toggle 2D for exact reading' : 'Bubble size = Sales · Colour = ABC class'}
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs shrink-0">
              {(['2d', '3d'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setQuadMode(m)}
                  className={`px-2.5 py-1 rounded-lg font-medium uppercase ${
                    quadMode === m
                      ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          {quadMode === '3d' ? (
            <Suspense fallback={<SkeletonBlock className="h-[295px]" />}>
              <ECharts3DBox option={bubble3DOption} height={295} theme={theme} onFallback={() => setQuadMode('2d')} />
            </Suspense>
          ) : (
            <EChartBox
              option={quadrantOption}
              height={265}
              theme={theme}
              exportName="growth_margin_quadrant"
              expandable={false}
              onPointClick={(p) => p?.data?.sku && onOpenProduct360(p.data.sku)}
              className="!border-0 !shadow-none !bg-transparent !p-0"
            />
          )}
        </div>
      </div>

      {/* Treemap & Sunburst */}
      {mixOption && (
        <EChartBox
          title={mixMode === 'treemap' ? 'Product & Pack Mix (Treemap)' : 'Product & Pack Hierarchy (Sunburst)'}
          subtitle="Top 20 brands split by pack size"
          headerAction={
            <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
              {(['treemap', 'sunburst'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMixMode(m)}
                  className={`px-2.5 py-1 rounded-lg font-medium capitalize ${
                    mixMode === m
                      ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          }
          option={mixOption}
          height={310}
          theme={theme}
          exportName={`product_${mixMode}`}
        />
      )}

      {subTab === 'sku' && (
        <DataTable
          title="Product Portfolio"
          rows={filteredProducts}
          columns={skuCols}
          defaultSortKey="sales"
          exportFilename="product_skus"
          onRowClick={(p) => onOpenProduct360(p.sku)}
          extraHeader={
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['ALL', 'A', 'B', 'C'] as const).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setAbcFilter(cls)}
                  className={`px-2.5 py-0.5 text-[11px] font-medium rounded-md ${
                    abcFilter === cls
                      ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {cls}
                </button>
              ))}
            </div>
          }
        />
      )}

      {subTab === 'pack' && (
        <DataTable
          title="Pack Summary"
          rows={bundle.packs}
          columns={[
            { key: 'pack', label: 'Pack' },
            { key: 'skuCount', label: 'Products', numeric: true },
            { key: 'qty', label: 'Paid Qty', numeric: true, render: (r) => formatNumber(r.qty) },
            { key: 'sales', label: 'Sales', numeric: true, render: (r) => formatINR(r.sales) },
            { key: 'grossProfit', label: 'Profit', numeric: true, render: (r) => formatINR(r.grossProfit) },
            { key: 'marginPct', label: 'Margin %', numeric: true, render: (r) => formatPct(r.marginPct) },
          ]}
          defaultSortKey="sales"
          exportFilename="product_packs"
        />
      )}

      {subTab === 'batch' && (
        <DataTable
          title="Batch Summary"
          rows={bundle.batches}
          columns={[
            { key: 'batch', label: 'Batch No' },
            { key: 'sku', label: 'Product & Pack' },
            { key: 'qty', label: 'Paid Qty', numeric: true, render: (r) => formatNumber(r.qty) },
            { key: 'freeQty', label: 'Free Qty', numeric: true, render: (r) => formatNumber(r.freeQty) },
            { key: 'sales', label: 'Sales', numeric: true, render: (r) => formatINR(r.sales) },
            { key: 'bills', label: 'Bills', numeric: true },
            { key: 'firstDate', label: 'First Bill' },
            { key: 'lastDate', label: 'Last Bill' },
          ]}
          defaultSortKey="sales"
          exportFilename="product_batches"
        />
      )}

      {subTab === 'pairs' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <HelpTip termKey="support" label="Support %" dotted />
            <HelpTip termKey="confidence" label="Confidence %" dotted />
            <HelpTip termKey="lift" label="Lift" dotted />
            <span>· Example: Lift 2.0 means these two are bought together twice as often as expected by chance.</span>
          </div>
          <DataTable
            title="Bought-Together Pairs"
            rows={bundle.boughtTogether}
            emptyText="Not enough shared bills yet to highlight reliable bought-together pairs."
            columns={[
              { key: 'skuA', label: 'Product A' },
              { key: 'skuB', label: 'Product B' },
              { key: 'billsTogether', label: 'Shared Bills', numeric: true },
              { key: 'supportPct', label: 'Support %', numeric: true, render: (r) => formatPct(r.supportPct) },
              { key: 'confidenceAB', label: 'Conf A→B', numeric: true, render: (r) => formatPct(r.confidenceAB) },
              { key: 'confidenceBA', label: 'Conf B→A', numeric: true, render: (r) => formatPct(r.confidenceBA) },
              {
                key: 'lift',
                label: 'Lift',
                numeric: true,
                render: (r) => (
                  <span title={`${r.lift.toFixed(1)} means these two are bought together ${r.lift.toFixed(1)}× as often as expected by chance.`}>
                    {r.lift.toFixed(2)}×
                  </span>
                ),
              },
            ]}
            defaultSortKey="lift"
            exportFilename="bought_together_pairs"
          />
        </div>
      )}
    </div>
  );
}
