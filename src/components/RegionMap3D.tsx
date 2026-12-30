import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { ColumnLayer } from '@deck.gl/layers';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { RegionSummary, ThemeMode } from '../types/pharma';
import { INDIA_OFFICIAL_OUTLINE } from '../data/indiaBoundary';
import { formatINR, formatPct } from '../utils/format';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface RegionMap3DProps {
  regions: RegionSummary[];
  regionMonth?: {
    months: string[];
    monthLabels: string[];
    rows: Array<{ region: string; month: string; sales: number; profit: number; marginPct: number }>;
  };
  whiteSpaceByRegion: Record<string, number>;
  theme: ThemeMode;
  onSelectRegion: (region: string) => void;
  onFallback2D?: () => void;
}

type MapLayerMode = 'sales_margin' | 'growth' | 'whitespace';

function marginToColor(marginPct: number): [number, number, number, number] {
  if (marginPct >= 40) return [14, 122, 77, 235]; // green
  if (marginPct >= 25) return [15, 108, 189, 235]; // accent blue
  if (marginPct >= 10) return [180, 83, 9, 235]; // amber
  return [185, 28, 28, 235]; // red
}

function growthToColor(growth: number | null): [number, number, number, number] {
  if (growth === null) return [100, 116, 139, 210];
  if (growth >= 15) return [14, 122, 77, 235];
  if (growth >= 0) return [15, 108, 189, 235];
  if (growth >= -15) return [180, 83, 9, 235];
  return [185, 28, 28, 235];
}

