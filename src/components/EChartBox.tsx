import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import * as echarts from 'echarts';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import type { ThemeMode } from '../types/pharma';
import { HelpTip } from './HelpTip';

interface EChartBoxProps {
  title?: string;
  subtitle?: string;
  helpKey?: string;
  headerAction?: ReactNode;
  option: echarts.EChartsCoreOption;
  height?: number;
  theme: ThemeMode;
  onPointClick?: (params: any) => void;
  exportName?: string;
  className?: string;
  expandable?: boolean;
  onChartReady?: (chart: echarts.ECharts) => void;
}

export function EChartBox({
  title,
  subtitle,
  helpKey,
  headerAction,
  option,
  height = 280,
  theme,
  onPointClick,
  exportName,
  className = '',
  expandable = true,
  onChartReady,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartHostRef = useRef<HTMLDivElement>(null);
  const fullHostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const fullChartRef = useRef<echarts.ECharts | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || !chartHostRef.current) return;
    const instance = echarts.init(chartHostRef.current, theme === 'dark' ? 'dark' : undefined, {
      renderer: 'canvas',
    });
    chartRef.current = instance;
    if (onChartReady) onChartReady(instance);

    const ro = new ResizeObserver(() => {
      if (!instance.isDisposed()) instance.resize();
    });
    ro.observe(chartHostRef.current);

    return () => {
      ro.disconnect();
      if (!instance.isDisposed()) instance.dispose();
      chartRef.current = null;
    };
  }, [isVisible, theme]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed()) return;
    chart.setOption(
      {
        backgroundColor: 'transparent',
        animationDuration: 280,
        textStyle: {
          fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
          color: theme === 'dark' ? '#cbd5e1' : '#334155',
        },
        ...option,
      },
      true,
    );
  }, [option, isVisible, theme]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed() || !onPointClick) return;
    const handler = (params: any) => onPointClick(params);
    chart.on('click', handler);
    return () => {
      if (!chart.isDisposed()) chart.off('click', handler);
    };
  }, [onPointClick, isVisible, theme]);

  // Expanded fullscreen chart instance
  useEffect(() => {
    if (!expanded || !fullHostRef.current) return;
    const inst = echarts.init(fullHostRef.current, theme === 'dark' ? 'dark' : undefined, {
      renderer: 'canvas',
    });
    fullChartRef.current = inst;
    inst.setOption(
      {
        backgroundColor: 'transparent',
        animationDuration: 260,
        textStyle: {
          fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
          color: theme === 'dark' ? '#cbd5e1' : '#334155',
        },
        ...option,
      },
      true,
    );
    if (onPointClick) inst.on('click', (p: any) => onPointClick(p));
    const ro = new ResizeObserver(() => {
      if (!inst.isDisposed()) inst.resize();
    });
    ro.observe(fullHostRef.current);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      ro.disconnect();
      if (!inst.isDisposed()) inst.dispose();
      fullChartRef.current = null;
    };
  }, [expanded, theme, option, onPointClick]);

  const handleDownloadPng = () => {
    const target = expanded ? fullChartRef.current : chartRef.current;
    if (!target || target.isDisposed()) return;
    const url = target.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: theme === 'dark' ? '#111a26' : '#ffffff',
    });
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportName || title || 'chart'}.png`.replace(/\s+/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <>
      <div
        ref={containerRef}
        className={`rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md shadow-[0_2px_12px_rgba(15,23,42,0.04)] dark:shadow-[0_2px_16px_rgba(0,0,0,0.3)] p-4 ${className}`}
      >
        {(title || exportName || headerAction) && (
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              {title && (
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{title}</span>
                  {helpKey && <HelpTip termKey={helpKey} />}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {headerAction}
              {exportName && (
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  title="Save chart image"
                  aria-label={`Save ${title || 'chart'} image`}
                  className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              {expandable && (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  title="Expand to full screen"
                  aria-label={`Expand ${title || 'chart'}`}
                  className="shrink-0 p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
        <div
          ref={chartHostRef}
          style={{ height }}
          className="w-full"
          aria-label={title || 'Chart'}
        />
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs p-4 sm:p-6 flex items-center justify-center"
            onClick={() => setExpanded(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-6xl rounded-2xl border border-white/70 dark:border-slate-700 bg-white/98 dark:bg-[#111a26]/98 shadow-2xl p-5 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {title}
                    {helpKey && <HelpTip termKey={helpKey} />}
                  </h3>
                  {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
                </div>
                <div className="flex items-center gap-1.5">
                  {exportName && (
                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      aria-label="Save chart image"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Exit full screen"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div ref={fullHostRef} className="w-full h-[65vh] min-h-[380px]" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
