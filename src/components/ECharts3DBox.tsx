import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import type { ThemeMode } from '../types/pharma';
import { hasWebGLSupport } from '../utils/webgl';

interface ECharts3DBoxProps {
  option: any;
  height?: number;
  theme: ThemeMode;
  onFallback?: () => void;
}

export default function ECharts3DBox({ option, height = 360, theme, onFallback }: ECharts3DBoxProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    if (!hasWebGLSupport()) {
      setFailed(true);
      onFallback?.();
      return;
    }
    import('echarts-gl')
      .then(() => {
        if (active) setReady(true);
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          onFallback?.();
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready || failed || !hostRef.current) return;
    let instance: echarts.ECharts | null = null;
    try {
      instance = echarts.init(hostRef.current, theme === 'dark' ? 'dark' : undefined, {
        renderer: 'canvas',
      });
      instance.setOption(
        {
          backgroundColor: 'transparent',
          textStyle: {
            fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
            color: theme === 'dark' ? '#cbd5e1' : '#334155',
          },
          ...option,
        },
        true,
      );
      const ro = new ResizeObserver(() => {
        if (instance && !instance.isDisposed()) instance.resize();
      });
      ro.observe(hostRef.current);
      return () => {
        ro.disconnect();
        if (instance && !instance.isDisposed()) instance.dispose();
      };
    } catch {
      setFailed(true);
      onFallback?.();
    }
  }, [ready, failed, option, theme]);

  if (failed) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 p-4 text-center"
      >
        3D view is unavailable on this device. Switch to the 2D view for accurate reading.
      </div>
    );
  }

  if (!ready) {
    return (
      <div
        style={{ height }}
        className="rounded-xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse"
        aria-label="Loading 3D view"
      />
    );
  }

  return <div ref={hostRef} style={{ height }} className="w-full" />;
}
