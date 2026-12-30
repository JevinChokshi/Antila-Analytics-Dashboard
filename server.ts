import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (never exposed to browser)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Strict allowlist of Python worker tools that Gemini may invoke
const SEARCH_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_schema',
    description: 'Get cleaned dataset columns, row counts, period range, line types, and distinct entity counts.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'find_names',
    description: 'Fuzzy search exact Product, Pack, Stockist, Stockist Code, Region, Bill No, or Batch No names.',
    parameters: {
      type: 'object',
      properties: {
        entity: { type: 'string', enum: ['product', 'pack', 'stockist', 'region', 'bill', 'batch'] },
        query: { type: 'string' },
        limit: { type: 'integer' },
      },
      required: ['entity', 'query'],
    },
  },
  {
    type: 'function' as const,
    name: 'query_data',
    description: 'Run structured filter/group/aggregate query in Python. Returns compact table (headers + max 20 rows + others).',
    parameters: {
      type: 'object',
      properties: {
        filters: {
          type: 'object',
          description: 'Filter tree with logic AND/OR and conditions [{col, op, val}]. op: eq,neq,contains,gt,gte,lt,lte,in,not_in,is_null,not_null',
        },
        group_by: { type: 'array', items: { type: 'string' } },
        metrics: {
          type: 'array',
          items: { type: 'string' },
          description: 'sales, gross_profit, margin_pct, qty, free_qty, scheme_ratio, scheme_cost, bills, stockists, products, cogs, gst, total, pts_avg, rate_avg',
        },
        sort_by: { type: 'string' },
        sort_dir: { type: 'string', enum: ['asc', 'desc'] },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_rows',
    description: 'Fetch paged raw cleaned rows (with Excel row numbers) when question asks about specific bills or lines.',
    parameters: {
      type: 'object',
      properties: {
        filters: { type: 'object' },
        page: { type: 'integer' },
        page_size: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'compare_periods',
    description: 'Compare two periods (month/quarter/MTD per-day rate) across a metric and optional breakdown.',
    parameters: {
      type: 'object',
      properties: {
        period_a: { type: 'string', description: 'e.g. 2026-09 or Q2' },
        period_b: { type: 'string', description: 'e.g. 2026-10 or Q3' },
        group_by: { type: 'string' },
        filters: { type: 'object' },
      },
      required: ['period_a', 'period_b'],
    },
  },
  {
    type: 'function' as const,
    name: 'product_profile',
    description: 'Get full SKU summary: sales, profit, margin, qty, free, monthly trend, regions, buyers.',
    parameters: {
      type: 'object',
      properties: { sku: { type: 'string' } },
      required: ['sku'],
    },
  },
  {
    type: 'function' as const,
    name: 'stockist_profile',
    description: 'Get stockist summary: RFM, sales, profit, margin, orders, intervals, top SKUs.',
    parameters: {
      type: 'object',
      properties: { stockist: { type: 'string' } },
      required: ['stockist'],
    },
  },
  {
    type: 'function' as const,
    name: 'region_profile',
    description: 'Get region summary: sales, profit, margin, stockists, monthly trend, top SKUs, bridge drivers.',
    parameters: {
      type: 'object',
      properties: { region: { type: 'string' } },
      required: ['region'],
    },
  },
  {
    type: 'function' as const,
    name: 'calculate',
    description: 'Exact safe numeric arithmetic in Python (sum, diff, pct_change, ratio, margin, break_even).',
    parameters: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['sum', 'diff', 'mul', 'div', 'pct_change', 'margin_pct', 'scheme_break_even'] },
        args: { type: 'array', items: { type: 'number' } },
      },
      required: ['op', 'args'],
    },
  },
];