export default function RegionMap3D({
  regions,
  regionMonth,
  whiteSpaceByRegion,
  theme,
  onSelectRegion,
  onFallback2D,
}: RegionMap3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);

  const [layerMode, setLayerMode] = useState<MapLayerMode>('sales_margin');
  const [monthIdx, setMonthIdx] = useState<number>(-1); // -1 = All months
  const [playing, setPlaying] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; data: any } | null>(null);

  const months = regionMonth?.months || [];
  const monthLabels = regionMonth?.monthLabels || [];

  useEffect(() => {
    if (!playing || months.length < 2) return;
    const id = window.setInterval(() => {
      setMonthIdx((prev) => (prev + 1 >= months.length ? 0 : prev + 1));
    }, 1100);
    return () => window.clearInterval(id);
  }, [playing, months.length]);

  const activeData = useMemo(() => {
    const mapped = regions.filter((r) => r.lat !== null && r.lng !== null);
    if (monthIdx < 0 || !regionMonth) {
      return mapped.map((r) => ({
        region: r.region,
        lat: r.lat as number,
        lng: r.lng as number,
        sales: r.sales,
        marginPct: r.marginPct,
        growthPct: r.growthPct,
        whiteSpace: whiteSpaceByRegion[r.region] || 0,
      }));
    }
    const targetMonth = months[monthIdx];
    const mMap = new Map<string, { sales: number; marginPct: number }>();
    regionMonth.rows
      .filter((rw) => rw.month === targetMonth)
      .forEach((rw) => mMap.set(rw.region, { sales: rw.sales, marginPct: rw.marginPct }));
    return mapped.map((r) => {
      const hit = mMap.get(r.region);
      return {
        region: r.region,
        lat: r.lat as number,
        lng: r.lng as number,
        sales: hit?.sales ?? 0,
        marginPct: hit?.marginPct ?? 0,
        growthPct: r.growthPct,
        whiteSpace: whiteSpaceByRegion[r.region] || 0,
      };
    });
  }, [regions, monthIdx, regionMonth, months, whiteSpaceByRegion]);

  // Initialize keyless MapLibre GL basemap + official India boundary overlay
  useEffect(() => {
    if (!hostRef.current) return;

    const tileUrl =
      theme === 'dark'
        ? 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'
        : 'https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png';

    let map: maplibregl.Map | null = null;
    try {
      map = new maplibregl.Map({
        container: hostRef.current,
        style: {
          version: 8,
          sources: {
            basemap: {
              type: 'raster',
              tiles: [tileUrl],
              tileSize: 256,
              attribution: '© OpenStreetMap contributors © CARTO',
            },
            indiaBoundary: {
              type: 'geojson',
              data: INDIA_OFFICIAL_OUTLINE,
            },
          },
          layers: [
            {
              id: 'basemap-layer',
              type: 'raster',
              source: 'basemap',
            },
            {
              id: 'india-fill',
              type: 'fill',
              source: 'indiaBoundary',
              paint: {
                'fill-color': theme === 'dark' ? '#1e3a5f' : '#0f6cbd',
                'fill-opacity': theme === 'dark' ? 0.14 : 0.05,
              },
            },
            {
              id: 'india-border',
              type: 'line',
              source: 'indiaBoundary',
              paint: {
                'line-color': theme === 'dark' ? '#4ba3e3' : '#0f6cbd',
                'line-width': 2,
                'line-opacity': 0.85,
              },
            },
          ],
        },
        center: [79.5, 22.4],
        zoom: 4.1,
        pitch: 42,
        bearing: -10,
        canvasContextAttributes: { antialias: true },
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

      const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
      map.addControl(overlay as any);

      map.on('webglcontextlost', () => {
        onFallback2D?.();
      });

      mapRef.current = map;
      overlayRef.current = overlay;
    } catch {
      onFallback2D?.();
      return;
    }

    return () => {
      overlayRef.current = null;
      mapRef.current = null;
      map?.remove();
    };
  }, [theme]);

  // Update deck.gl 3D columns layer
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const maxMetric = Math.max(
      1,
      ...activeData.map((d) =>
        layerMode === 'whitespace'
          ? d.whiteSpace
          : layerMode === 'growth'
            ? Math.max(1, Math.abs(d.growthPct ?? 0))
            : d.sales,
      ),
    );

    const layer = new ColumnLayer({
      id: 'region-3d-columns',
      data: activeData,
      diskResolution: 24,
      radius: 42000,
      extruded: true,
      pickable: true,
      elevationScale: 1,
      getPosition: (d: any) => [d.lng, d.lat],
      getElevation: (d: any) => {
        const raw =
          layerMode === 'whitespace'
            ? d.whiteSpace
            : layerMode === 'growth'
              ? Math.max(5, Math.abs(d.growthPct ?? 0))
              : d.sales;
        return (raw / maxMetric) * 620000;
      },
      getFillColor: (d: any) => {
        if (layerMode === 'whitespace') return [15, 108, 189, 230];
        if (layerMode === 'growth') return growthToColor(d.growthPct);
        return marginToColor(d.marginPct);
      },
      updateTriggers: {
        getElevation: [layerMode, maxMetric, monthIdx],
        getFillColor: [layerMode, monthIdx],
      },
      onHover: (info: any) => {
        if (info.object) {
          setHoverInfo({ x: info.x, y: info.y, data: info.object });
        } else {
          setHoverInfo(null);
        }
      },
      onClick: (info: any) => {
        if (info.object) {
          const d = info.object;
          mapRef.current?.flyTo({ center: [d.lng, d.lat], zoom: 6.1, pitch: 52, duration: 850 });
          onSelectRegion(d.region);
        }
      },
    });

    overlay.setProps({ layers: [layer] });
  }, [activeData, layerMode, monthIdx, onSelectRegion]);

  return (
    <div className="space-y-3">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
          {(
            [
              ['sales_margin', 'Sales & Margin'],
              ['growth', 'Growth'],
              ['whitespace', 'White Space'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setLayerMode(id)}
              className={`px-3 py-1 rounded-lg font-medium transition-colors whitespace-nowrap ${
                layerMode === id
                  ? 'bg-white dark:bg-[#111a26] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            mapRef.current?.flyTo({ center: [79.5, 22.4], zoom: 4.1, pitch: 42, bearing: -10, duration: 600 })
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset view
        </button>
      </div>

      {/* 3D Map viewport */}
      <div className="relative h-[420px] w-full rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-800">
        <div ref={hostRef} className="h-full w-full" />

        {hoverInfo?.data && (
          <div
            style={{
              left: Math.min(hoverInfo.x + 14, 520),
              top: Math.max(12, hoverInfo.y - 12),
            }}
            className="pointer-events-none absolute z-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#111a26]/95 backdrop-blur-md shadow-lg px-3 py-2 text-xs space-y-0.5"
          >
            <div className="font-semibold text-slate-900 dark:text-slate-100">{hoverInfo.data.region}</div>
            <div className="tabular-nums text-slate-700 dark:text-slate-300">
              Sales: {formatINR(hoverInfo.data.sales)}
            </div>
            <div className="tabular-nums text-slate-700 dark:text-slate-300">
              Margin: {formatPct(hoverInfo.data.marginPct)}
            </div>
            {layerMode === 'growth' && (
              <div className="tabular-nums text-slate-700 dark:text-slate-300">
                Growth: {hoverInfo.data.growthPct !== null ? `${hoverInfo.data.growthPct > 0 ? '+' : ''}${hoverInfo.data.growthPct}%` : '—'}
              </div>
            )}
            {layerMode === 'whitespace' && (
              <div className="tabular-nums text-slate-700 dark:text-slate-300">
                Opportunity profit: {formatINR(hoverInfo.data.whiteSpace)}
              </div>
            )}
            <div className="text-[11px] text-slate-400">Click column to zoom &amp; inspect</div>
          </div>
        )}
      </div>

      {/* Month time slider */}
      {months.length >= 2 && (
        <div className="flex flex-wrap items-center gap-3 text-xs bg-slate-50/70 dark:bg-[#0f1722]/70 rounded-xl px-3 py-2 border border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f6cbd] text-white font-medium"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setMonthIdx(-1);
            }}
            className={`px-2 py-1 rounded-lg font-medium ${
              monthIdx === -1 ? 'text-[#0f6cbd] dark:text-[#4ba3e3] underline' : 'text-slate-500'
            }`}
          >
            All months
          </button>
          <input
            type="range"
            min={0}
            max={months.length - 1}
            value={monthIdx < 0 ? months.length - 1 : monthIdx}
            onChange={(e) => {
              setPlaying(false);
              setMonthIdx(Number(e.target.value));
            }}
            aria-label="Month slider"
            className="flex-1 min-w-[140px] accent-[#0f6cbd]"
          />
          <span className="font-medium text-slate-700 dark:text-slate-200 min-w-[82px] text-right">
            {monthIdx < 0 ? 'All months' : monthLabels[monthIdx]}
          </span>
        </div>
      )}
    </div>
  );
}
