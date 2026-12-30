import { motion } from 'framer-motion';
import { formatDelta } from '../utils/format';
import { HelpTip } from './HelpTip';
import { CountUpValue } from './MotionPrimitives';

interface KpiCardProps {
  label: string;
  value: string;
  numericValue?: number;
  valueFormatter?: (n: number) => string;
  subtext?: string;
  helpKey?: string;
  formula?: string;
  delta?: number | null;
  deltaIsPts?: boolean;
  invertDelta?: boolean;
  sparkline?: number[];
  onClick?: () => void;
}

export function KpiCard({
  label,
  value,
  numericValue,
  valueFormatter,
  subtext,
  helpKey,
  formula,
  delta,
  deltaIsPts = false,
  invertDelta = false,
  sparkline,
  onClick,
}: KpiCardProps) {
  const hasDelta = delta !== undefined && delta !== null && !Number.isNaN(delta);
  const isGood = hasDelta ? (invertDelta ? delta <= 0 : delta >= 0) : null;

  const sparkPath = (() => {
    if (!sparkline || sparkline.length < 2) return null;
    const min = Math.min(...sparkline);
    const max = Math.max(...sparkline);
    const span = max - min || 1;
    const w = 84;
    const h = 24;
    return sparkline
      .map((v, i) => {
        const x = (i / (sparkline.length - 1)) * w;
        const y = h - ((v - min) / span) * (h - 4) - 2;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  const inner = (
    <div className="flex flex-col justify-between h-full text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
          {label}
        </span>
        {helpKey ? (
          <HelpTip termKey={helpKey} />
        ) : formula ? (
          <span
            title={formula}
            className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 cursor-help"
          >
            i
          </span>
        ) : null}
      </div>

      <div className="mt-2.5">
        <div className="text-[19px] leading-tight font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
          {numericValue !== undefined && valueFormatter ? (
            <CountUpValue value={numericValue} formatter={valueFormatter} />
          ) : (
            value
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 min-h-[20px]">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            {hasDelta && (
              <span
                className={`font-medium tabular-nums whitespace-nowrap ${
                  isGood
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formatDelta(delta, deltaIsPts)}
              </span>
            )}
            {subtext && <span className="truncate">{subtext}</span>}
          </div>
          {sparkPath && (
            <svg
              viewBox="0 0 84 24"
              className="w-14 h-4 shrink-0 overflow-visible"
              aria-hidden="true"
            >
              <path
                d={sparkPath}
                fill="none"
                stroke={hasDelta ? (isGood ? '#0e7a4d' : '#b91c1c') : '#0f6cbd'}
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.9"
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );

  const cardClasses =
    'w-full h-full rounded-2xl border border-white/75 dark:border-slate-800/90 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-[0_2px_14px_rgba(0,0,0,0.28)] px-4 py-3.5 transition-colors';

  if (onClick) {
    return (
      <motion.button
        type="button"
        whileHover={{ y: -2 }}
        transition={{ duration: 0.16 }}
        onClick={onClick}
        className={`${cardClasses} hover:border-[#0f6cbd]/50 dark:hover:border-[#4ba3e3]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6cbd] cursor-pointer`}
      >
        {inner}
      </motion.button>
    );
  }

  return (
    <motion.div whileHover={{ y: -1 }} transition={{ duration: 0.16 }} className={cardClasses}>
      {inner}
    </motion.div>
  );
}