const STRATEGY_EXTRA_TOOLS = [
  {
    type: 'function' as const,
    name: 'issue_details',
    description: 'Get full evidence rows and hypotheses for a specific issue ID.',
    parameters: {
      type: 'object',
      properties: { issue_id: { type: 'string' } },
      required: ['issue_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'white_space',
    description: 'Get white space missing stockists and opportunity economics for a region or SKU.',
    parameters: {
      type: 'object',
      properties: {
        region: { type: 'string' },
        sku: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'forecast',
    description: 'Get Python forecast, model selection, WAPE, and projection range for scope.',
    parameters: {
      type: 'object',
      properties: {
        region: { type: 'string' },
        sku: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'bought_together',
    description: 'Get co-purchase pairs (support, confidence, lift) for a SKU or overall.',
    parameters: {
      type: 'object',
      properties: {
        sku: { type: 'string' },
        limit: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'scheme_economics',
    description: 'Compute exact Current vs Proposed scheme P&L and break-even quantity in Python.',
    parameters: {
      type: 'object',
      properties: {
        sku: { type: 'string' },
        current_free_ratio: { type: 'number' },
        proposed_free_ratio: { type: 'number' },
        base_qty: { type: 'number' },
        proposed_pts: { type: 'number' },
      },
      required: ['sku', 'proposed_free_ratio'],
    },
  },
];

const STRATEGY_TOOLS = [...SEARCH_TOOLS, ...STRATEGY_EXTRA_TOOLS];

const SEARCH_SYSTEM_INSTRUCTION = `You are a pharma sales analytics assistant. Be concise and use simple English.
Rules:
- Never invent doctors, competitors, stock, expiry, targets, or market share.
- Do zero mental arithmetic: every number in your reply must come verbatim from a Python tool result or the provided context.
- If data lacks something, state "Insufficient data" and explain what is missing.
- Keep tool calls minimal (fetch only what is missing).
- If the question is a lookup/filter/ranking that Python can execute directly, return a compact JSON object with keys: {"mode":"query_plan","understood_as":"...","query_plan":{...},"summary":"..."}.
- For "why" or "what should" questions, explain clearly in plain English citing only tool-returned values and IDs, with a short table reference or note.
- No hallucinated numbers.`;

const STRATEGY_SYSTEM_INSTRUCTION = `You are a senior pharma Product Management Team (PMT) head.
Diagnose first, weigh multiple levers (scheme, rate, bundle, order size, frequency, adding stockists, win-back, product focus), then recommend the single BEST plan and explain why the other options were rejected.
Rules:
- Do NOT do mental arithmetic. Every number must come from the provided Python context or tool results.
- Never invent doctors, competitors, stock, expiry, targets, or market share.
- No generic actions like "increase marketing" or "improve sales". Every action MUST name a specific stockist (or exact group), SKU, exact offer/qty, what to say, and a concrete deadline date.
- If history cannot show demand elasticity, say so and propose a small pilot with comparison stockists.
- Return ONLY valid JSON (no markdown fences) matching this shape:
{
  "headline_two_lines": "Two concise plain-English lines answering what to do and expected effect",
  "what_data_shows": ["Short bullet citing exact evidence IDs/values from tool output"],
  "evidence_refs": ["exact IDs or table keys referenced"],
  "likely_reason": "Hypothesis based on data",
  "field_checks": ["Concrete thing field team must confirm"],
  "alternatives_rejected": [{"option":"...","why_rejected":"..."}],
  "action_plan": [{"step":1,"owner":"Sales|Marketing|PMT","stockist":"Exact stockist name(s)","sku":"Exact SKU","offer_and_qty":"Exact offer & qty","what_to_say":"Short pitch","deadline":"YYYY-MM-DD"}],
  "scheme_proposal": null or {"sku":"Exact SKU","current_free_ratio":0,"proposed_free_ratio":0.1,"base_qty":100,"proposed_pts":null,"rationale":"..."},
  "expected_result_notes": {"low_assumption":"...","expected_assumption":"...","high_assumption":"..."},
  "kpi_target": "Concrete measurable KPI target using exact baseline",
  "weekly_check": "What to inspect every week",
  "stop_or_change_rule": "Exact trigger to halt or adjust",
  "risks": ["Concrete risk"],
  "demand_elasticity_note": "Note on whether history supports demand reaction or pilot needed",
  "compliance_note": "Price and scheme actions require company compliance review (including DPCO/NPPA and UCPMP)."
}`;

const aiStepSchema = z.object({
  task: z.enum(['search', 'strategy']),
  deepAnalysis: z.boolean().optional(),
  round: z.number().int().min(0).max(4).optional().default(0),
  userPrompt: z.string().max(4000).optional(),
  initialContext: z.string().max(32000).optional(),
  priorSteps: z.array(z.any()).max(80).optional(),
  toolResults: z
    .array(
      z.object({
        call_id: z.string().max(200),
        name: z.string().max(80),
        result: z.string().max(40000),
      }),
    )
    .max(25)
    .optional(),
  systemExtra: z.string().max(2000).optional(),
});

function extractUsageTokens(interaction: any): {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
} {
  const u = interaction?.usage || interaction?.usage_metadata || {};
  const inputTokens = Number(u.total_input_tokens ?? u.input_tokens ?? u.prompt_token_count ?? 0) || 0;
  const outputTokens = Number(u.total_output_tokens ?? u.output_tokens ?? u.candidates_token_count ?? 0) || 0;
  const thoughtTokens = Number(u.total_thought_tokens ?? u.thought_tokens ?? u.thoughts_token_count ?? 0) || 0;
  const totalTokens = Number(u.total_tokens ?? u.total_token_count ?? inputTokens + outputTokens + thoughtTokens) || 0;
  return { inputTokens, outputTokens, thoughtTokens, totalTokens };
}

const app = express();
app.set('trust proxy', 1);

app.use('/api/ai', express.json({ limit: '2mb' }));

// Health & capabilities status (never exposes secrets)
app.get('/api/ai/status', (_req, res) => {
  res.json({
    configured: Boolean(process.env.GEMINI_API_KEY),
  });
});

// Relay single Gemini Interactions API turn with function calling (stateless, store: false)
app.post('/api/ai/step', async (req, res) => {
  const parsed = aiStepSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid AI request payload.', details: parsed.error.flatten() });
    return;
  }

  const { task, deepAnalysis, round, userPrompt, initialContext, priorSteps, toolResults, systemExtra } = parsed.data;
  const maxRounds = task === 'search' ? 2 : 3;

  if (round > maxRounds) {
    res.status(400).json({ error: `Tool call round limit (${maxRounds}) exceeded for ${task}.` });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err: any) {
    res.status(503).json({
      error: 'Gemini API is not configured on the server.',
      detail: err?.message || 'Missing GEMINI_API_KEY',
    });
    return;
  }

  const tools = task === 'search' ? SEARCH_TOOLS : STRATEGY_TOOLS;
  const baseInstruction = task === 'search' ? SEARCH_SYSTEM_INSTRUCTION : STRATEGY_SYSTEM_INSTRUCTION;
  const systemInstruction = systemExtra ? `${baseInstruction}\n\n${systemExtra}` : baseInstruction;

  const thinkingLevel: 'minimal' | 'medium' | 'high' =
    task === 'search' ? 'minimal' : deepAnalysis ? 'high' : 'medium';

  const maxOutputTokens = task === 'search' ? 1400 : deepAnalysis ? 8192 : 4600;

  let inputPayload: any;
  if (toolResults && toolResults.length > 0 && priorSteps && priorSteps.length > 0) {
    const resultSteps = toolResults.map((tr) => ({
      type: 'function_result' as const,
      call_id: tr.call_id,
      name: tr.name,
      result: tr.result,
    }));
    inputPayload = [
      {
        type: 'user_input' as const,
        content: [
          {
            type: 'text' as const,
            text: `${userPrompt || ''}${initialContext ? `\n\nContext (compact Python data):\n${initialContext}` : ''}`,
          },
        ],
      },
      ...priorSteps,
      ...resultSteps,
    ];
  } else {
    if (!userPrompt) {
      res.status(400).json({ error: 'userPrompt is required for the initial turn.' });
      return;
    }
    inputPayload = initialContext
      ? `${userPrompt}\n\nContext (compact Python data):\n${initialContext}`
      : userPrompt;
  }

  try {
    const interaction: any = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: inputPayload,
      tools,
      generation_config: {
        thinking_level: thinkingLevel,
        max_output_tokens: maxOutputTokens,
      },
      store: false,
    });

    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const functionCalls = steps
      .filter((s: any) => s && s.type === 'function_call')
      .map((s: any) => ({
        id: String(s.id || ''),
        name: String(s.name || ''),
        arguments: s.arguments && typeof s.arguments === 'object' ? s.arguments : {},
      }));

    const outputText = typeof interaction?.output_text === 'string' ? interaction.output_text : '';
    const status = String(interaction?.status || 'completed');
    const truncated =
      status === 'incomplete' ||
      status === 'max_tokens' ||
      Boolean(interaction?.truncated) ||
      steps.some((s: any) => s?.stop_reason === 'MAX_TOKENS' || s?.finish_reason === 'MAX_TOKENS');

    const usage = extractUsageTokens(interaction);

    res.json({
      id: interaction?.id || null,
      status,
      truncated,
      model: 'gemini-helium',
      thinkingLevel,
      outputText,
      functionCalls,
      steps,
      usage,
    });
  } catch (err: any) {
    const statusCode = Number(err?.status || err?.statusCode || 500);
    const message = err?.message || 'Gemini request failed.';
    res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
      error: message,
      code: statusCode,
    });
  }
});

// Mount Vite middlewares in dev or serve built dist/ in production
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Antila Lifescience Analytics Dashboard running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
