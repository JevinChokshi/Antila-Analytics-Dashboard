import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import { Eye, MapPin, Save } from 'lucide-react';
import type { DashboardBundle, RegionCoord, RegionSummary, ThemeMode } from '../types/pharma';
import { formatDelta, formatINR, formatNumber, formatPct } from '../utils/format';
import { pyodideClient } from '../lib/pyodideClient';
import { hasWebGLSupport } from '../utils/webgl';
import { INDIA_OFFICIAL_OUTLINE } from '../data/indiaBoundary';
import { DataTable, type TableColumn } from './DataTable';
import { EChartBox } from './EChartBox';
import { DetailDrawer, SkeletonBlock } from './MotionPrimitives';
import { HelpTip } from './HelpTip';

const RegionMap3D = lazy(() => import('./RegionMap3D'));
const ECharts3DBox = lazy(() => import('./ECharts3DBox'));

class MapErrorBoundary extends Component<{ onError: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

interface RegionViewProps {
  bundle: DashboardBundle;
  theme: ThemeMode;
  onSaveCoords: (coords: RegionCoord[]) => void;
  onOpenRegion360: (region: string) => void;
}

export function RegionView({ bundle, theme, onSaveCoords, onOpenRegion360 }: RegionViewProps) {
  const mapHostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  const [mapMode, setMapMode] = useState<'2d' | '3d'>(() => (hasWebGLSupport() ? '3d' : '2d'));
  const [barMode, setBarMode] = useState<'2d' | '3d'>('2d');
  const [advVisuals, setAdvVisuals] = useState<any>(null);

  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [bills, setBills] = useState<any[]>([]);
  const [loadingBills, setLoadingBills] = useState(false);
  const [editingCoords, setEditingCoords] = useState<RegionCoord[]>(bundle.regionCoords);
  const isDark = theme === 'dark';

  useEffect(() => {
    setEditingCoords(bundle.regionCoords);
  }, [bundle.regionCoords]);

  useEffect(() => {
    if (!pyodideClient.isDataLoaded(bundle.cleaning.fileHash)) return;
    pyodideClient.getAdvancedVisuals().then(setAdvVisuals).catch(() => {});
  }, [bundle.cleaning.fileHash, bundle.kpis.netSales]);

  // White space opportunity value by region for 3D map layer
  const whiteSpaceByRegion = useMemo(() => {
    const out: Record<string, number> = {};
    for (const w of bundle.whiteSpace?.opportunities || []) {
      out[w.region] = (out[w.region] || 0) + (w.potentialProfit || 0);
    }
    return out;
  }, [bundle.whiteSpace]);

  // 2D fallback map (Leaflet)
  useEffect(() => {
    if (mapMode !== '2d') return;
    if (!mapHostRef.current || mapRef.current) return;
    const map = L.map(mapHostRef.current, {
      center: [22.4, 79.5],
      zoom: 4,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 12,
    }).addTo(map);
    L.geoJSON(INDIA_OFFICIAL_OUTLINE as any, {
      style: {
        color: '#0f6cbd',
        weight: 1.5,
        opacity: 0.75,
        fillColor: '#0f6cbd',
        fillOpacity: 0.04,
      },
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [mapMode]);

  useEffect(() => {
    if (mapMode !== '2d') return;
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();
    const mapped = bundle.regions.filter((r) => r.lat !== null && r.lng !== null);
    if (mapped.length === 0) return;

    const maxSales = Math.max(...mapped.map((r) => r.sales), 1);
    const getColor = (margin: number) => {
      if (margin >= 40) return '#0e7a4d';
      if (margin >= 25) return '#0f6cbd';
      if (margin >= 10) return '#b45309';
      return '#b91c1c';
    };

    mapped.forEach((r) => {
      const radius = 8 + Math.sqrt(Math.max(r.sales, 0) / maxSales) * 28;
      const circle = L.circleMarker([r.lat!, r.lng!], {
        radius,
        fillColor: getColor(r.marginPct),
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 0.78,
      });
      circle.bindPopup(
        `<strong>${r.region}</strong><br/>Sales: ${formatINR(r.sales)}<br/>Profit: ${formatINR(r.grossProfit)} (${formatPct(r.marginPct)})<br/>Scheme: ${formatPct(r.schemeRatioPct)}<br/>Stockists: ${r.stockists}`,
      );
      circle.on('click', () => handleSelectRegion(r.region));
      circle.addTo(group);
    });
  }, [bundle.regions, mapMode]);

  const handleSelectRegion = async (region: string) => {
    setSelectedRegion(region);
    setLoadingBills(true);
    try {
      const data = await pyodideClient.getRegionBills(region, 150);
      setBills(data || []);
    } catch {
      setBills([]);
    } finally {
      setLoadingBills(false);
    }
  };

  const unmappedRegions = editingCoords.filter((c) => c.lat === null || c.lng === null);

  const heatmapOption = useMemo(() => {
    const hm = bundle.regionSkuHeatmap;
    const maxVal = Math.max(...hm.matrix.map((m) => m[2]), 1);
    return {
      tooltip: {
        position: 'top',
        formatter: (p: any) =>
          `${hm.regions[p.value[1]]} · ${hm.skus[p.value[0]]}<br/>Sales: ${formatINR(p.value[2])}`,
      },
      grid: { left: 100, right: 20, top: 10, bottom: 90 },
      xAxis: {
        type: 'category',
        data: hm.skus.map((s) => (s.length > 16 ? s.slice(0, 16) + '…' : s)),
        axisLabel: { rotate: 45, fontSize: 9, color: isDark ? '#94a3b8' : '#64748b' },
      },
      yAxis: {
        type: 'category',
        data: hm.regions,
        axisLabel: { fontSize: 10, color: isDark ? '#cbd5e1' : '#334155' },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        show: false,
        inRange: { color: isDark ? ['#182334', '#2563eb', '#60a5fa'] : ['#eef2f6', '#60a5fa', '#0f6cbd'] },
      },
      series: [{ type: 'heatmap', data: hm.matrix }],
    };
  }, [bundle.regionSkuHeatmap, isDark]);

  // Sankey: Region -> Stockist -> Product
  const sankeyOption = useMemo(() => {
    const sk = advVisuals?.sankey;
    if (!sk?.nodes?.length || !sk?.links?.length) return null;
    return {
      tooltip: {
        trigger: 'item',
        triggerOn: 'mousemove',
        formatter: (p: any) => {
          if (p.dataType === 'edge') {
            return `${p.data.source} → ${p.data.target}<br/>Sales: ${formatINR(p.data.value)}`;
          }
          return `${p.name}<br/>Total: ${formatINR(p.value)}`;
        },
      },
      series: [
        {
          type: 'sankey',
          emphasis: { focus: 'adjacency' },
          nodeGap: 10,
          data: sk.nodes.map((n: any) => ({ name: n.name })),
          links: sk.links,
          lineStyle: { color: 'gradient', curveness: 0.45, opacity: 0.35 },
          label: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 10 },
        },
      ],
    };
  }, [advVisuals, isDark]);

  // Region x Month 3D Bars option
  const regionMonth3DOption = useMemo(() => {
    const rm = advVisuals?.regionMonth;
    if (!rm?.rows?.length) return null;
    const maxS = Math.max(...rm.rows.map((r: any) => r.sales), 1);
    return {
      tooltip: {
        formatter: (p: any) => {
          const d = p.data.meta;
          return `<strong>${d.region}</strong> · ${rm.monthLabels[d.monthIdx]}<br/>Sales: ${formatINR(d.sales)}<br/>Margin: ${formatPct(d.marginPct)}`;
        },
      },
      visualMap: {
        max: maxS,
        show: false,
        inRange: { color: ['#93c5fd', '#0f6cbd', '#0e7a4d'] },
      },
      xAxis3D: {
        type: 'category',
        data: rm.monthLabels,
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 10 },
      },
      yAxis3D: {
        type: 'category',
        data: rm.regions.slice(0, 12),
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 9 },
      },
      zAxis3D: {
        type: 'value',
        axisLabel: {
          color: isDark ? '#94a3b8' : '#475569',
          formatter: (v: number) => formatINR(v, true).replace('₹', ''),
        },
      },
      grid3D: {
        boxWidth: 120,
        boxDepth: 80,
        viewControl: { projection: 'perspective', autoRotate: false, alpha: 24, beta: 26 },
        light: { main: { intensity: 1.15 }, ambient: { intensity: 0.4 } },
      },
      series: [
        {
          type: 'bar3D',
          data: rm.rows
            .filter((r: any) => r.regionIdx < 12)
            .map((r: any) => ({ value: [r.monthIdx, r.regionIdx, r.sales], meta: r })),
          shading: 'lambert',
        },
      ],
    };
  }, [advVisuals, isDark]);

  const cols: TableColumn<RegionSummary>[] = [
    {
      key: 'region',
      label: 'Region',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSelectRegion(r.region);
          }}
          className="font-medium text-[#0f6cbd] dark:text-[#4ba3e3] hover:underline"
        >
          {r.region}
        </button>
      ),
    },
    { key: 'sales', label: 'Sales', numeric: true, render: (r) => formatINR(r.sales) },
    { key: 'grossProfit', label: 'Gross Profit', numeric: true, render: (r) => formatINR(r.grossProfit) },
    { key: 'marginPct', label: 'Margin %', numeric: true, render: (r) => formatPct(r.marginPct) },
    { key: 'growthPct', label: 'Growth', numeric: true, render: (r) => formatDelta(r.growthPct) },
    { key: 'schemeRatioPct', label: 'Scheme %', numeric: true, render: (r) => formatPct(r.schemeRatioPct) },
    { key: 'stockists', label: 'Stockists', numeric: true, render: (r) => formatNumber(r.stockists) },
    { key: 'skuCount', label: 'SKUs', numeric: true, render: (r) => formatNumber(r.skuCount) },
    { key: 'contributionPct', label: 'Share %', numeric: true, render: (r) => formatPct(r.contributionPct) },
    {
      key: 'actions',
      label: '360',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenRegion360(r.region);
          }}
          className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]"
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
            Region Performance
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
            <span>Height or size shows sales ex-GST · Colour shows</span>
            <HelpTip termKey="margin_pct" label="margin tier" dotted />
            <span>(green ≥ 40%, blue ≥ 25%, amber ≥ 10%, red &lt; 10%).</span>
          </p>
        </div>
      </div>

      {/* Interactive India Map (3D columns with 2D toggle) */}
      <div className="rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0f6cbd] dark:text-[#4ba3e3]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              India Regional Map
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {editingCoords.length - unmappedRegions.length} mapped · {unmappedRegions.length} unmapped
            </span>
          </div>
          <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 text-xs">
            {(['3d', '2d'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMapMode(m)}
                className={`px-3 py-1 rounded-lg font-medium uppercase transition-colors ${
                  mapMode === m
                    ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {mapMode === '3d' ? (
          <MapErrorBoundary onError={() => setMapMode('2d')}>
            <Suspense fallback={<SkeletonBlock className="h-[420px]" />}>
              <RegionMap3D
                regions={bundle.regions}
                regionMonth={advVisuals?.regionMonth}
                whiteSpaceByRegion={whiteSpaceByRegion}
                theme={theme}
                onSelectRegion={handleSelectRegion}
                onFallback2D={() => setMapMode('2d')}
              />
            </Suspense>
          </MapErrorBoundary>
        ) : (
          <div ref={mapHostRef} className="w-full h-[380px] rounded-xl overflow-hidden" aria-label="India regional sales map" />
        )}
      </div>

      <DataTable
        title="Regional Ranking"
        rows={bundle.regions}
        columns={cols}
        defaultSortKey="sales"
        exportFilename="regions_ranking"
        onRowClick={(r) => handleSelectRegion(r.region)}
      />

      {/* Region x Month 3D Bars / 2D Heatmap */}
      <div className="rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {barMode === '3d' ? 'Region × Month (3D Bars)' : 'Region × SKU Sales Heatmap'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {barMode === '3d'
                ? 'Drag to rotate · Switch to 2D for exact reading'
                : 'Top 30 × 30 high-density comparison matrix'}
            </p>
          </div>
          <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
            {(['2d', '3d'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setBarMode(m)}
                className={`px-3 py-1 rounded-lg font-medium uppercase ${
                  barMode === m
                    ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        {barMode === '3d' && regionMonth3DOption ? (
          <Suspense fallback={<SkeletonBlock className="h-[360px]" />}>
            <ECharts3DBox
              option={regionMonth3DOption}
              height={360}
              theme={theme}
              onFallback={() => setBarMode('2d')}
            />
          </Suspense>
        ) : (
          <EChartBox
            option={heatmapOption}
            height={Math.max(280, Math.min(500, bundle.regionSkuHeatmap.regions.length * 26 + 110))}
            theme={theme}
            exportName="region_sku_heatmap"
          />
        )}
      </div>

      {/* Sankey flow: Region -> Stockist -> Product */}
      {sankeyOption && (
        <EChartBox
          title="Sales Flow: Region → Stockist → Product"
          subtitle="Shows how revenue flows from top regions through key stockists into top brands"
          option={sankeyOption}
          height={360}
          theme={theme}
          exportName="region_stockist_product_flow"
        />
      )}

      {/* Editable Region Coordinate Table */}
      <div className="rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Region Coordinates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {unmappedRegions.length > 0
                ? `Missing locations: ${unmappedRegions.map((u) => u.region).join(', ')}`
                : 'All regions are placed on the map.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSaveCoords(editingCoords)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] text-white whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" /> Save locations
          </button>
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#182334]">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left">
                <th className="px-3 py-2 font-semibold">Region</th>
                <th className="px-3 py-2 font-semibold">Latitude</th>
                <th className="px-3 py-2 font-semibold">Longitude</th>
                <th className="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {editingCoords.map((rc, idx) => (
                <tr key={rc.region} className="border-b border-slate-100 dark:border-slate-800/70">
                  <td className="px-3 py-1.5 font-medium">{rc.region}</td>
                  <td className="px-3 py-1.5">
                    <input
                      type="number"
                      step="0.0001"
                      value={rc.lat ?? ''}
                      onChange={(e) => {
                        const v = e.target.value === '' ? null : Number(e.target.value);
                        setEditingCoords((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, lat: v, source: 'custom' } : x)),
                        );
                      }}
                      placeholder="e.g. 28.6139"
                      className="w-28 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="number"
                      step="0.0001"
                      value={rc.lng ?? ''}
                      onChange={(e) => {
                        const v = e.target.value === '' ? null : Number(e.target.value);
                        setEditingCoords((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, lng: v, source: 'custom' } : x)),
                        );
                      }}
                      placeholder="e.g. 77.2090"
                      className="w-28 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-1.5 text-slate-500 dark:text-slate-400">
                    {rc.lat !== null && rc.lng !== null ? 'Mapped' : 'Needs location'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Side Drawer for Region Bill Drill-Down */}
      <DetailDrawer
        open={Boolean(selectedRegion)}
        title={selectedRegion ? `${selectedRegion} — Recent Bills` : ''}
        subtitle="Click any bill line below or open full territory profile"
        onClose={() => setSelectedRegion(null)}
      >
        {selectedRegion && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                const reg = selectedRegion;
                setSelectedRegion(null);
                onOpenRegion360(reg);
              }}
              className="w-full py-2 rounded-lg bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-xs font-semibold"
            >
              Open {selectedRegion} 360 Profile →
            </button>
            {loadingBills ? (
              <SkeletonBlock className="h-64" />
            ) : (
              <DataTable
                rows={bills}
                columns={[
                  { key: 'billNo', label: 'Bill No' },
                  { key: 'date', label: 'Date' },
                  { key: 'stockist', label: 'Stockist' },
                  { key: 'sales', label: 'Sales', numeric: true, render: (b) => formatINR(b.sales) },
                  { key: 'profit', label: 'Profit', numeric: true, render: (b) => formatINR(b.profit) },
                  { key: 'marginPct', label: 'Margin %', numeric: true, render: (b) => formatPct(b.marginPct) },
                ]}
                exportFilename={`bills_${selectedRegion}`}
                pageSize={12}
              />
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
