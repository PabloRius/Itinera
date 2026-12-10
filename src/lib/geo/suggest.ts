export type Suggestion = {
  code: string;
  /** Países ya visitados con los que hace frontera. */
  via: string[];
};

/**
 * Destinos sin explorar "a un paso" de lo conocido: países no visitados que lindan con
 * alguno visitado, ordenados por cuántos vecinos visitados tienen (más rodeado = más natural
 * como siguiente viaje) y, a igualdad, por cuántas fotos hay en esos vecinos.
 */
export function suggestNeighbors(
  visited: { code: string; photos: number }[],
  neighbors: Map<string, Set<string>>,
  limit = 12,
): Suggestion[] {
  const visitedSet = new Set(visited.map((v) => v.code));
  const weight = new Map(visited.map((v) => [v.code, v.photos]));
  const out = new Map<string, Suggestion & { w: number }>();
  for (const v of visited) {
    for (const n of neighbors.get(v.code) ?? []) {
      if (visitedSet.has(n)) continue;
      const s = out.get(n) ?? { code: n, via: [], w: 0 };
      s.via.push(v.code);
      s.w += Math.log1p(weight.get(v.code) ?? 0);
      out.set(n, s);
    }
  }
  return [...out.values()]
    .sort((a, b) => b.via.length - a.via.length || b.w - a.w)
    .slice(0, limit)
    .map(({ code, via }) => ({ code, via }));
}
