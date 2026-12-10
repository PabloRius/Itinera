import { distanceKm } from '@/lib/geo/distance';
import type { BBox, HeatPoint } from '@/lib/types';

/**
 * «¿Qué nos falta aquí?»: rincones conocidos de una zona que quedan lejos de vuestras fotos.
 *
 * Los sitios salen de OpenStreetMap vía Overpass (gratis, sin clave). Solo se consulta al
 * pulsar el botón, y solo la zona visible.
 */

type Category = { tag: string; value: string; label: string; weight: number };

/** Qué cuenta como «sitio que merece la visita», con su nombre en español y su interés. */
export const CATEGORIES: Category[] = [
  { tag: 'tourism', value: 'viewpoint', label: 'Mirador', weight: 3 },
  { tag: 'man_made', value: 'lighthouse', label: 'Faro', weight: 3 },
  { tag: 'natural', value: 'beach', label: 'Playa', weight: 2.5 },
  { tag: 'natural', value: 'cape', label: 'Cabo o punta', weight: 2.5 },
  { tag: 'natural', value: 'peak', label: 'Cima', weight: 2 },
  { tag: 'natural', value: 'bay', label: 'Bahía', weight: 2 },
  { tag: 'natural', value: 'cave_entrance', label: 'Cueva', weight: 2 },
  { tag: 'natural', value: 'cliff', label: 'Acantilado', weight: 2 },
  { tag: 'waterway', value: 'waterfall', label: 'Cascada', weight: 3 },
  { tag: 'leisure', value: 'nature_reserve', label: 'Espacio natural', weight: 2 },
  { tag: 'tourism', value: 'attraction', label: 'Lugar de interés', weight: 2 },
  { tag: 'tourism', value: 'museum', label: 'Museo', weight: 1 },
  { tag: 'historic', value: 'castle', label: 'Castillo', weight: 2.5 },
  { tag: 'historic', value: 'monastery', label: 'Monasterio', weight: 2 },
  { tag: 'historic', value: 'tower', label: 'Torre', weight: 1.5 },
  { tag: 'historic', value: 'ruins', label: 'Ruinas', weight: 1.5 },
  { tag: 'historic', value: 'archaeological_site', label: 'Yacimiento', weight: 1.5 },
  { tag: 'historic', value: 'monument', label: 'Monumento', weight: 1 },
  { tag: 'place', value: 'island', label: 'Isla', weight: 2 },
  { tag: 'place', value: 'islet', label: 'Islote', weight: 1.5 },
  { tag: 'place', value: 'village', label: 'Pueblo', weight: 1 },
  { tag: 'place', value: 'town', label: 'Pueblo', weight: 1 },
];

export type Spot = {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  /** Tiene artículo en Wikipedia o ficha en Wikidata: señal de que es conocido. */
  notable: boolean;
  wikipediaUrl: string | null;
  /** Distancia a la foto más cercana, en km (null si no hay fotos en la zona). */
  nearestKm: number | null;
  score: number;
};

export function buildOverpassQuery(box: BBox, limit = 600): string {
  const b = `(${box.south.toFixed(5)},${box.west.toFixed(5)},${box.north.toFixed(5)},${box.east.toFixed(5)})`;
  // Agrupa por etiqueta: una sola expresión regular por clave mantiene la consulta corta.
  const byTag = new Map<string, string[]>();
  for (const c of CATEGORIES) byTag.set(c.tag, [...(byTag.get(c.tag) ?? []), c.value]);
  const parts = [...byTag.entries()].map(([tag, values]) => `nwr["${tag}"~"^(${values.join('|')})$"]["name"]${b};`);
  return `[out:json][timeout:25];(${parts.join('')});out center tags ${limit};`;
}

type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function categoryOf(tags: Record<string, string>): Category | null {
  let best: Category | null = null;
  for (const c of CATEGORIES) if (tags[c.tag] === c.value && (!best || c.weight > best.weight)) best = c;
  return best;
}

