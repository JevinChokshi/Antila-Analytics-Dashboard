import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Globe2,
  Home,
  LayoutDashboard,
  Mail,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type {
  DashboardBundle,
  GlobalFilters,
  IssueItem,
  LineTypeRole,
  NavSection,
  RegionCoord,
  SavedQueryPlan,
  SavedStrategyRecord,
  ThemeMode,
  ThresholdSettings,
  TrackerFile,
  WhiteSpaceOpportunity,
} from './types/pharma';
import { pyodideClient } from './lib/pyodideClient';
import { buildMonthlyPmtPdfBlob } from './utils/exports';
import { getCurrentMonthKey, sha256Hex, shortKeyHash } from './utils/format';
import {
  createEmptyTracker,
  getBundleCache,
  loadMeta,
  loadThresholdsLocal,
  saveBundleCache,
  saveMeta,
  saveThresholdsLocal,
} from './utils/storage';
import { reconcileTrackerWithBundle } from './utils/tracker';
import { WelcomeView } from './components/WelcomeView';
import { OverviewView } from './components/OverviewView';
import { RegionView } from './components/RegionView';
import { ProductView } from './components/ProductView';
import { StockistView } from './components/StockistView';
import { Entity360View } from './components/Entity360View';
import { IssueCentreView } from './components/IssueCentreView';
import { DiscrepancyView } from './components/DiscrepancyView';
import { GlobalSearchView } from './components/GlobalSearchView';
import { StrategyBuilderView, type StrategySeed } from './components/StrategyBuilderView';
import { StrategyTrackerView } from './components/StrategyTrackerView';
import { ReportView } from './components/ReportView';
import { HelpView } from './components/HelpView';
import { SettingsView } from './components/SettingsView';
import { HelpTip } from './components/HelpTip';
import { EmailModal, type EmailDraftPayload } from './components/EmailModal';

const EMPTY_FILTERS: GlobalFilters = {
  period: 'ALL',
  region: 'ALL',
  stockist: 'ALL',
  product: 'ALL',
  pack: 'ALL',
  lineType: 'ALL',
};

const KNOWN_LINE_ROLES = new Set([
  'product', 'sale', 'sales', 'paid', 'normal', 'free', 'free-only', 'free only', 'scheme',
  'gift', 'gifts', 'return', 'returns', 'credit note', 'sample', 'samples', 'ignore', 'ok', '',
]);

