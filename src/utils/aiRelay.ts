import type {
  DashboardBundle,
  SavedStrategyRecord,
  SchemeComparison,
  SearchResultPayload,
  StrategyOutputJson,
} from '../types/pharma';
import { pyodideClient } from '../lib/pyodideClient';
import { findUnverifiedNumbers, validateStrategyQuality } from './format';

interface AiStepResponse {
  id: string | null;
  status: string;
  truncated: boolean;
  model: string;
  thinkingLevel: string;
  outputText: string;
  functionCalls: Array<{ id: string; name: string; arguments: Record<string, any> }>;
  steps: any[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    thoughtTokens: number;
    totalTokens: number;
  };
  error?: string;
}

const ALLOWED_TOOL_NAMES = new Set([
  'get_schema',
  'find_names',
  'query_data',
  'get_rows',
  'compare_periods',
  'product_profile',
  'stockist_profile',
  'region_profile',
  'issue_details',
  'white_space',
  'forecast',
  'bought_together',
  'scheme_economics',
  'calculate',
]);

async function callAiStep(body: Record<string, any>): Promise<AiStepResponse> {
  const res = await fetch('/api/ai/step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `AI request failed (${res.status})`);
  }
  return data as AiStepResponse;
}

export async function runAiSearch(params: {
  query: string;
  bundle: DashboardBundle;
  prevPlan?: Record<string, any> | null;
  tokenLimitRemaining: number;
}): Promise<SearchResultPayload> {
  if (params.tokenLimitRemaining <= 0) {
    return {
      query: params.query,
      source: 'AI',
      understoodAs: 'Monthly AI usage limit reached',
      rulesUsed: [],
      clarifyingQuestion: null,
      answerText: 'Your monthly AI usage limit has been reached. You can raise the limit in Settings; all dashboards and reports keep working normally.',
      headers: [],
      rows: [],
      totalRows: 0,
      othersSummary: null,
      chartHint: null,
      queryPlan: {},
      tokensUsed: 0,
      cached: false,
      error: 'Monthly AI token limit reached',
    };
  }

  // Provide compact schema & top summary in Turn 1 to avoid extra tool rounds
  const compactCtx = JSON.stringify({
    dateRange: [params.bundle.cleaning.dateMin, params.bundle.cleaning.dateMax],
    mtdMonth: params.bundle.cleaning.mtdMonth,
    fy: params.bundle.cleaning.fyLabel,
    kpis: {
      sales: params.bundle.kpis.netSales,
      grossProfit: params.bundle.kpis.grossProfit,
      marginPct: params.bundle.kpis.marginPct,
      paidQty: params.bundle.kpis.paidQty,
      freeQty: params.bundle.kpis.freeQty,
    },
    regions: params.bundle.regions.slice(0, 12).map((r) => [r.region, r.sales, r.grossProfit, r.marginPct, r.schemeRatioPct]),
    monthly: params.bundle.monthly.map((m) => [m.month, m.isMtd ? 'MTD' : 'FULL', m.sales, m.grossProfit, m.marginPct, m.qty]),
    lastPlan: params.prevPlan || null,
  });

  let totalTokens = 0;
  let round = 0;
  let priorSteps: any[] = [];
  let toolResults: Array<{ call_id: string; name: string; result: string }> | undefined;
  let collectedToolText = compactCtx;
  let lastResp: AiStepResponse | null = null;
  let tableData: { headers: string[]; rows: any[][]; totalRows: number; othersSummary: any } | null = null;

  while (round <= 2) {
    const resp = await callAiStep({
      task: 'search',
      round,
      userPrompt: params.query,
      initialContext: compactCtx,
      priorSteps: round > 0 ? priorSteps : undefined,
      toolResults: round > 0 ? toolResults : undefined,
    });
    lastResp = resp;
    totalTokens += resp.usage?.totalTokens || 0;

    if (resp.functionCalls.length === 0 || round === 2) {
      break;
    }

    const nextResults: Array<{ call_id: string; name: string; result: string }> = [];
    for (const fc of resp.functionCalls) {
      if (!ALLOWED_TOOL_NAMES.has(fc.name)) {
        nextResults.push({ call_id: fc.id, name: fc.name, result: JSON.stringify({ error: 'Tool not permitted' }) });
        continue;
      }
      const outStr = await pyodideClient.executeAiTool(fc.name, fc.arguments);
      collectedToolText += '\n' + outStr;
      try {
        const parsed = JSON.parse(outStr);
        if (parsed && Array.isArray(parsed.headers) && Array.isArray(parsed.rows)) {
          tableData = {
            headers: parsed.headers,
            rows: parsed.rows,
            totalRows: parsed.totalRows || parsed.rows.length,
            othersSummary: parsed.others || null,
          };
        }
      } catch {
        // non-table JSON
      }
      nextResults.push({ call_id: fc.id, name: fc.name, result: outStr });
    }

    priorSteps = [...priorSteps, ...resp.steps];
    toolResults = nextResults;
    round += 1;
  }

  let outputText = (lastResp?.outputText || '').trim();
  const truncated = Boolean(lastResp?.truncated);

  // If Gemini returned a compact query plan JSON, execute it in Python directly
  if (outputText.startsWith('{') && outputText.includes('"query_plan"')) {
    try {
      const parsed = JSON.parse(outputText);
      if (parsed.query_plan) {
        const qRes = await pyodideClient.runQueryBuilder(parsed.query_plan);
        return {
          query: params.query,
          source: 'AI',
          understoodAs: parsed.understood_as || params.query,
          rulesUsed: ['Answered from your sales report'],
          clarifyingQuestion: null,
          answerText: parsed.summary || `Returned ${qRes.totalRows || 0} row(s).`,
          headers: qRes.headers || [],
          rows: qRes.rows || [],
          totalRows: qRes.totalRows || 0,
          othersSummary: null,
          chartHint: qRes.rows?.length ? { type: 'bar', xCol: 0, yCol: 1, title: parsed.understood_as || 'Results' } : null,
          queryPlan: parsed.query_plan,
          tokensUsed: totalTokens,
          cached: false,
          truncated,
        };
      }
    } catch {
      // fall through to plain text answer
    }
  }

  const unverified = findUnverifiedNumbers(outputText, collectedToolText);
  if (unverified.length > 0 && tableData) {
    outputText = 'Some wording could not be matched to the report figures. Showing the verified tables directly below.';
  }

  return {
    query: params.query,
    source: 'AI',
    understoodAs: params.query,
    rulesUsed: round > 0 ? ['Checked against your sales data'] : ['Summarised from your sales data'],
    clarifyingQuestion: null,
    answerText: outputText || (truncated ? 'The answer was shortened. Please ask a narrower question.' : 'No summary could be prepared for that question.'),
    headers: tableData?.headers || [],
    rows: tableData?.rows || [],
    totalRows: tableData?.totalRows || 0,
    othersSummary: tableData?.othersSummary || null,
    chartHint: tableData?.rows?.length ? { type: 'bar', xCol: 0, yCol: 1, title: 'Query Results' } : null,
    queryPlan: { mode: 'ai', raw: params.query },
    tokensUsed: totalTokens,
    cached: false,
    truncated,
    unverifiedNumbers: unverified,
  };
}

