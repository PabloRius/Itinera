/** Periodos para filtrar el mapa: por años si todo cabe en unos pocos, si no por décadas. */
export type Period = { key: string; label: string; from: number; to: number };

/** Con hasta estos años de fotos se ofrece año a año. */
const MAX_YEARS = 12;

export function periodsFor(firstAt: number | null, lastAt: number | null): Period[] {
  if (firstAt == null || lastAt == null) return [];
  const y0 = new Date(firstAt).getFullYear();
  const y1 = new Date(lastAt).getFullYear();
  const span = (a: number, b: number) => ({
    from: new Date(a, 0, 1).getTime(),
    to: new Date(b + 1, 0, 1).getTime() - 1,
  });
  if (y1 - y0 + 1 <= MAX_YEARS) {
    if (y0 === y1) return [];
    const out: Period[] = [];
    for (let y = y0; y <= y1; y++) out.push({ key: String(y), label: String(y), ...span(y, y) });
    return out;
  }
  const out: Period[] = [];
  for (let d = Math.floor(y0 / 10) * 10; d <= y1; d += 10) {
    out.push({ key: `${d}s`, label: decadeLabel(d), ...span(d, d + 9) });
  }
  return out;
}

function decadeLabel(d: number): string {
  // «Años 80» para el siglo pasado; «2000–2009», «2010–2019»… para los de ahora.
  return d < 2000 ? `Años ${String(d).slice(2)}` : `${d}–${d + 9}`;
}

export function inPeriod(t: number, p: Period | null): boolean {
  return !p || (t >= p.from && t <= p.to);
}
