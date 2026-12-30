/**
 * Pure formatting and mathematical verification utilities (INR lakh/crore).
 */

export function formatINR(value: number | null | undefined, compact = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (compact) {
    if (abs >= 1e7) {
      return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    }
    if (abs >= 1e5) {
      return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
    }
    if (abs >= 1e3) {
      return `${sign}₹${abs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
    }
    return `${sign}₹${abs.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  }

  return `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatDelta(value: number | null | undefined, isPts = false): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(1)}${isPts ? ' pts' : '%'}`;
}

export function getCurrentMonthKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
  const arr = Array.from(new Uint8Array(hashBuf));
  return arr.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

/**
 * Simple deterministic string hash for cache keys (non-cryptographic).
 */
export function shortKeyHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/**
 * Scheme break-even quantity formula:
 * required_qty = old_qty * (PTS - cost * (1 + f1)) / (PTS - cost * (1 + f2))
 * Rejects when denominator <= 0.
 */
export function calcSchemeBreakEvenQty(
  oldQty: number,
  pts: number,
  cost: number,
  f1: number,
  f2: number,
): { qty: number | null; error: string | null } {
  if (oldQty <= 0 || pts <= 0 || cost < 0) {
    return { qty: null, error: 'Invalid base quantity, PTS, or cost.' };
  }
  const num = pts - cost * (1 + f1);
  const den = pts - cost * (1 + f2);
  if (num <= 0) {
    return { qty: null, error: 'Current scheme yields zero or negative unit profit.' };
  }
  if (den <= 0) {
    return { qty: null, error: 'Proposed scheme yields zero or negative unit profit.' };
  }
  return { qty: Math.round((oldQty * num) / den * 10) / 10, error: null };
}

/**
 * Verify that numbers stated in AI text appear in tool output JSON strings (prevents hallucinated figures).
 * Allows small integer indices (<= 31 like step numbers/dates) and percentages/rounded variants within 1%.
 */
export function findUnverifiedNumbers(answerText: string, toolPayloadText: string): string[] {
  if (!answerText.trim()) return [];
  const toolNums = new Set<number>();
  const toolMatches = toolPayloadText.match(/-?\d[\d,]*(?:\.\d+)?/g) || [];
  for (const m of toolMatches) {
    const val = Number(m.replace(/,/g, ''));
    if (Number.isFinite(val)) {
      toolNums.add(Math.abs(val));
      // Also accept lakh/crore conversions of tool numbers
      toolNums.add(Number((Math.abs(val) / 1e5).toFixed(2)));
      toolNums.add(Number((Math.abs(val) / 1e7).toFixed(2)));
      toolNums.add(Math.round(Math.abs(val)));
    }
  }

  const numList = Array.from(toolNums);
  const unverified: string[] = [];
  // Ignore dates like YYYY-MM-DD and step numbers like "1."
  const stripped = answerText.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '').replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, '');
  const matches = stripped.match(/(?:₹\s*)?\d[\d,]*(?:\.\d+)?/g) || [];

  for (const raw of matches) {
    const clean = raw.replace(/[₹,\s]/g, '');
    const n = Number(clean);
    if (!Number.isFinite(n)) continue;
    // Allow small structural numbers (years, step indices, small counts 0..31, 60, 90, 100)
    if (Number.isInteger(n) && ((n >= 0 && n <= 31) || n === 60 || n === 90 || n === 100 || (n >= 2020 && n <= 2035))) {
      continue;
    }
    const found = numList.some((tn) => {
      if (tn === 0) return n === 0;
      const diff = Math.abs(tn - n);
      return diff <= 0.5 || diff / Math.max(Math.abs(tn), 1) <= 0.02;
    });
    if (!found && !unverified.includes(raw.trim())) {
      unverified.push(raw.trim());
    }
  }
  return unverified.slice(0, 8);
}

/**
 * Validate Strategy Builder output quality rules (no generic advice; concrete names, SKUs, numbers, dates).
 */
export function validateStrategyQuality(output: {
  action_plan?: Array<{
    stockist?: string;
    sku?: string;
    offer_and_qty?: string;
    deadline?: string;
  }>;
}): { passed: boolean; failures: string[] } {
  const failures: string[] = [];
  const banned = ['increase marketing', 'improve sales', 'boost awareness', 'do more promotion', 'focus more', 'work harder'];
  const steps = output.action_plan || [];

  if (steps.length === 0) {
    failures.push('Action plan contains no concrete steps.');
    return { passed: false, failures };
  }

  steps.forEach((s, idx) => {
    const text = `${s.stockist || ''} ${s.sku || ''} ${s.offer_and_qty || ''}`.toLowerCase();
    for (const phrase of banned) {
      if (text.includes(phrase)) {
        failures.push(`Step ${idx + 1} uses generic phrasing ("${phrase}").`);
      }
    }
    if (!s.stockist || s.stockist.trim().length < 2) {
      failures.push(`Step ${idx + 1} is missing a specific stockist name or exact group.`);
    }
    if (!s.sku || s.sku.trim().length < 2) {
      failures.push(`Step ${idx + 1} is missing a specific SKU.`);
    }
    if (!s.offer_and_qty || !/\d/.test(s.offer_and_qty)) {
      failures.push(`Step ${idx + 1} is missing an exact number/quantity in offer_and_qty.`);
    }
    if (!s.deadline || !/\d{4}-\d{2}-\d{2}/.test(s.deadline)) {
      failures.push(`Step ${idx + 1} is missing a concrete deadline date (YYYY-MM-DD).`);
    }
  });

  return { passed: failures.length === 0, failures };
}
