export type ThemeMode = 'light' | 'dark';

export type LineTypeRole = 'sale' | 'free-only' | 'gift' | 'return' | 'sample' | 'ignore';

export type NavSection =
  | 'upload'
  | 'search'
  | 'overview'
  | 'region'
  | 'product'
  | 'stockist'
  | 'product360'
  | 'region360'
  | 'issues'
  | 'discrepancies'
  | 'strategy'
  | 'tracker'
  | 'report'
  | 'help'
  | 'settings';

export interface GlobalFilters {
  period: string; // 'ALL' | 'YYYY-MM' | 'Q1' | 'Q2' | 'Q3' | 'Q4'
  region: string; // 'ALL' | region
  stockist: string; // 'ALL' | stockist
  product: string; // 'ALL' | product
  pack: string; // 'ALL' | pack
  lineType: string; // 'ALL' | line type
}

export interface ThresholdSettings {
  formulaToleranceInr: number;
  fallingSalesPct: number;
  marginErosionPts: number;
  schemeRatioAlertPct: number;
  schemeInequalityPts: number;
  rateVariationPct: number;
  lapsedDays: number;
  atRiskDays: number;
  narrowReachPct: number;
  concentrationPct: number;
  monthEndSpikeSharePct: number;
  whiteSpaceMinStockists: number;
  whiteSpaceMinSharePct: number;
  whiteSpaceConversionPct: number;
  highMarginCutoffPct: number;
  slowSkuBottomPct: number;
  forecastTargetInr: number;
  monthlyTokenLimit: number;
}

export const DEFAULT_THRESHOLDS: ThresholdSettings = {
  formulaToleranceInr: 1.0,
  fallingSalesPct: 20,
  marginErosionPts: 5,
  schemeRatioAlertPct: 15,
  schemeInequalityPts: 8,
  rateVariationPct: 5,
  lapsedDays: 60,
  atRiskDays: 35,
  narrowReachPct: 20,
  concentrationPct: 40,
  monthEndSpikeSharePct: 45,
  whiteSpaceMinStockists: 2,
  whiteSpaceMinSharePct: 25,
  whiteSpaceConversionPct: 30,
  highMarginCutoffPct: 35,
  slowSkuBottomPct: 25,
  forecastTargetInr: 0,
  monthlyTokenLimit: 250000,
};

export interface RegionCoord {
  region: string;
  lat: number | null;
  lng: number | null;
  source: 'builtin' | 'custom' | 'unmapped';
}

export interface CleaningSummary {
  fileName: string;
  fileHash: string;
  settingsHash: string;
  headerRowExcel: number;
  rawRows: number;
  antilaRemoved: number;
  cleanRows: number;
  missingColumns: string[];
  extraColumns: string[];
  dateMin: string;
  dateMax: string;
  todayDate: string;
  fyLabel: string;
  completeMonths: string[];
  mtdMonth: string | null;
  mtdDaysElapsed: number;
  mtdDaysInMonth: number;
  lineTypesFound: Array<{ value: string; count: number; defaultRole: LineTypeRole }>;
  dataChecksFound: Array<{ value: string; count: number; defaultRole: LineTypeRole }>;
  formulaMismatchCount: number;
  processingMs: number;
  stages: Array<{ name: string; ms: number }>;
}

export interface KpiSummary {
  netSales: number;
  billedValue: number;
  gstAmount: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
  paidQty: number;
  freeQty: number;
  schemeRatioPct: number;
  schemeCost: number;
  earningPerUnit: number;
  bills: number;
  avgBillValue: number;
  linesPerBill: number;
  activeStockists: number;
  newStockists: number;
  repeatRatePct: number;
  activeSkus: number;
  deltas: Record<string, number | null>;
  deltaLabel: string;
  sparklines: Record<string, number[]>;
}

