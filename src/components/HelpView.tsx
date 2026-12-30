import { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { GLOSSARY_LIST, type GlossaryEntry } from '../data/glossary';

const CATEGORIES: Array<'All' | GlossaryEntry['category']> = [
  'All',
  'Sales & Profit',
  'Schemes & Pricing',
  'Portfolio & Buyers',
  'Forecast & Risk',
  'Opportunities & Issues',
  'Filters & Columns',
];

export function HelpView() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | GlossaryEntry['category']>('All');

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY_LIST.filter((entry) => {
      if (category !== 'All' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.term.toLowerCase().includes(q) ||
        entry.meaning.toLowerCase().includes(q) ||
        entry.calculation.toLowerCase().includes(q) ||
        entry.example.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q)
      );
    }).sort((a, b) => a.term.localeCompare(b.term));
  }, [query, category]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <BookOpen className="w-6 h-6 text-[#0f6cbd] dark:text-[#4ba3e3]" />
          Help &amp; Glossary
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Plain-English definitions for every metric, score, chart label, and filter in the dashboard.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md p-4 space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any term (e.g. lift, WAPE, ABC, scheme cost)..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                category === cat
                  ? 'bg-[#0f6cbd] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-[#111a26]/80 p-8 text-center text-xs text-slate-500">
          No matching terms found. Try a shorter search word.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((entry) => (
            <article
              key={entry.key}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-[#111a26]/85 backdrop-blur-md p-4 space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{entry.term}</h2>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">{entry.category}</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{entry.meaning}</p>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-slate-500 dark:text-slate-400">How calculated: </span>
                  {entry.calculation}
                </div>
                <div>
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Example: </span>
                  {entry.example}
                </div>
                <div>
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Guidance: </span>
                  <span
                    className={`font-medium ${
                      entry.direction === 'Higher is better'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : entry.direction === 'Lower is better'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {entry.direction}
                  </span>{' '}
                  — {entry.action}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
