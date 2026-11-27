/** Parse user-typed decimals, accepting "," as the decimal separator. Empty or invalid → null. */
export function parseDecimal(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, "").replace(",", ".");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function clamp(n: number, min = -Infinity, max = Infinity): number {
  return Math.min(max, Math.max(min, n));
}

/** Round to a step (e.g. 2.5) without float noise. */
export function roundToStep(n: number, step: number): number {
  if (!step) return n;
  const decimals = (String(step).split(".")[1] ?? "").length;
  return Number((Math.round(n / step) * step).toFixed(decimals));
}

/** Format without trailing zeros, up to `maxDecimals`. */
export function formatNumber(n: number | null | undefined, maxDecimals = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return String(Number(n.toFixed(maxDecimals)));
}
