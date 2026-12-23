/**
 * Fills the @@markers@@ the old templates had Jinja values in, formatted exactly as Jinja did.
 */

/** Jinja macro compact(): 1520 -> "1.5K", 2000000 -> "2M". */
export function compact(n: unknown): string {
  const v = Math.trunc(Number(n) || 0);
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(v);
}

/** Python '{:,}'.format(n): 1520 -> "1,520". */
export function comma(n: unknown): string {
  return String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "subjects.Mathematics.courses" -> stats.subjects.Mathematics.courses */
export function pick(data: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), data);
}

export type Filler = (kind: string, key: string) => string | undefined;