function wikipediaUrl(tags: Record<string, string>): string | null {
  const w = tags['wikipedia:es'] ? `es:${tags['wikipedia:es']}` : tags.wikipedia;
  if (!w) return null;
  const [lang, ...title] = w.split(':');
  if (!title.length) return null;
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.join(':').replace(/ /g, '_'))}`;
}

/** Elementos de Overpass → sitios con nombre y categoría (sin duplicados por nombre). */
export function parseSpots(elements: OsmElement[]): Omit<Spot, 'nearestKm' | 'score'>[] {
  const seen = new Set<string>();
  const out: Omit<Spot, 'nearestKm' | 'score'>[] = [];
  for (const e of elements) {
    const tags = e.tags ?? {};
    const name = tags['name:es'] || tags.name;
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    const cat = categoryOf(tags);
    if (!name || lat == null || lon == null || !cat) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `${e.type}/${e.id}`,
      name,
      kind: cat.label,
      lat,
      lon,
      notable: Boolean(tags.wikidata || tags.wikipedia),
      wikipediaUrl: wikipediaUrl(tags),
    });
  }
  return out;
}

/** Distancia mínima para considerar un sitio «no visto», según el tamaño de la zona. */
export function unseenThresholdKm(box: BBox): number {
  const diag = distanceKm(box.south, box.west, box.north, box.east);
  return Math.min(15, Math.max(0.7, diag / 25));
}

/**
 * Se queda con los sitios lejos de cualquier foto y los ordena: primero los conocidos
 * y de categorías con más interés; a igualdad, los más lejos de donde ya estuvisteis.
 */
export function rankUnseen(
  spots: Omit<Spot, 'nearestKm' | 'score'>[],
  visited: HeatPoint[],
  thresholdKm: number,
  limit = 12,
): Spot[] {
  const weight = new Map(CATEGORIES.map((c) => [c.label, c.weight]));
  return spots
    .map((s) => {
      let nearest = Infinity;
      for (const [lon, lat] of visited) nearest = Math.min(nearest, distanceKm(s.lat, s.lon, lat, lon));
      const nearestKm = Number.isFinite(nearest) ? nearest : null;
      const score = (s.notable ? 3 : 0) + (weight.get(s.kind) ?? 1) + Math.min(1, (nearestKm ?? thresholdKm * 4) / (thresholdKm * 4));
      return { ...s, nearestKm, score };
    })
    .filter((s) => s.nearestKm == null || s.nearestKm > thresholdKm)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Servidores públicos de Overpass, en orden. El principal se satura a menudo (502/504);
 * si falla, se prueba el siguiente. Todos deben estar en la CSP de vercel.json.
 */
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const BUSY = 'OpenStreetMap está muy ocupado ahora mismo. Prueba en un minuto.';

export async function fetchSpots(
  box: BBox,
  userAgent?: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = 25000,
): Promise<Omit<Spot, 'nearestKm' | 'score'>[]> {
  const body = `data=${encodeURIComponent(buildOverpassQuery(box))}`;
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', ...(userAgent ? { 'User-Agent': userAgent } : {}) };
  for (const url of OVERPASS_ENDPOINTS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetcher(url, { method: 'POST', headers, body, signal: ctrl.signal });
      // Saturado o caído: al siguiente servidor.
      if (res.status === 429 || res.status >= 500) continue;
      if (!res.ok) throw new Error(`OpenStreetMap respondió ${res.status}`);
      const data = (await res.json()) as { elements?: OsmElement[]; remark?: string };
      // Overpass a veces responde 200 con un aviso de tiempo agotado y sin datos.
      if (!data.elements?.length && data.remark && /timeout|runtime error/i.test(data.remark)) continue;
      return parseSpots(data.elements ?? []);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('OpenStreetMap')) throw e;
      // Error de red o tiempo agotado: al siguiente servidor.
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(BUSY);
}