export interface MonthlyRow {
  month: string;
  label: string;
  quarter: string;
  isMtd: boolean;
  days: number;
  daysInMonth: number;
  sales: number;
  dailySales: number;
  grossProfit: number;
  dailyProfit: number;
  cogs: number;
  gst: number;
  billed: number;
  qty: number;
  freeQty: number;
  schemeCost: number;
  schemeRatioPct: number;
  marginPct: number;
  bills: number;
  stockists: number;
  skus: number;
}

export interface ForecastResult {
  status: 'insufficient' | 'run_rate' | 'wma' | 'backtest';
  label: string;
  reason: string;
  model: string;
  completeMonthsCount: number;
  wapePct: number | null;
  confidence: 'Low' | 'Medium' | 'High' | 'Not a forecast';
  seasonalityNote: string;
  nextMonthPoint: number | null;
  nextMonthLow: number | null;
  nextMonthHigh: number | null;
  quarterPoint: number | null;
  yearEndPoint: number | null;
  yearEndLow: number | null;
  yearEndHigh: number | null;
  monthlySeries: Array<{
    month: string;
    actual: number | null;
    forecast: number | null;
    low: number | null;
    high: number | null;
  }>;
  modelScores: Array<{ model: string; wapePct: number }>;
  targetProbabilityPct: number | null;
  targetValue: number | null;
}

export interface RegionSummary {
  region: string;
  sales: number;
  grossProfit: number;
  marginPct: number;
  qty: number;
  freeQty: number;
  schemeRatioPct: number;
  schemeCost: number;
  bills: number;
  stockists: number;
  skuCount: number;
  growthPct: number | null;
  contributionPct: number;
  lat: number | null;
  lng: number | null;
}

export interface ProductSummary {
  sku: string;
  product: string;
  pack: string;
  sales: number;
  grossProfit: number;
  marginPct: number;
  qty: number;
  freeQty: number;
  schemeRatioPct: number;
  schemeCost: number;
  earningPerUnit: number;
  avgPts: number;
  avgPurchaseRate: number;
  stockistReach: number;
  regionCount: number;
  bills: number;
  batches: number;
  abcClass: 'A' | 'B' | 'C';
  xyzClass: 'X' | 'Y' | 'Z';
  cv: number | null;
  growthPct: number | null;
  contributionPct: number;
  quadrant: string;
}

export interface StockistSummary {
  stockist: string;
  code: string;
  region: string;
  sales: number;
  grossProfit: number;
  marginPct: number;
  qty: number;
  freeQty: number;
  schemeRatioPct: number;
  bills: number;
  avgBillValue: number;
  skuWidth: number;
  daysSinceLast: number;
  firstOrderDate: string;
  lastOrderDate: string;
  avgIntervalDays: number | null;
  recencyScore: number;
  frequencyScore: number;
  monetaryScore: number;
  rfmSegment: string;
  reorderProb30d: number | null;
  churnRisk: 'Low' | 'Medium' | 'High' | 'Insufficient data';
  contributionPct: number;
}

export interface BoughtTogetherPair {
  skuA: string;
  skuB: string;
  billsTogether: number;
  supportPct: number;
  confidenceAB: number;
  confidenceBA: number;
  lift: number;
}

export interface IssueItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  severity: 'High' | 'Medium' | 'Low';
  confidence: 'High' | 'Medium' | 'Low';
  priorityScore: number;
  inrAtStake: number;
  formulaText: string;
  region: string | null;
  sku: string | null;
  stockist: string | null;
  evidenceHeaders: string[];
  evidenceRows: Array<Array<string | number | null>>;
  hypotheses: Array<{ cause: string; fieldCheck: string }>;
  chartData: { labels: string[]; values: number[]; label: string; unit?: string } | null;
  trackerStatus?: 'New' | 'Persisting' | 'Resolved' | 'Recurred';
}

