import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { getGlossaryEntry } from '../data/glossary';

interface HelpTipProps {
  termKey: string;
  label?: string;
  dotted?: boolean;
  className?: string;
}

export function HelpTip({ termKey, label, dotted = false, className = '' }: HelpTipProps) {
  const entry = getGlossaryEntry(termKey);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    placement: 'bottom',
  });
  const triggerRef = useRef<HTMLButtonElement>(null);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 290;
    const estimatedH = 190;
    const placeBottom = rect.bottom + estimatedH + 16 < window.innerHeight || rect.top < estimatedH;
    const top = placeBottom ? rect.bottom + 8 : Math.max(12, rect.top - 8);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(window.innerWidth - width - 12, left));
    setCoords({ top, left, placement: placeBottom ? 'bottom' : 'top' });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!entry) {
    return label ? <span className={className}>{label}</span> : null;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={() => {
          updatePos();
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          updatePos();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          updatePos();
          setOpen((v) => !v);
        }}
        aria-label={`Help: ${entry.term}`}
        className={`inline-flex items-center gap-1 align-middle text-left cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6cbd] rounded-sm ${
          dotted
            ? 'underline decoration-dotted decoration-slate-400 dark:decoration-slate-500 underline-offset-4 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]'
            : 'text-slate-400 hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]'
        } ${className}`}
      >
        {label ? <span>{label}</span> : <Info className="w-3.5 h-3.5 shrink-0" />}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 290,
              transform: coords.placement === 'top' ? 'translateY(-100%)' : 'none',
            }}
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            className="z-[90] rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/98 dark:bg-[#111a26]/98 backdrop-blur-md shadow-xl p-3.5 text-left text-xs space-y-2 pointer-events-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100">{entry.term}</div>
              <span
                className={`text-[11px] font-medium shrink-0 ${
                  entry.direction === 'Higher is better'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : entry.direction === 'Lower is better'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {entry.direction}
              </span>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{entry.meaning}</p>
            <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <div>
                <span className="font-semibold text-slate-600 dark:text-slate-400">How calculated: </span>
                <span className="text-slate-600 dark:text-slate-300">{entry.calculation}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600 dark:text-slate-400">Example: </span>
                <span className="text-slate-600 dark:text-slate-300">{entry.example}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600 dark:text-slate-400">What to do: </span>
                <span className="text-slate-600 dark:text-slate-300">{entry.action}</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
