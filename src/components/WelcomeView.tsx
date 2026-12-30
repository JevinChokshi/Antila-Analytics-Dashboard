import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe2,
  LayoutDashboard,
  Package,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { DashboardBundle, LineTypeRole, NavSection } from '../types/pharma';
import { formatINR, formatPct } from '../utils/format';

interface WelcomeViewProps {
  bundle: DashboardBundle | null;
  processing: boolean;
  progressPct: number;
  error: string | null;
  roleMap: Record<string, LineTypeRole>;
  onUploadSales: (file: File) => void;
  onUploadTracker: (file: File) => void;
  onNavigate: (section: NavSection) => void;
  onResolveUnknownRoles?: (nextRoles: Record<string, LineTypeRole>) => void;
}

const KNOWN_LINE_TYPES = ['product', 'sale', 'sales', 'free', 'free-only', 'free only', 'scheme', 'gift', 'gifts', 'return', 'returns', 'credit note', 'sample', 'samples', 'promo'];
const ROLES: LineTypeRole[] = ['sale', 'free-only', 'gift', 'return', 'sample', 'ignore'];

export function WelcomeView({
  bundle,
  processing,
  progressPct,
  error,
  roleMap,
  onUploadSales,
  onUploadTracker,
  onNavigate,
  onResolveUnknownRoles,
}: WelcomeViewProps) {
  const salesInputRef = useRef<HTMLInputElement>(null);
  const trackerInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // Only surface a decision prompt if an unrecognised line type exists
  const unknownLineTypes = bundle
    ? bundle.cleaning.lineTypesFound.filter((lt) => {
        const key = lt.value.trim().toLowerCase();
        return key && !KNOWN_LINE_TYPES.includes(key);
      })
    : [];

  const [pendingRoles, setPendingRoles] = useState<Record<string, LineTypeRole>>({});

  const mainAreas: Array<{ id: NavSection; title: string; desc: string; icon: any; metric?: string }> = [
    {
      id: 'overview',
      title: 'Executive Overview',
      desc: 'Headline sales, profit, margin trends, and outlook.',
      icon: LayoutDashboard,
      metric: bundle ? formatINR(bundle.kpis.netSales) : undefined,
    },
    {
      id: 'region',
      title: 'Regions & Map',
      desc: 'Interactive India view, territory rankings, and growth.',
      icon: Globe2,
      metric: bundle ? `${bundle.regions.length} regions` : undefined,
    },
    {
      id: 'product',
      title: 'Products & Mix',
      desc: 'Top packs, profit margins, and bought-together pairs.',
      icon: Package,
      metric: bundle ? `${bundle.products.length} products` : undefined,
    },
    {
      id: 'issues',
      title: 'Issues & Opportunities',
      desc: 'Margin leaks, lapsed buyers, and uncovered demand.',
      icon: AlertTriangle,
      metric: bundle ? `${bundle.issueCounts.total} open items` : undefined,
    },
    {
      id: 'report',
      title: 'Management Report',
      desc: 'Ready-to-share summary with charts and action plan.',
      icon: FileText,
      metric: bundle ? formatPct(bundle.kpis.marginPct) + ' margin' : undefined,
    },
    {
      id: 'strategy',
      title: 'Strategy & Plans',
      desc: 'Build, compare, and track commercial actions.',
      icon: Sparkles,
      metric: 'Action planner',
    },
  ];

  return (
    <div className="relative min-h-[calc(100vh-5rem)] flex flex-col items-center justify-center py-8 px-2 sm:px-6 overflow-hidden">
      {/* Subtle animated gradient orbs (respects reduced-motion via CSS) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="ambient-blob absolute -top-24 -left-16 w-[420px] h-[420px] rounded-full bg-[#0f6cbd]/10 dark:bg-[#4ba3e3]/12 blur-3xl" />
        <div
          className="ambient-blob absolute bottom-0 right-0 w-[380px] h-[380px] rounded-full bg-emerald-500/8 dark:bg-emerald-400/8 blur-3xl"
          style={{ animationDelay: '-9s' }}
        />
      </div>

      {/* Hidden file inputs */}
      <input
        ref={salesInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="sr-only"
        aria-label="Upload sales report"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadSales(f);
          e.target.value = '';
        }}
      />
      <input
        ref={trackerInputRef}
        type="file"
        accept=".json"
        className="sr-only"
        aria-label="Open tracker file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadTracker(f);
          e.target.value = '';
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="w-full max-w-5xl space-y-8"
      >
        {/* Hero Card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onUploadSales(f);
          }}
          className={`rounded-3xl border backdrop-blur-xl p-8 sm:p-12 text-center shadow-[0_8px_32px_rgba(15,23,42,0.06)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.4)] transition-colors ${
            dragging
              ? 'border-[#0f6cbd] bg-[#0f6cbd]/5 dark:bg-[#4ba3e3]/10'
              : 'border-white/80 dark:border-slate-700/70 bg-white/78 dark:bg-[#111a26]/78'
          }`}
        >
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#0f6cbd]/10 dark:bg-[#4ba3e3]/15 text-[#0f6cbd] dark:text-[#4ba3e3] mb-5">
            <BarChart3 className="w-6 h-6" />
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Antila Lifescience Analytics Dashboard
          </h1>

          <p className="mt-3 max-w-xl mx-auto text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Upload your monthly sales workbook to review performance, uncover opportunities, track plans, and share management reports.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => salesInputRef.current?.click()}
              disabled={processing}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0f6cbd] hover:bg-[#115ea3] text-white text-sm font-semibold shadow-md shadow-[#0f6cbd]/20 transition-all disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              Upload report
            </button>

            <button
              type="button"
              onClick={() => trackerInputRef.current?.click()}
              disabled={processing}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300/80 dark:border-slate-600 bg-white/80 dark:bg-[#182334]/80 hover:bg-white dark:hover:bg-[#1f2d42] text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Tracker file (optional)
            </button>

            {bundle && !processing && (
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-md shadow-emerald-600/20 transition-all whitespace-nowrap cursor-pointer"
              >
                Open dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Accepts Excel (.xlsx, .xls) or CSV sales reports · You can also drop a file anywhere in this box
          </p>

          {/* Silent progress indicator */}
          {processing && (
            <div className="mt-6 max-w-md mx-auto space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>Preparing your dashboard</span>
                <span className="tabular-nums">{Math.min(99, Math.max(8, Math.round(progressPct)))}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-[#0f6cbd] dark:bg-[#4ba3e3]"
                  initial={{ width: '8%' }}
                  animate={{ width: `${Math.min(99, Math.max(8, progressPct))}%` }}
                  transition={{ duration: 0.25 }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="mt-5 max-w-lg mx-auto rounded-xl border border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/35 px-4 py-3 text-xs text-red-800 dark:text-red-200">
              {error} Please check the file columns and try uploading again.
            </div>
          )}

          {bundle && !processing && (
            <div className="mt-6 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Active report: <strong>{bundle.cleaning.fileName}</strong> ({bundle.cleaning.fyLabel}, updated through {bundle.cleaning.dateMax})
              </span>
            </div>
          )}
        </div>

        {/* Decision prompt ONLY when an unrecognised line type needs user confirmation */}
        {bundle && !processing && unknownLineTypes.length > 0 && onResolveUnknownRoles && (
          <div className="rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/85 dark:bg-amber-950/30 backdrop-blur-md p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                One quick question about your report
              </h2>
              <p className="text-xs text-amber-900/80 dark:text-amber-200/90 mt-0.5">
                We spotted unfamiliar entry types. Please confirm how each should be counted in your totals.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {unknownLineTypes.map((lt) => (
                <label key={lt.value} className="flex items-center justify-between gap-2 text-xs bg-white/80 dark:bg-[#111a26]/80 rounded-xl px-3 py-2 border border-amber-200/70 dark:border-amber-800/50">
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                    {lt.value} ({lt.count})
                  </span>
                  <select
                    value={pendingRoles[lt.value] || roleMap[lt.value] || lt.defaultRole}
                    onChange={(e) =>
                      setPendingRoles((prev) => ({ ...prev, [lt.value]: e.target.value as LineTypeRole }))
                    }
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#182334] text-xs"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r === 'free-only' ? 'Free only' : r.charAt(0).toUpperCase() + r.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onResolveUnknownRoles({ ...roleMap, ...pendingRoles })}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium cursor-pointer"
            >
              Update totals
            </button>
          </div>
        )}

        {/* Quick cards for main areas once data is loaded */}
        {bundle && !processing && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {mainAreas.map((area) => {
              const Icon = area.icon;
              return (
                <motion.button
                  key={area.id}
                  type="button"
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => onNavigate(area.id)}
                  className="text-left rounded-2xl border border-white/80 dark:border-slate-800 bg-white/80 dark:bg-[#111a26]/80 backdrop-blur-md p-5 hover:border-[#0f6cbd]/50 dark:hover:border-[#4ba3e3]/50 shadow-[0_2px_12px_rgba(15,23,42,0.04)] transition-colors space-y-2.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl bg-[#0f6cbd]/10 dark:bg-[#4ba3e3]/15 text-[#0f6cbd] dark:text-[#4ba3e3] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    {area.metric && (
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        {area.metric}
                      </span>
                    )}
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{area.title}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{area.desc}</p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </motion.div>
    </div>
  );
}