export interface WhiteSpaceOpportunity {
  id: string;
  region: string;
  sku: string;
  product: string;
  pack: string;
  activeStockistsInRegion: number;
  buyingStockists: number;
  lapsedStockists: number;
  neverBoughtStockists: number;
  adoptionPct: number;
  medianPaidQty: number;
  medianPts: number;
  medianMarginPct: number;
  potentialValue: number;
  potentialProfit: number;
  missingStockists: Array<{
    stockist: string;
    status: 'Never bought' | 'Lapsed';
    similarityPct: number;
    expectedValue: number;
    expectedProfit: number;
    lastBought: string | null;
  }>;
}

export interface DiscrepancyEntry {
  id: string;
  rule: string;
  severity: 'High' | 'Medium' | 'Low';
  entityKey: string;
  summary: string;
  affectedRows: number;
  excelRows: number[];
  conflictColumns: string[];
  valueRange: string;
}

export interface DiscrepancyInspection {
  entry: DiscrepancyEntry;
  headers: string[];
  rows: Array<{
    excelRow: number;
    cells: Array<string | number | null>;
    conflictCols: string[];
    groupTag: string;
  }>;
}

export interface DashboardBundle {
  cleaning: CleaningSummary;
  filterOptions: {
    periods: Array<{ value: string; label: string }>;
    regions: string[];
    stockists: string[];
    products: string[];
    packs: string[];
    lineTypes: string[];
  };
  kpis: KpiSummary;
  monthly: MonthlyRow[];
  quarterly: MonthlyRow[];
  profitWaterfall: Array<{ name: string; value: number; kind: 'start' | 'add' | 'sub' | 'total' }>;
  topSkus: ProductSummary[];
  bottomSkus: ProductSummary[];
  topStockists: StockistSummary[];
  forecast: ForecastResult;
  regions: RegionSummary[];
  regionSkuHeatmap: { regions: string[]; skus: string[]; matrix: Array<[number, number, number]> };
  products: ProductSummary[];
  batches: Array<{ batch: string; sku: string; qty: number; freeQty: number; sales: number; bills: number; firstDate: string; lastDate: string }>;
  packs: Array<{ pack: string; skuCount: number; qty: number; sales: number; grossProfit: number; marginPct: number }>;
  stockists: StockistSummary[];
  boughtTogether: BoughtTogetherPair[];
  issues: IssueItem[];
  issueCounts: { total: number; high: number; medium: number; low: number; byCategory: Record<string, number> };
  whiteSpace: {
    summary: { totalOpportunities: number; totalPotentialValue: number; totalPotentialProfit: number };
    opportunities: WhiteSpaceOpportunity[];
    heatmap: { stockists: string[]; skus: string[]; regions: string[]; cells: Array<[number, number, number, string]> };
    regionsWithData: string[];
  };
  discrepancies: {
    skippedGiftRows: number;
    totalEntries: number;
    byRule: Record<string, number>;
    entries: DiscrepancyEntry[];
  };
  regionCoords: RegionCoord[];
  tokenDefaults: { usedThisMonth: number };
  timings: Record<string, number>;
}

export interface SchemeComparison {
  sku: string;
  baseQty: number;
  pts: number;
  purchaseRate: number;
  currentFreeRatio: number;
  proposedFreeRatio: number;
  current: {
    paidQty: number;
    freeQty: number;
    sales: number;
    schemeCost: number;
    cogs: number;
    grossProfit: number;
    marginPct: number;
  };
  proposed: {
    paidQty: number;
    freeQty: number;
    sales: number;
    schemeCost: number;
    cogs: number;
    grossProfit: number;
    marginPct: number;
  };
  breakEvenQty: number | null;
  breakEvenVolumeLiftPct: number | null;
  error: string | null;
}

export interface StrategyActionStep {
  step: number;
  owner: string;
  stockist: string;
  sku: string;
  offer_and_qty: string;
  what_to_say: string;
  deadline: string;
}

