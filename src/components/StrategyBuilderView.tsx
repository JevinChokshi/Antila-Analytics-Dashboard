import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Mail, RefreshCw, Send, Sparkles } from 'lucide-react';
import type {
  DashboardBundle,
  SavedStrategyRecord,
  TokenUsageState,
} from '../types/pharma';
import { runAiStrategy, runStrategyFollowUp } from '../utils/aiRelay';
import { exportStrategyPdf } from '../utils/exports';
import { formatINR, formatNumber, formatPct, shortKeyHash } from '../utils/format';
import type { EmailDraftPayload } from './EmailModal';

export interface StrategySeed {
  source: 'ask' | 'issue' | 'whitespace';
  sourceId: string | null;
  question: string;
  scopeType: 'company' | 'region' | 'product' | 'stockist';
  scopeValue: string;
}

interface StrategyBuilderViewProps {
  bundle: DashboardBundle;
  seed: StrategySeed | null;
  strategies: SavedStrategyRecord[];
  tokenUsage: TokenUsageState;
  onRecordTokens: (tokens: number) => void;
  onSaveStrategy: (rec: SavedStrategyRecord) => void;
  onEmailDraft: (draft: EmailDraftPayload) => void;
  onClearSeed: () => void;
}

export function StrategyBuilderView({
  bundle,
  seed,
  strategies,
  tokenUsage,
  onRecordTokens,
  onSaveStrategy,
  onEmailDraft,
  onClearSeed,
}: StrategyBuilderViewProps) {
  const [question, setQuestion] = useState(seed?.question || '');
  const [objective, setObjective] = useState<'gross_profit' | 'sales' | 'qty' | 'reach'>('gross_profit');
  const [minMarginPct, setMinMarginPct] = useState(20);
  const [scopeType, setScopeType] = useState<'company' | 'region' | 'product' | 'stockist'>(seed?.scopeType || 'company');
  const [scopeValue, setScopeValue] = useState(seed?.scopeValue || '');
  const [timeFrame, setTimeFrame] = useState('Next 60 days');
  const [deepAnalysis, setDeepAnalysis] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<SavedStrategyRecord | null>(null);
  const [reusedNotice, setReusedNotice] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [sendingFollowUp, setSendingFollowUp] = useState(false);

  // Sync seed when opened from Issue Centre / White Space
  const effectiveSource = seed?.source || 'ask';
  const effectiveSourceId = seed?.sourceId || null;

  const keyForCurrent = useMemo(
    () =>
      `STR-${shortKeyHash(
        `${effectiveSourceId || question.trim().toLowerCase()}|${objective}|${minMarginPct}|${scopeType}|${scopeValue}|${timeFrame}`,
      )}`,
    [effectiveSourceId, question, objective, minMarginPct, scopeType, scopeValue, timeFrame],
  );

  // Sync local question when new seed arrives
  const [lastSeedId, setLastSeedId] = useState<string | null>(null);
  if (seed && seed.sourceId !== lastSeedId) {
    setLastSeedId(seed.sourceId);
    setQuestion(seed.question);
    setScopeType(seed.scopeType);
    setScopeValue(seed.scopeValue);
    // Check if strategy already exists for this key (reuse without tokens)
    const exactKey = `STR-${shortKeyHash(
      `${seed.sourceId || seed.question.trim().toLowerCase()}|${objective}|${minMarginPct}|${seed.scopeType}|${seed.scopeValue}|${timeFrame}`,
    )}`;
    const existing = strategies.find((s) => s.key === exactKey || (seed.sourceId && s.sourceId === seed.sourceId));
    if (existing) {
      setActive(existing);
      setReusedNotice(
        existing.dataHash === bundle.cleaning.fileHash
          ? `Saved strategy, ${existing.createdAt.slice(0, 10)}.`
          : `Data has changed since ${existing.createdAt.slice(0, 10)}. Showing saved version — click Regenerate to refresh.`,
      );
    }
  }

  const handleGenerate = async (forceRegen = false) => {
    const q = question.trim();
    if (!q) {
      setError('Enter a strategy question or open an issue from Issue Centre.');
      return;
    }
    setError(null);
    setReusedNotice(null);

    if (!forceRegen) {
      const existing = strategies.find((s) => s.key === keyForCurrent);
      if (existing) {
        setActive(existing);
        setReusedNotice(
          existing.dataHash === bundle.cleaning.fileHash
            ? `Saved strategy, ${existing.createdAt.slice(0, 10)}.`
            : `Data has changed since ${existing.createdAt.slice(0, 10)}. Click Regenerate to refresh.`,
        );
        return;
      }
    }

    setGenerating(true);
    try {
      const res = await runAiStrategy({
        question: q,
        issueId: effectiveSource === 'issue' ? effectiveSourceId : null,
        whiteSpaceId: effectiveSource === 'whitespace' ? effectiveSourceId : null,
        objective,
        minMarginPct,
        scopeType,
        scopeValue,
        timeFrame,
        deepAnalysis,
        bundle,
        tokenLimitRemaining: Math.max(0, tokenUsage.limit - tokenUsage.used),
      });

      const existingSameKey = strategies.find((s) => s.key === keyForCurrent);
      const now = new Date().toISOString();
      const record: SavedStrategyRecord = {
        key: keyForCurrent,
        id: existingSameKey?.id || keyForCurrent,
        createdAt: existingSameKey?.createdAt || now,
        updatedAt: now,
        source: effectiveSource,
        sourceId: effectiveSourceId,
        question: q,
        objective,
        minMarginPct,
        scopeType,
        scopeValue,
        timeFrame,
        dataHash: bundle.cleaning.fileHash,
        fyLabel: bundle.cleaning.fyLabel,
        model: res.model,
        tokensUsed: res.tokensUsed,
        output: res.output,
        schemeComparison: res.schemeComparison,
        expectedProjection: res.expectedProjection,
        qualityCheck: res.qualityCheck,
        approved: existingSameKey?.approved || false,
        owner: existingSameKey?.owner || 'PMT',
        status: existingSameKey?.approved ? existingSameKey.status : 'Draft',
        notes: existingSameKey?.notes || '',
        baseline: res.baseline,
        targetMetric: res.output.kpi_target,
        monthlySnapshots: existingSameKey?.monthlySnapshots || [],
        versions: existingSameKey
          ? [...existingSameKey.versions, { savedAt: existingSameKey.updatedAt, dataHash: existingSameKey.dataHash, output: existingSameKey.output }]
          : [],
        followUps: existingSameKey?.followUps || [],
      };
      setActive(record);
      onSaveStrategy(record);
      onRecordTokens(res.tokensUsed);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate strategy.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = () => {
    if (!active) return;
    const updated: SavedStrategyRecord = {
      ...active,
      approved: true,
      status: active.status === 'Draft' ? 'Approved' : active.status,
      updatedAt: new Date().toISOString(),
    };
    setActive(updated);
    onSaveStrategy(updated);
  };

  const handleFollowUp = async () => {
    if (!active || !followUpText.trim()) return;
    setSendingFollowUp(true);
    try {
      const res = await runStrategyFollowUp({
        strategy: active,
        instruction: followUpText.trim(),
        tokenLimitRemaining: Math.max(0, tokenUsage.limit - tokenUsage.used),
      });
      onRecordTokens(res.tokensUsed);
      const updated: SavedStrategyRecord = {
        ...active,
        followUps: [
          ...active.followUps,
          { role: 'user', text: followUpText.trim(), createdAt: new Date().toISOString() },
          { role: 'assistant', text: res.text, tokens: res.tokensUsed, createdAt: new Date().toISOString() },
        ],
        updatedAt: new Date().toISOString(),
      };
      setActive(updated);
      onSaveStrategy(updated);
      setFollowUpText('');
    } catch (err: any) {
      setError(err?.message || 'Follow-up failed.');
    } finally {
      setSendingFollowUp(false);
    }
  };

  const dataChanged = active && active.dataHash !== bundle.cleaning.fileHash;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Strategy Builder
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Build one focused commercial plan with clear actions, owners, scheme economics, and break-even checks.
          </p>
        </div>
        {seed && (
          <button
            type="button"
            onClick={() => {
              onClearSeed();
              setLastSeedId(null);
              setQuestion('');
              setScopeType('company');
              setScopeValue('');
            }}
            className="text-xs text-[#0f6cbd] dark:text-[#4ba3e3] hover:underline"
          >
            Clear linked {seed.source} ({seed.sourceId})
          </button>
        )}
      </div>

      {/* Input box + optional controls */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-5 space-y-4">
        {seed && (
          <div className="text-xs text-[#0f6cbd] dark:text-[#4ba3e3] font-medium">
            Linked to {seed.source === 'issue' ? 'Issue' : 'White Space'} {seed.sourceId} — strategy stays strictly focused on this item.
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Ask a PMT strategy question in normal language
          </label>
          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="For example: How do I grow MUPSIN in Delhi without losing margin?"
            className="w-full px-3.5 py-2.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0f6cbd]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Objective</label>
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
            >
              <option value="gross_profit">Maximise gross profit</option>
              <option value="sales">Maximise sales value</option>
              <option value="qty">Maximise quantity</option>
              <option value="reach">Maximise stockist reach</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Min margin %</label>
            <input
              type="number"
              value={minMarginPct}
              onChange={(e) => setMinMarginPct(Number(e.target.value) || 0)}
              className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Scope</label>
            <select
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
            >
              <option value="company">Company</option>
              <option value="region">Region</option>
              <option value="product">Product / SKU</option>
              <option value="stockist">Stockist</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-400 mb-1">Time frame</label>
            <select
              value={timeFrame}
              onChange={(e) => setTimeFrame(e.target.value)}
              className="w-full px-2.5 py-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
            >
              <option value="Next 30 days">Next 30 days</option>
              <option value="Next 60 days">Next 60 days</option>
              <option value="This quarter">This quarter</option>
              <option value="FY remainder">FY remainder</option>
            </select>
          </div>
        </div>

        {scopeType !== 'company' && (
          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
              Scope value ({scopeType})
            </label>
            <select
              value={scopeValue}
              onChange={(e) => setScopeValue(e.target.value)}
              className="w-full max-w-md px-2.5 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
            >
              <option value="">Select {scopeType}...</option>
              {(scopeType === 'region'
                ? bundle.regions.map((r) => r.region)
                : scopeType === 'product'
                  ? bundle.products.map((p) => p.sku)
                  : bundle.stockists.map((s) => s.stockist)
              ).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={deepAnalysis}
              onChange={(e) => setDeepAnalysis(e.target.checked)}
              className="rounded"
            />
            Deep analysis (more detailed review)
          </label>
          <div className="flex items-center gap-2">
            {active && (
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Regenerate
              </button>
            )}
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate(false)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-md bg-[#0f6cbd] hover:bg-[#115ea3] text-white disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {generating ? 'Building strategy...' : 'Generate Strategy'}
            </button>
          </div>
        </div>

        {reusedNotice && <p className="text-xs text-emerald-700 dark:text-emerald-400">{reusedNotice}</p>}
        {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
      </div>

      {/* Rendered Strategy Document */}
      {active && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono">{active.id}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{active.status}</span>
                <span aria-hidden="true">·</span>
                <span>Saved strategy, {active.createdAt.slice(0, 10)}</span>
                {dataChanged && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400 font-semibold">Data has changed</span>
                  </>
                )}
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                1. Answer in two lines
              </h2>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {active.output.headline_two_lines}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={handleApprove}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> {active.approved ? 'Approved in Tracker' : 'Approve to Tracker'}
              </button>
              <button
                type="button"
                onClick={() => exportStrategyPdf(active)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  onEmailDraft({
                    subject: `[PMT Strategy ${active.id}] ${active.question.slice(0, 60)}`,
                    body: `${active.output.headline_two_lines}\n\nAction Plan:\n${active.output.action_plan.map((a) => `${a.step}. [${a.owner}] ${a.stockist} | ${a.sku} | ${a.offer_and_qty} | Due: ${a.deadline}`).join('\n')}\n\nKPI Target: ${active.output.kpi_target}\nCompliance: ${active.output.compliance_note}`,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Mail className="w-3.5 h-3.5" /> Email
              </button>
            </div>
          </div>

          {!active.qualityCheck.passed && (
            <div className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              Quality check flags: {active.qualityCheck.failures.join(' · ')}
            </div>
          )}

          {/* Section 2 & 3 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">2. What the data shows</h3>
              <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                {(active.output.what_data_shows || []).map((w, i) => <li key={i}>{w}</li>)}
              </ul>
              {active.output.evidence_refs?.length > 0 && (
                <p className="text-[11px] text-slate-500 font-mono">
                  Evidence refs: {active.output.evidence_refs.join(', ')}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">3. Likely reason & field checks</h3>
              <p className="text-slate-700 dark:text-slate-300">{active.output.likely_reason}</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                {(active.output.field_checks || []).map((fc, i) => <li key={i}>{fc}</li>)}
              </ul>
              {active.output.demand_elasticity_note && (
                <p className="text-[11px] text-slate-500 italic">{active.output.demand_elasticity_note}</p>
              )}
            </div>
          </div>

          {/* Section 4: Action Plan Table */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">4. Action plan</h3>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#182334]">
                  <tr>
                    <th className="px-3 py-2 text-left">Step</th>
                    <th className="px-3 py-2 text-left">Owner</th>
                    <th className="px-3 py-2 text-left">Stockist(s)</th>
                    <th className="px-3 py-2 text-left">SKU</th>
                    <th className="px-3 py-2 text-left">Offer & Qty</th>
                    <th className="px-3 py-2 text-left">What to say</th>
                    <th className="px-3 py-2 text-left">Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {(active.output.action_plan || []).map((a) => (
                    <tr key={a.step} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-2 font-mono">{a.step}</td>
                      <td className="px-3 py-2 font-medium">{a.owner}</td>
                      <td className="px-3 py-2">{a.stockist}</td>
                      <td className="px-3 py-2">{a.sku}</td>
                      <td className="px-3 py-2 font-mono">{a.offer_and_qty}</td>
                      <td className="px-3 py-2 max-w-xs">{a.what_to_say}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{a.deadline}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 5: Python-computed Scheme Comparison */}
          {active.schemeComparison && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                5. Scheme Economics — {active.schemeComparison.sku}
              </h3>
              {active.schemeComparison.error ? (
                <p className="text-xs text-red-700 dark:text-red-400">{active.schemeComparison.error}</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-[#182334]">
                      <tr>
                        <th className="px-3 py-2 text-left">Metric</th>
                        <th className="px-3 py-2 text-right">Current ({(active.schemeComparison.currentFreeRatio * 100).toFixed(1)}% free)</th>
                        <th className="px-3 py-2 text-right">Proposed ({(active.schemeComparison.proposedFreeRatio * 100).toFixed(1)}% free)</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      <tr className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-1.5 font-sans">Paid / Free Qty</td><td className="px-3 py-1.5 text-right">{active.schemeComparison.current.paidQty} / {active.schemeComparison.current.freeQty}</td><td className="px-3 py-1.5 text-right">{active.schemeComparison.proposed.paidQty} / {active.schemeComparison.proposed.freeQty}</td></tr>
                      <tr className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-1.5 font-sans">Sales ex-GST</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.current.sales, false)}</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.proposed.sales, false)}</td></tr>
                      <tr className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-1.5 font-sans">Scheme Cost</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.current.schemeCost, false)}</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.proposed.schemeCost, false)}</td></tr>
                      <tr className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-1.5 font-sans">Gross Profit</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.current.grossProfit, false)}</td><td className="px-3 py-1.5 text-right">{formatINR(active.schemeComparison.proposed.grossProfit, false)}</td></tr>
                      <tr className="border-t border-slate-100 dark:border-slate-800"><td className="px-3 py-1.5 font-sans">Margin %</td><td className="px-3 py-1.5 text-right">{formatPct(active.schemeComparison.current.marginPct)}</td><td className="px-3 py-1.5 text-right">{formatPct(active.schemeComparison.proposed.marginPct)}</td></tr>
                      <tr className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#182334]/50"><td className="px-3 py-1.5 font-sans font-semibold">Break-even Paid Qty to hold profit</td><td colSpan={2} className="px-3 py-1.5 text-right font-semibold">{active.schemeComparison.breakEvenQty !== null ? `${formatNumber(active.schemeComparison.breakEvenQty, 1)} (+${active.schemeComparison.breakEvenVolumeLiftPct}% volume)` : 'Rejected'}</td></tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Section 6 & 7 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">6. Expected result (low / expected / high)</h3>
              {active.expectedProjection && (
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  {(['low', 'expected', 'high'] as const).map((tier) => (
                    <div key={tier} className="p-2.5 rounded bg-slate-50 dark:bg-[#182334]">
                      <div className="font-sans text-[11px] capitalize text-slate-500">{tier}</div>
                      <div className="text-sm font-semibold mt-0.5">
                        {active.expectedProjection!.unit === 'INR'
                          ? formatINR(active.expectedProjection![tier])
                          : `${formatNumber(active.expectedProjection![tier])} ${active.expectedProjection!.unit}`}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-slate-600 dark:text-slate-400">
                Assumptions: {active.output.expected_result_notes?.low_assumption} · {active.output.expected_result_notes?.expected_assumption} · {active.output.expected_result_notes?.high_assumption}
              </p>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold">7. KPI target, checks & risks</h3>
              <div><strong>KPI target:</strong> {active.output.kpi_target}</div>
              <div><strong>Weekly check:</strong> {active.output.weekly_check}</div>
              <div><strong>Stop / change rule:</strong> {active.output.stop_or_change_rule}</div>
              <div><strong>Risks:</strong> {(active.output.risks || []).join(' · ')}</div>
            </div>
          </div>

          {active.output.alternatives_rejected?.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <h3 className="font-semibold mb-1.5">Why other levers were not chosen</h3>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                {active.output.alternatives_rejected.map((ar, i) => (
                  <li key={i}><strong>{ar.option}:</strong> {ar.why_rejected}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Mandatory Compliance Notice */}
          <div className="rounded-md border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            Compliance notice: {active.output.compliance_note}
          </div>

          {/* Follow-up refinement chat */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold">Refine this strategy</h3>
            {active.followUps.map((fu, i) => (
              <div
                key={i}
                className={`text-xs p-3 rounded-md ${
                  fu.role === 'user'
                    ? 'bg-slate-100 dark:bg-[#182334] text-slate-900 dark:text-slate-100 ml-8'
                    : 'bg-[#0f6cbd]/5 dark:bg-[#4ba3e3]/10 text-slate-800 dark:text-slate-200 mr-8'
                }`}
              >
                <div className="text-[11px] font-semibold mb-0.5">{fu.role === 'user' ? 'You' : 'Refined plan'}</div>
                <p className="whitespace-pre-wrap">{fu.text}</p>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                type="text"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                placeholder="Ask a follow-up refinement (e.g. tighten budget to 5% free goods)..."
                className="flex-1 px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#182334]"
              />
              <button
                type="button"
                disabled={sendingFollowUp}
                onClick={handleFollowUp}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
              >
                <Send className="w-3.5 h-3.5" /> Refine
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved strategies list */}
      {strategies.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111a26] p-4 space-y-2">
          <h2 className="text-sm font-semibold">Saved strategies ({strategies.length})</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {strategies.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActive(s);
                  setQuestion(s.question);
                  setReusedNotice(`Saved strategy, ${s.createdAt.slice(0, 10)}.`);
                }}
                className="w-full flex items-center justify-between gap-3 py-2.5 text-left text-xs hover:text-[#0f6cbd] dark:hover:text-[#4ba3e3]"
              >
                <div className="min-w-0">
                  <div className="font-medium truncate">{s.question}</div>
                  <div className="text-slate-500">
                    {s.id} · {s.status} · {s.createdAt.slice(0, 10)}
                    {s.dataHash !== bundle.cleaning.fileHash ? ' · Data has changed' : ''}
                  </div>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{s.versions.length + 1} v</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