const NAV_LABELS: Record<NavSection, string> = {
  upload: 'Home',
  search: 'Global Search',
  overview: 'Executive Overview',
  region: 'Region',
  product: 'Product',
  stockist: 'Stockist',
  product360: 'Product 360',
  region360: 'Region 360',
  issues: 'Issue Centre',
  discrepancies: 'Discrepancy Register',
  strategy: 'Strategy Builder',
  tracker: 'Strategy Tracker',
  report: 'Management Report',
  help: 'Help & Glossary',
  settings: 'Settings',
};

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('psi_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [activeNav, setActiveNav] = useState<NavSection>('upload');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [filters, setFilters] = useState<GlobalFilters>(EMPTY_FILTERS);
  const [thresholds, setThresholds] = useState<ThresholdSettings>(() => loadThresholdsLocal());
  const [roleMap, setRoleMap] = useState<Record<string, LineTypeRole>>({});
  const [checkRoleMap, setCheckRoleMap] = useState<Record<string, LineTypeRole>>({});
  const [regionCoords, setRegionCoords] = useState<RegionCoord[]>([]);

  const [processing, setProcessing] = useState(false);
  const [progressStage, setProgressStage] = useState('Preparing your dashboard');
  const [progressPct, setProgressPct] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [unknownLineTypes, setUnknownLineTypes] = useState<Array<{ value: string; count: number; defaultRole: LineTypeRole }>>([]);

  // Keep latest uploaded raw file in memory for re-running cleaning when roles change
  const rawFileRef = useRef<{ bytes: ArrayBuffer; name: string; hash: string } | null>(null);

  const [selectedProduct360, setSelectedProduct360] = useState<string>('');
  const [selectedRegion360, setSelectedRegion360] = useState<string>('');
  const [strategySeed, setStrategySeed] = useState<StrategySeed | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraftPayload | null>(null);

  const [tracker, setTracker] = useState<TrackerFile>(() => createEmptyTracker());
  const [trackerDirty, setTrackerDirty] = useState(false);
  const [lastRequestTokens, setLastRequestTokens] = useState(0);
  const [tabSwitchNotice, setTabSwitchNotice] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('psi_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    return pyodideClient.onProgress((stage, pct) => {
      setProgressStage(stage);
      setProgressPct(pct);
    });
  }, []);

  useEffect(() => {
    loadMeta<TrackerFile>('tracker_file', createEmptyTracker()).then((t) => {
      if (t && Array.isArray(t.strategies)) setTracker(t);
    });
    loadMeta<RegionCoord[]>('region_coords', []).then((c) => {
      if (Array.isArray(c)) setRegionCoords(c);
    });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (bundle) setActiveNav('search');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [bundle]);

  const tokenUsage = useMemo(() => {
    const mk = getCurrentMonthKey();
    return {
      monthKey: mk,
      used: tracker.aiTokenUsage[mk] || 0,
      limit: thresholds.monthlyTokenLimit,
      lastRequest: lastRequestTokens,
    };
  }, [tracker.aiTokenUsage, thresholds.monthlyTokenLimit, lastRequestTokens]);

  const persistTracker = useCallback((next: TrackerFile, dirty = true) => {
    setTracker(next);
    setTrackerDirty(dirty);
    saveMeta('tracker_file', next);
  }, []);

  const recordTokens = useCallback((tokens: number) => {
    setLastRequestTokens(tokens);
    if (tokens <= 0) return;
    const mk = getCurrentMonthKey();
    setTracker((prev) => {
      const next: TrackerFile = {
        ...prev,
        aiTokenUsage: {
          ...prev.aiTokenUsage,
          [mk]: (prev.aiTokenUsage[mk] || 0) + tokens,
        },
      };
      saveMeta('tracker_file', next);
      return next;
    });
    setTrackerDirty(true);
  }, []);

  const processSalesFile = useCallback(
    async (
      bytes: ArrayBuffer,
      fileName: string,
      fileHash: string,
      customRoles?: Record<string, LineTypeRole>,
      customCheckRoles?: Record<string, LineTypeRole>,
      skipCache = false,
      stayOnWelcome = true,
    ) => {
      setUploadError(null);
      setProcessing(true);
      setProgressStage('Preparing your dashboard');
      setProgressPct(8);

      const useRoles = customRoles ?? roleMap;
      const useCheckRoles = customCheckRoles ?? checkRoleMap;
      const settingsObj = {
        thresholds,
        roleMap: useRoles,
        checkRoleMap: useCheckRoles,
        regionCoords,
      };
      const settingsHash = shortKeyHash(JSON.stringify(settingsObj));
      const cacheKey = `${fileHash}_${settingsHash}`;

      try {
        if (!skipCache) {
          const hit = await getBundleCache(cacheKey);
          if (hit?.bundle) {
            setBundle(hit.bundle);
            setFilters(EMPTY_FILTERS);
            setSelectedProduct360(hit.bundle.products[0]?.sku || '');
            setSelectedRegion360(hit.bundle.regions[0]?.region || '');
            setUnknownLineTypes([]);
            if (!stayOnWelcome) setActiveNav('overview');
            setTabSwitchNotice('Your report is ready.');
            setProcessing(false);
            return;
          }
        }

        const fresh = await pyodideClient.loadAndClean(bytes.slice(0), fileName, fileHash, settingsObj);

        const initRole: Record<string, LineTypeRole> = {};
        const unrecognized: Array<{ value: string; count: number; defaultRole: LineTypeRole }> = [];
        fresh.cleaning.lineTypesFound.forEach((lt) => {
          initRole[lt.value] = useRoles[lt.value] || lt.defaultRole;
          if (!useRoles[lt.value] && !KNOWN_LINE_ROLES.has(lt.value.trim().toLowerCase())) {
            unrecognized.push(lt);
          }
        });
        const initCheck: Record<string, LineTypeRole> = {};
        fresh.cleaning.dataChecksFound.forEach((dc) => {
          initCheck[dc.value] = useCheckRoles[dc.value] || dc.defaultRole;
        });
        setRoleMap(initRole);
        setCheckRoleMap(initCheck);
        setUnknownLineTypes(unrecognized);

        const { tracker: nextTracker, updatedIssues } = reconcileTrackerWithBundle(tracker, fresh);
        fresh.issues = updatedIssues;
        persistTracker(nextTracker, true);

        setBundle(fresh);
        setFilters(EMPTY_FILTERS);
        setSelectedProduct360(fresh.products[0]?.sku || '');
        setSelectedRegion360(fresh.regions[0]?.region || '');
        setRegionCoords(fresh.regionCoords);

        await saveBundleCache({
          cacheKey,
          fileHash,
          settingsHash,
          fileName,
          savedAt: new Date().toISOString(),
          bundle: fresh,
        });

        if (!stayOnWelcome && unrecognized.length === 0) {
          setActiveNav('overview');
        }
        setTabSwitchNotice('Your report is ready.');
      } catch (err: any) {
        setUploadError(err?.message || 'Could not read this report. Please check the file and try again.');
      } finally {
        setProcessing(false);
      }
    },
    [thresholds, roleMap, checkRoleMap, regionCoords, tracker, persistTracker],
  );

  const handleUploadSales = useCallback(
    async (file: File) => {
      try {
        const bytes = await file.arrayBuffer();
        const hash = await sha256Hex(bytes);
        rawFileRef.current = { bytes, name: file.name, hash };
        await processSalesFile(bytes, file.name, hash, undefined, undefined, false, true);
      } catch {
        setUploadError('Could not open this file. Please try another Excel or CSV report.');
      }
    },
    [processSalesFile],
  );

  const handleConfirmUnknownRoles = useCallback(
    async (chosen: Record<string, LineTypeRole>) => {
      const nextRoles = { ...roleMap, ...chosen };
      setRoleMap(nextRoles);
      setUnknownLineTypes([]);
      if (rawFileRef.current) {
        await processSalesFile(
          rawFileRef.current.bytes,
          rawFileRef.current.name,
          rawFileRef.current.hash,
          nextRoles,
          checkRoleMap,
          true,
          true,
        );
      }
    },
    [roleMap, checkRoleMap, processSalesFile],
  );

  const handleUploadTracker = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as TrackerFile;
        if (!parsed || !Array.isArray(parsed.strategies)) {
          throw new Error('This does not look like a valid Tracker file.');
        }
        if (bundle) {
          const { tracker: reconciled, updatedIssues } = reconcileTrackerWithBundle(parsed, bundle);
          persistTracker(reconciled, false);
          setBundle({ ...bundle, issues: updatedIssues });
        } else {
          persistTracker(parsed, false);
        }
        setTabSwitchNotice(`Tracker file loaded (${parsed.strategies.length} saved plan(s)).`);
      } catch (err: any) {
        setUploadError(err?.message || 'Could not read the Tracker file.');
      }
    },
    [bundle, persistTracker],
  );

  const applyFilterRecompute = useCallback(
    async (nextFilters: GlobalFilters, nextThresholds?: ThresholdSettings, nextCoords?: RegionCoord[]) => {
      setFilters(nextFilters);
      const t = nextThresholds || thresholds;
      const c = nextCoords || regionCoords;
      if (!pyodideClient.isDataLoaded(bundle?.cleaning?.fileHash)) {
        setTabSwitchNotice('Upload the sales report again on Home to update filtered totals.');
        return;
      }
      setProcessing(true);
      try {
        const updated = await pyodideClient.recomputeBundle(nextFilters, {
          thresholds: t,
          regionCoords: c,
        });
        const { updatedIssues } = reconcileTrackerWithBundle(tracker, updated);
        updated.issues = updatedIssues;
        setBundle(updated);
      } catch {
        setUploadError('Could not update filtered totals right now.');
      } finally {
        setProcessing(false);
      }
    },
    [thresholds, regionCoords, bundle?.cleaning?.fileHash, tracker],
  );

  const handleUpdateThresholds = useCallback(
    (next: ThresholdSettings) => {
      setThresholds(next);
      saveThresholdsLocal(next);
      if (bundle) {
        applyFilterRecompute(filters, next, regionCoords);
      }
    },
    [bundle, filters, regionCoords, applyFilterRecompute],
  );

  const handleSaveRegionCoords = useCallback(
    (nextCoords: RegionCoord[]) => {
      setRegionCoords(nextCoords);
      saveMeta('region_coords', nextCoords);
      if (bundle) {
        applyFilterRecompute(filters, thresholds, nextCoords);
      }
    },
    [bundle, filters, thresholds, applyFilterRecompute],
  );

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: keyof GlobalFilters; label: string; value: string }> = [];
    if (filters.period !== 'ALL') {
      const p = bundle?.filterOptions.periods.find((x) => x.value === filters.period);
      chips.push({ key: 'period', label: 'Period', value: p?.label || filters.period });
    }
    if (filters.region !== 'ALL') chips.push({ key: 'region', label: 'Region', value: filters.region });
    if (filters.stockist !== 'ALL') chips.push({ key: 'stockist', label: 'Stockist', value: filters.stockist });
    if (filters.product !== 'ALL') chips.push({ key: 'product', label: 'Product', value: filters.product });
    if (filters.pack !== 'ALL') chips.push({ key: 'pack', label: 'Pack', value: filters.pack });
    if (filters.lineType !== 'ALL') chips.push({ key: 'lineType', label: 'Line type', value: filters.lineType });
    return chips;
  }, [filters, bundle]);

  const handleSaveStrategy = useCallback((rec: SavedStrategyRecord) => {
    setTracker((prev) => {
      const idx = prev.strategies.findIndex((s) => s.id === rec.id);
      const list = [...prev.strategies];
      if (idx >= 0) list[idx] = rec;
      else list.unshift(rec);
      const next = { ...prev, strategies: list };
      saveMeta('tracker_file', next);
      return next;
    });
    setTrackerDirty(true);
  }, []);

  const handleUpdateStrategy = useCallback((id: string, patch: Partial<SavedStrategyRecord>) => {
    setTracker((prev) => {
      const next = {
        ...prev,
        strategies: prev.strategies.map((s) =>
          s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s,
        ),
      };
      saveMeta('tracker_file', next);
      return next;
    });
    setTrackerDirty(true);
  }, []);

  const openStrategyForIssue = (it: IssueItem) => {
    setStrategySeed({
      source: 'issue',
      sourceId: it.id,
      question: `${it.title}. ${it.summary}`,
      scopeType: it.sku ? 'product' : it.region ? 'region' : it.stockist ? 'stockist' : 'company',
      scopeValue: it.sku || it.region || it.stockist || '',
    });
    setActiveNav('strategy');
  };

  const openStrategyForWs = (ws: WhiteSpaceOpportunity) => {
    setStrategySeed({
      source: 'whitespace',
      sourceId: ws.id,
      question: `Expand ${ws.sku} in ${ws.region} to ${ws.missingStockists.length} missing/lapsed stockist(s) (potential profit ₹${ws.potentialProfit.toLocaleString('en-IN')}).`,
      scopeType: 'region',
      scopeValue: ws.region,
    });
    setActiveNav('strategy');
  };

  const navGroups: Array<{ label: string; items: Array<{ id: NavSection; label: string; icon: any; requiresData?: boolean; badge?: string }> }> = [
    {
      label: 'Global Search',
      items: [{ id: 'search', label: 'Search', icon: Search, requiresData: true }],
    },
    {
      label: 'Performance',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard, requiresData: true },
        { id: 'region', label: 'Region', icon: Globe2, requiresData: true },
        { id: 'product', label: 'Product', icon: Package, requiresData: true },
        { id: 'stockist', label: 'Stockist', icon: Building2, requiresData: true },
        { id: 'product360', label: 'Product 360', icon: BarChart3, requiresData: true },
        { id: 'region360', label: 'Region 360', icon: Globe2, requiresData: true },
      ],
    },
    {
      label: 'Analytics',
      items: [
        {
          id: 'issues',
          label: 'Issue Centre',
          icon: AlertTriangle,
          requiresData: true,
          badge: bundle ? String(bundle.issueCounts.total) : undefined,
        },
        {
          id: 'discrepancies',
          label: 'Billing Checks',
          icon: ShieldAlert,
          requiresData: true,
          badge: bundle ? String(bundle.discrepancies.totalEntries) : undefined,
        },
      ],
    },
    {
      label: 'Strategy',
      items: [
        { id: 'strategy', label: 'Strategy Builder', icon: Sparkles, requiresData: true },
        {
          id: 'tracker',
          label: 'Strategy Tracker',
          icon: ClipboardCheck,
          badge: tracker.strategies.length ? String(tracker.strategies.length) : undefined,
        },
      ],
    },
  ];

  const quietItems: Array<{ id: NavSection; label: string; icon: any; requiresData?: boolean }> = [
    { id: 'upload', label: 'Home', icon: Home },
    { id: 'report', label: 'Report', icon: FileText, requiresData: true },
    { id: 'help', label: 'Help', icon: BookOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderSidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      <div className={`h-14 flex items-center border-b border-slate-200/70 dark:border-slate-800/80 shrink-0 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setActiveNav('upload')}
            className="text-left min-w-0"
          >
            <div className="font-bold text-[13px] tracking-tight text-slate-900 dark:text-slate-100 truncate">
              Antila Lifescience
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Analytics Dashboard</div>
          </button>
        )}
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Main navigation">
        {navGroups.map((grp) => (
          <div key={grp.label} className="space-y-1">
            {!collapsed && (
              <div className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {grp.label}
              </div>
            )}
            {grp.items.map((item) => {
              const Icon = item.icon;
              const disabled = Boolean(item.requiresData && !bundle);
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  disabled={disabled}
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-2.5'} gap-2 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0f6cbd]/12 text-[#0f6cbd] dark:bg-[#4ba3e3]/15 dark:text-[#4ba3e3]'
                      : disabled
                        ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Quiet bottom links: Home, Report, Help, Settings */}
      <div className="px-2.5 py-3 border-t border-slate-200/70 dark:border-slate-800/80 space-y-1 shrink-0">
        {quietItems.map((item) => {
          const Icon = item.icon;
          const disabled = Boolean(item.requiresData && !bundle);
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? item.label : undefined}
              disabled={disabled}
              onClick={() => {
                setActiveNav(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'px-2.5'} gap-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#0f6cbd]/12 text-[#0f6cbd] dark:bg-[#4ba3e3]/15 dark:text-[#4ba3e3]'
                  : disabled
                    ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
        {!collapsed && trackerDirty && (
          <button
            type="button"
            onClick={() => setActiveNav('tracker')}
            className="w-full text-left px-2.5 pt-1 text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-medium"
          >
            Save your Tracker file
          </button>
        )}
      </div>
    </div>
  );

  const showFilterBar = bundle && ['overview', 'region', 'product', 'stockist', 'issues'].includes(activeNav);

  const breadcrumbs = useMemo(() => {
    const trail: Array<{ label: string; onClick?: () => void }> = [];
    if (activeNav === 'upload') return trail;
    trail.push({ label: 'Home', onClick: () => setActiveNav('upload') });
    if (activeNav === 'product360') {
      trail.push({ label: 'Product', onClick: () => setActiveNav('product') });
      trail.push({ label: selectedProduct360 || 'Product 360' });
    } else if (activeNav === 'region360') {
      trail.push({ label: 'Region', onClick: () => setActiveNav('region') });
      trail.push({ label: selectedRegion360 || 'Region 360' });
    } else {
      trail.push({ label: NAV_LABELS[activeNav] });
    }
    return trail;
  }, [activeNav, selectedProduct360, selectedRegion360]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="min-h-screen flex text-slate-900 dark:text-slate-100 ambient-bg"
        data-state={processing ? 'loading' : bundle ? 'ready' : 'empty'}
      >
        {/* Desktop Collapsible Frosted Sidebar */}
        <aside
          className={`hidden lg:flex shrink-0 flex-col border-r border-slate-200/70 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/60 backdrop-blur-xl sticky top-0 h-screen transition-all duration-200 ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          {renderSidebarContent(sidebarCollapsed)}
        </aside>

        {/* Mobile Sidebar Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
            <aside className="relative w-64 max-w-[85vw] bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-r border-slate-200 dark:border-slate-800 h-full z-10">
              {renderSidebarContent(false)}
            </aside>
          </div>
        )}

        {/* Main content area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top bar */}
          <header className="h-14 sticky top-0 z-30 border-b border-slate-200/70 dark:border-slate-800/80 bg-white/75 dark:bg-slate-950/65 backdrop-blur-xl px-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                {breadcrumbs.length > 0 ? (
                  breadcrumbs.map((bc, idx) => (
                    <span key={`${bc.label}-${idx}`} className="inline-flex items-center gap-1.5 truncate">
                      {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                      {bc.onClick ? (
                        <button type="button" onClick={bc.onClick} className="hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]">
                          {bc.label}
                        </button>
                      ) : (
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{bc.label}</span>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {bundle ? `${bundle.cleaning.fileName} · ${bundle.cleaning.fyLabel}` : 'Antila Lifescience Analytics Dashboard'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {bundle && (
                <button
                  type="button"
                  onClick={() => setActiveNav('search')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/60 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" /> Search · Ctrl+K
                </button>
              )}
              {bundle && (
                <button
                  type="button"
                  onClick={() => {
                    const blob = buildMonthlyPmtPdfBlob(bundle, tracker);
                    setEmailDraft({
                      subject: `Antila Lifescience Summary — ${bundle.cleaning.fyLabel} (${bundle.cleaning.dateMax})`,
                      body: `Please find attached the latest performance summary for ${bundle.cleaning.dateMin} to ${bundle.cleaning.dateMax}.`,
                      attachment: {
                        filename: `Antila_Summary_${bundle.cleaning.dateMax}.pdf`,
                        contentType: 'application/pdf',
                        blob,
                      },
                    });
                  }}
                  aria-label="Send report via Gmail"
                  className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  <Mail className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </header>

          {/* Sticky Global Filters Bar with Removable Chips */}
          {showFilterBar && (
            <div className="sticky top-14 z-20 border-b border-slate-200/70 dark:border-slate-800/80 bg-white/75 dark:bg-slate-950/65 backdrop-blur-xl px-4 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="inline-flex items-center gap-1">
                  <select
                    value={filters.period}
                    onChange={(e) => applyFilterRecompute({ ...filters, period: e.target.value })}
                    aria-label="Filter by period"
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[140px]"
                  >
                    <option value="ALL">All periods</option>
                    {bundle.filterOptions.periods.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                  <HelpTip termKey="month_to_date" />
                </div>
                <select
                  value={filters.region}
                  onChange={(e) => applyFilterRecompute({ ...filters, region: e.target.value })}
                  aria-label="Filter by region"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[150px]"
                >
                  <option value="ALL">All regions</option>
                  {bundle.filterOptions.regions.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <select
                  value={filters.stockist}
                  onChange={(e) => applyFilterRecompute({ ...filters, stockist: e.target.value })}
                  aria-label="Filter by stockist"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[170px]"
                >
                  <option value="ALL">All stockists</option>
                  {bundle.filterOptions.stockists.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={filters.product}
                  onChange={(e) => applyFilterRecompute({ ...filters, product: e.target.value })}
                  aria-label="Filter by product"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[180px]"
                >
                  <option value="ALL">All products</option>
                  {bundle.filterOptions.products.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={filters.pack}
                  onChange={(e) => applyFilterRecompute({ ...filters, pack: e.target.value })}
                  aria-label="Filter by pack"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[150px]"
                >
                  <option value="ALL">All packs</option>
                  {bundle.filterOptions.packs.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={filters.lineType}
                  onChange={(e) => applyFilterRecompute({ ...filters, lineType: e.target.value })}
                  aria-label="Filter by line type"
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 max-w-[130px]"
                >
                  <option value="ALL">All line types</option>
                  {bundle.filterOptions.lineTypes.map((lt) => (
                    <option key={lt} value={lt}>{lt}</option>
                  ))}
                </select>
                {activeFilterChips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => applyFilterRecompute(EMPTY_FILTERS)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[#0f6cbd] dark:text-[#4ba3e3] hover:bg-[#0f6cbd]/10 font-medium"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                )}
                {processing && <span className="text-slate-500 ml-auto text-xs">Updating...</span>}
              </div>

              {activeFilterChips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {activeFilterChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => applyFilterRecompute({ ...filters, [chip.key]: 'ALL' })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0f6cbd]/10 text-[#0f6cbd] dark:bg-[#4ba3e3]/15 dark:text-[#4ba3e3] font-medium hover:bg-[#0f6cbd]/20"
                    >
                      <span>{chip.label}: {chip.value}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Transient status notice */}
          {tabSwitchNotice && (
            <div className="px-4 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/40 border-b border-emerald-200/80 dark:border-emerald-900/60 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-200">
              <span>{tabSwitchNotice}</span>
              <button type="button" onClick={() => setTabSwitchNotice(null)} aria-label="Dismiss notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active View Content with smooth transitions */}
          <main className="flex-1 p-4 sm:p-6 overflow-x-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeNav}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {activeNav === 'upload' && (
                  <WelcomeView
                    bundle={bundle}
                    processing={processing}
                    progressPct={progressPct}
                    error={uploadError}
                    roleMap={roleMap}
                    onUploadSales={handleUploadSales}
                    onUploadTracker={handleUploadTracker}
                    onResolveUnknownRoles={handleConfirmUnknownRoles}
                    onNavigate={(nav) => setActiveNav(nav)}
                  />
                )}

                {activeNav === 'overview' && bundle && (
                  <OverviewView
                    bundle={bundle}
                    theme={theme}
                    forecastTargetInr={thresholds.forecastTargetInr}
                    onCrossFilter={(patch) => applyFilterRecompute({ ...filters, ...patch })}
                    onOpenProduct360={(sku) => {
                      setSelectedProduct360(sku);
                      setActiveNav('product360');
                    }}
                    onUpdateTarget={(val) => handleUpdateThresholds({ ...thresholds, forecastTargetInr: val })}
                  />
                )}

                {activeNav === 'region' && bundle && (
                  <RegionView
                    bundle={bundle}
                    theme={theme}
                    onSaveCoords={handleSaveRegionCoords}
                    onOpenRegion360={(reg) => {
                      setSelectedRegion360(reg);
                      setActiveNav('region360');
                    }}
                  />
                )}

                {activeNav === 'product' && bundle && (
                  <ProductView
                    bundle={bundle}
                    theme={theme}
                    onOpenProduct360={(sku) => {
                      setSelectedProduct360(sku);
                      setActiveNav('product360');
                    }}
                  />
                )}

                {activeNav === 'stockist' && bundle && (
                  <StockistView bundle={bundle} theme={theme} />
                )}

                {activeNav === 'product360' && bundle && (
                  <Entity360View
                    entityType="product"
                    entityName={selectedProduct360 || bundle.products[0]?.sku || ''}
                    bundle={bundle}
                    strategies={tracker.strategies}
                    theme={theme}
                    onChangeEntity={setSelectedProduct360}
                    onBack={() => setActiveNav('product')}
                    onBuildStrategyForIssue={(id, title, sku, region) => {
                      setStrategySeed({
                        source: 'issue',
                        sourceId: id,
                        question: title,
                        scopeType: sku ? 'product' : region ? 'region' : 'company',
                        scopeValue: sku || region || '',
                      });
                      setActiveNav('strategy');
                    }}
                  />
                )}

                {activeNav === 'region360' && bundle && (
                  <Entity360View
                    entityType="region"
                    entityName={selectedRegion360 || bundle.regions[0]?.region || ''}
                    bundle={bundle}
                    strategies={tracker.strategies}
                    theme={theme}
                    onChangeEntity={setSelectedRegion360}
                    onBack={() => setActiveNav('region')}
                    onBuildStrategyForIssue={(id, title, sku, region) => {
                      setStrategySeed({
                        source: 'issue',
                        sourceId: id,
                        question: title,
                        scopeType: sku ? 'product' : region ? 'region' : 'company',
                        scopeValue: sku || region || '',
                      });
                      setActiveNav('strategy');
                    }}
                  />
                )}

                {activeNav === 'issues' && bundle && (
                  <IssueCentreView
                    bundle={bundle}
                    thresholds={thresholds}
                    theme={theme}
                    onUpdateThresholds={handleUpdateThresholds}
                    onBuildStrategyIssue={openStrategyForIssue}
                    onBuildStrategyWs={openStrategyForWs}
                    onEmailDraft={setEmailDraft}
                  />
                )}

                {activeNav === 'discrepancies' && bundle && (
                  <DiscrepancyView bundle={bundle} />
                )}

                {activeNav === 'search' && bundle && (
                  <GlobalSearchView
                    bundle={bundle}
                    theme={theme}
                    tokenUsage={tokenUsage}
                    savedPlans={tracker.savedQueryPlans}
                    onRecordTokens={recordTokens}
                    onSavePlan={(plan: SavedQueryPlan) => {
                      const next = { ...tracker, savedQueryPlans: [plan, ...tracker.savedQueryPlans] };
                      persistTracker(next, true);
                    }}
                    onDeletePlan={(id) => {
                      const next = { ...tracker, savedQueryPlans: tracker.savedQueryPlans.filter((p) => p.id !== id) };
                      persistTracker(next, true);
                    }}
                  />
                )}

                {activeNav === 'strategy' && bundle && (
                  <StrategyBuilderView
                    bundle={bundle}
                    seed={strategySeed}
                    strategies={tracker.strategies}
                    tokenUsage={tokenUsage}
                    onRecordTokens={recordTokens}
                    onSaveStrategy={handleSaveStrategy}
                    onEmailDraft={setEmailDraft}
                    onClearSeed={() => setStrategySeed(null)}
                  />
                )}

                {activeNav === 'tracker' && (
                  <StrategyTrackerView
                    tracker={tracker}
                    trackerDirty={trackerDirty}
                    onImportTracker={handleUploadTracker}
                    onMarkExported={() => setTrackerDirty(false)}
                    onUpdateStrategy={handleUpdateStrategy}
                  />
                )}

                {activeNav === 'report' && bundle && (
                  <ReportView
                    bundle={bundle}
                    tracker={tracker}
                    theme={theme}
                    targetInr={thresholds.forecastTargetInr}
                    onEmailDraft={setEmailDraft}
                  />
                )}

                {activeNav === 'help' && <HelpView />}

                {activeNav === 'settings' && (
                  <SettingsView
                    bundle={bundle}
                    tracker={tracker}
                    theme={theme}
                    thresholds={thresholds}
                    tokenUsage={tokenUsage}
                    roleMap={roleMap}
                    checkRoleMap={checkRoleMap}
                    hasRawFileInMemory={Boolean(rawFileRef.current)}
                    onUpdateRoleMap={(rm, cm) => {
                      setRoleMap(rm);
                      setCheckRoleMap(cm);
                    }}
                    onReprocessWithRoles={() => {
                      if (rawFileRef.current) {
                        processSalesFile(rawFileRef.current.bytes, rawFileRef.current.name, rawFileRef.current.hash, roleMap, checkRoleMap, true, true);
                      }
                    }}
                    onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                    onUpdateThresholds={handleUpdateThresholds}
                    onOpenReport={() => setActiveNav('report')}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        <EmailModal draft={emailDraft} onClose={() => setEmailDraft(null)} />
      </div>
    </MotionConfig>
  );
}