export interface StrategyOutputJson {
  headline_two_lines: string;
  what_data_shows: string[];
  evidence_refs: string[];
  likely_reason: string;
  field_checks: string[];
  alternatives_rejected: Array<{ option: string; why_rejected: string }>;
  action_plan: StrategyActionStep[];
  scheme_proposal: {
    sku: string;
    current_free_ratio: number;
    proposed_free_ratio: number;
    base_qty: number;
    proposed_pts: number | null;
    rationale: string;
  } | null;
  expected_result_notes: {
    low_assumption: string;
    expected_assumption: string;
    high_assumption: string;
  };
  kpi_target: string;
  weekly_check: string;
  stop_or_change_rule: string;
  risks: string[];
  demand_elasticity_note: string;
  compliance_note: string;
}

export interface SavedStrategyRecord {
  key: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  source: 'ask' | 'issue' | 'whitespace';
  sourceId: string | null;
  question: string;
  objective: 'gross_profit' | 'sales' | 'qty' | 'reach';
  minMarginPct: number;
  scopeType: 'company' | 'region' | 'product' | 'stockist';
  scopeValue: string;
  timeFrame: string;
  dataHash: string;
  fyLabel: string;
  model: string;
  tokensUsed: number;
  output: StrategyOutputJson;
  schemeComparison: SchemeComparison | null;
  expectedProjection: { low: number; expected: number; high: number; unit: string } | null;
  qualityCheck: { passed: boolean; failures: string[] };
  approved: boolean;
  owner: string;
  status: 'Draft' | 'Approved' | 'On track' | 'Achieved' | 'Behind' | 'Failed' | 'Too early';
  notes: string;
  baseline: { sales: number; grossProfit: number; marginPct: number; qty: number; stockists: number; month: string };
  targetMetric: string;
  monthlySnapshots: Array<{ month: string; sales: number; grossProfit: number; marginPct: number; qty: number; status: string }>;
  versions: Array<{ savedAt: string; dataHash: string; output: StrategyOutputJson }>;
  followUps: Array<{ role: 'user' | 'assistant'; text: string; tokens?: number; createdAt: string }>;
}

export interface SavedQueryPlan {
  id: string;
  query: string;
  understoodAs: string;
  plan: Record<string, any>;
  source: 'Direct' | 'AI';
  createdAt: string;
  tokensUsed: number;
}

export interface TrackerFile {
  version: 1;
  exportedAt: string;
  currentFy: string;
  strategies: SavedStrategyRecord[];
  savedQueryPlans: SavedQueryPlan[];
  issueHistory: Array<{
    issueId: string;
    month: string;
    status: 'New' | 'Persisting' | 'Resolved' | 'Recurred';
    severity: string;
    inrAtStake: number;
    title: string;
  }>;
  monthlyScorecards: Array<{
    fy: string;
    month: string;
    dataHash: string;
    netSales: number;
    grossProfit: number;
    marginPct: number;
    openIssues: number;
    strategiesApproved: number;
    strategiesAchieved: number;
  }>;
  archivedFys: Array<{ fy: string; closedAt: string; openStrategiesCount: number }>;
  aiTokenUsage: Record<string, number>; // 'YYYY-MM' -> tokens
}

export interface SearchResultPayload {
  query: string;
  source: 'Direct' | 'AI';
  understoodAs: string;
  rulesUsed: string[];
  clarifyingQuestion: string | null;
  answerText: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
  totalRows: number;
  othersSummary: Record<string, number> | null;
  chartHint: { type: 'bar' | 'line' | 'pie'; xCol: number; yCol: number; title: string } | null;
  queryPlan: Record<string, any>;
  tokensUsed: number;
  cached: boolean;
  truncated?: boolean;
  unverifiedNumbers?: string[];
  error?: string;
}

export interface TokenUsageState {
  monthKey: string;
  used: number;
  limit: number;
  lastRequest: number;
}