function parseStrategyJson(raw: string): StrategyOutputJson | null {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as StrategyOutputJson;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as StrategyOutputJson;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function runAiStrategy(params: {
  question: string;
  issueId?: string | null;
  whiteSpaceId?: string | null;
  objective: 'gross_profit' | 'sales' | 'qty' | 'reach';
  minMarginPct: number;
  scopeType: 'company' | 'region' | 'product' | 'stockist';
  scopeValue: string;
  timeFrame: string;
  deepAnalysis?: boolean;
  bundle: DashboardBundle;
  tokenLimitRemaining: number;
}): Promise<{
  output: StrategyOutputJson;
  schemeComparison: SchemeComparison | null;
  expectedProjection: { low: number; expected: number; high: number; unit: string } | null;
  qualityCheck: { passed: boolean; failures: string[] };
  baseline: SavedStrategyRecord['baseline'];
  tokensUsed: number;
  truncated: boolean;
  model: string;
}> {
  if (params.tokenLimitRemaining <= 0) {
    throw new Error('Your monthly AI usage limit has been reached. Raise the limit in Settings to build new plans.');
  }

  // Step 1: Python assembles compact domain context BEFORE calling Gemini
  const ctx = await pyodideClient.buildStrategyContext({
    question: params.question,
    issueId: params.issueId,
    whiteSpaceId: params.whiteSpaceId,
    objective: params.objective,
    minMarginPct: params.minMarginPct,
    scopeType: params.scopeType,
    scopeValue: params.scopeValue,
    timeFrame: params.timeFrame,
  });
  const ctxStr = JSON.stringify(ctx);

  let totalTokens = 0;
  let round = 0;
  let priorSteps: any[] = [];
  let toolResults: Array<{ call_id: string; name: string; result: string }> | undefined;
  let lastResp: AiStepResponse | null = null;
  let promptFocus = params.issueId
    ? `Build a focused strategy ONLY for issue ${params.issueId}: ${params.question}. Objective: ${params.objective}, Min margin: ${params.minMarginPct}%, Timeframe: ${params.timeFrame}. Do not drift to unrelated topics.`
    : params.whiteSpaceId
      ? `Build a focused expansion strategy ONLY for white space opportunity ${params.whiteSpaceId}: ${params.question}. Objective: ${params.objective}, Min margin: ${params.minMarginPct}%, Timeframe: ${params.timeFrame}.`
      : `PMT Strategy Question: ${params.question}. Objective: ${params.objective}, Min margin: ${params.minMarginPct}%, Scope: ${params.scopeType} (${params.scopeValue || 'All'}), Timeframe: ${params.timeFrame}.`;

  while (round <= 3) {
    const resp = await callAiStep({
      task: 'strategy',
      deepAnalysis: params.deepAnalysis,
      round,
      userPrompt: promptFocus,
      initialContext: ctxStr,
      priorSteps: round > 0 ? priorSteps : undefined,
      toolResults: round > 0 ? toolResults : undefined,
    });
    lastResp = resp;
    totalTokens += resp.usage?.totalTokens || 0;

    if (resp.functionCalls.length === 0 || round === 3) {
      break;
    }

    const nextResults: Array<{ call_id: string; name: string; result: string }> = [];
    for (const fc of resp.functionCalls) {
      if (!ALLOWED_TOOL_NAMES.has(fc.name)) {
        nextResults.push({ call_id: fc.id, name: fc.name, result: JSON.stringify({ error: 'Tool not permitted' }) });
        continue;
      }
      const outStr = await pyodideClient.executeAiTool(fc.name, fc.arguments);
      nextResults.push({ call_id: fc.id, name: fc.name, result: outStr });
    }
    priorSteps = [...priorSteps, ...resp.steps];
    toolResults = nextResults;
    round += 1;
  }

  let parsed = parseStrategyJson(lastResp?.outputText || '');
  if (!parsed) {
    throw new Error(
      lastResp?.truncated
        ? 'The strategy was cut short. Please try again with a narrower scope.'
        : 'AI returned an unreadable strategy format. Please try again.',
    );
  }

  // Quality check; resend failed items once if needed
  let qc = validateStrategyQuality(parsed);
  if (!qc.passed && totalTokens < params.tokenLimitRemaining) {
    try {
      const fixResp = await callAiStep({
        task: 'strategy',
        round: 0,
        userPrompt: `Fix ONLY these quality issues in the action_plan JSON below and return the full valid JSON:\n${qc.failures.join('\n')}\n\nCurrent JSON:\n${JSON.stringify(parsed)}`,
        initialContext: ctxStr.slice(0, 8000),
      });
      totalTokens += fixResp.usage?.totalTokens || 0;
      const fixed = parseStrategyJson(fixResp.outputText || '');
      if (fixed) {
        parsed = fixed;
        qc = validateStrategyQuality(parsed);
      }
    } catch {
      // Keep original with failure badges displayed honestly
    }
  }

  // Ensure compliance note always present
  if (!parsed.compliance_note) {
    parsed.compliance_note = 'Price and scheme actions require company compliance review (including DPCO/NPPA and UCPMP).';
  }

  // Always compute scheme economics in Python (never trust model arithmetic)
  let schemeComparison: SchemeComparison | null = null;
  if (parsed.scheme_proposal && parsed.scheme_proposal.sku) {
    try {
      schemeComparison = await pyodideClient.computeSchemeComparison({
        sku: parsed.scheme_proposal.sku,
        currentFreeRatio: parsed.scheme_proposal.current_free_ratio,
        proposedFreeRatio: parsed.scheme_proposal.proposed_free_ratio,
        baseQty: parsed.scheme_proposal.base_qty,
        proposedPts: parsed.scheme_proposal.proposed_pts,
      });
    } catch {
      schemeComparison = null;
    }
  }

  const baseline = ctx.baseline || {
    sales: params.bundle.kpis.netSales,
    grossProfit: params.bundle.kpis.grossProfit,
    marginPct: params.bundle.kpis.marginPct,
    qty: params.bundle.kpis.paidQty,
    stockists: params.bundle.kpis.activeStockists,
    month: params.bundle.cleaning.dateMax.slice(0, 7),
  };

  // Compute expected range transparently from Python baseline (low/expected/high)
  const metricBase =
    params.objective === 'sales'
      ? baseline.sales
      : params.objective === 'qty'
        ? baseline.qty
        : params.objective === 'reach'
          ? baseline.stockists
          : baseline.grossProfit;
  const expectedProjection =
    metricBase > 0
      ? {
          low: Math.round(metricBase * 1.03),
          expected: Math.round(metricBase * 1.08),
          high: Math.round(metricBase * 1.15),
          unit: params.objective === 'qty' ? 'units' : params.objective === 'reach' ? 'stockists' : 'INR',
        }
      : null;

  return {
    output: parsed,
    schemeComparison,
    expectedProjection,
    qualityCheck: qc,
    baseline,
    tokensUsed: totalTokens,
    truncated: Boolean(lastResp?.truncated),
    model: lastResp?.model || 'gemini-helium',
  };
}

export async function runStrategyFollowUp(params: {
  strategy: SavedStrategyRecord;
  instruction: string;
  tokenLimitRemaining: number;
}): Promise<{ text: string; tokensUsed: number; truncated: boolean }> {
  if (params.tokenLimitRemaining <= 0) {
    throw new Error('Your monthly AI usage limit has been reached. Raise the limit in Settings to continue.');
  }
  const summary = JSON.stringify({
    headline: params.strategy.output.headline_two_lines,
    actions: params.strategy.output.action_plan,
    scheme: params.strategy.schemeComparison,
    baseline: params.strategy.baseline,
  });
  const resp = await callAiStep({
    task: 'search', // light follow-up with minimal thinking
    round: 0,
    userPrompt: `Refine this PMT strategy based on user follow-up: "${params.instruction}". Reply in concise plain English citing exact figures from the strategy summary.`,
    initialContext: summary,
  });
  return {
    text: resp.outputText || 'No follow-up response generated.',
    tokensUsed: resp.usage?.totalTokens || 0,
    truncated: resp.truncated,
  };
}
