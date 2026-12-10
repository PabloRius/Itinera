import { geoBounds, geoContains } from 'd3-geo';
import countriesLib from 'i18n-iso-countries';
import es from 'i18n-iso-countries/langs/es.json';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature, neighbors } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

countriesLib.registerLocale(es);

/** Territorios sin código numérico en Natural Earth. */
const UNNAMED: Record<string, string> = {
  Kosovo: 'XK',
  Somaliland: 'SO',
  'N. Cyprus': 'CY',
  'Indian Ocean Ter.': 'AU',
  'Siachen Glacier': 'IN',
};

type CountryShape = {
  code: string;
  feature: Feature<Geometry>;
  /** [[oeste, sur], [este, norte]] */
  bbox: [[number, number], [number, number]];
};

export type CountryIndex = {
  shapes: CountryShape[];
  /** Códigos vecinos por país, según fronteras terrestres compartidas. */
  neighbors: Map<string, Set<string>>;
  geojson: FeatureCollection<Geometry, { code: string }>;
};

export function countryName(code: string): string {
  if (code === 'XK') return 'Kosovo';
  return countriesLib.getName(code, 'es', { select: 'alias' }) ?? countriesLib.getName(code, 'es') ?? code;
}

export function buildCountryIndex(topology: unknown): CountryIndex {
  const topo = topology as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const geoms = topo.objects.countries.geometries;
  const codes = geoms.map((g) => {
    const name = (g.properties as { name?: string } | undefined)?.name ?? '';
    return (g.id != null ? countriesLib.numericToAlpha2(String(g.id)) : undefined) ?? UNNAMED[name] ?? '';
  });
  const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;
  const shapes: CountryShape[] = [];
  fc.features.forEach((f, i) => {
    if (!codes[i]) return;
    const b = geoBounds(f);
    shapes.push({ code: codes[i], feature: f, bbox: b as CountryShape['bbox'] });
  });

  const nb = new Map<string, Set<string>>();
  neighbors(geoms).forEach((list, i) => {
    const a = codes[i];
    if (!a) return;
    if (!nb.has(a)) nb.set(a, new Set());
    for (const j of list) if (codes[j] && codes[j] !== a) nb.get(a)!.add(codes[j]);
  });

  return {
    shapes,
    neighbors: nb,
    geojson: {
      type: 'FeatureCollection',
      features: fc.features
        .map((f, i) => ({ ...f, properties: { code: codes[i] } }))
        .filter((f) => f.properties.code),
    },
  };
}

function inBox(s: CountryShape, lon: number, lat: number): boolean {
  const [[w, south], [e, north]] = s.bbox;
  if (lat < south || lat > north) return false;
  // Cajas que cruzan el antimeridiano (Rusia, Fiyi…) tienen oeste > este.
  return w <= e ? lon >= w && lon <= e : lon >= w || lon <= e;
}

function lookupExact(index: CountryIndex, lon: number, lat: number): string | null {
  for (const s of index.shapes) {
    if (inBox(s, lon, lat) && geoContains(s.feature, [lon, lat])) return s.code;
  }
  return null;
}

/**
 * Devuelve una función que traduce coordenadas a país. Cachea por celdas de ~5 km,
 * porque las fotos se concentran mucho y así 300.000 fotos se resuelven en segundos.
 * Si el punto cae en el agua (fotos desde la playa o un barco cerca de costa),
 * prueba en un anillo de ~10 km alrededor.
 */
export function createCountryLookup(index: CountryIndex) {
  const cache = new Map<string, string | null>();
  const CELL = 0.05;
  const PROBE = 0.1;
  const probes = [
    [PROBE, 0], [-PROBE, 0], [0, PROBE], [0, -PROBE],
    [PROBE, PROBE], [PROBE, -PROBE], [-PROBE, PROBE], [-PROBE, -PROBE],
  ];
  return (lat: number, lon: number): string | null => {
    const key = `${Math.round(lat / CELL)}:${Math.round(lon / CELL)}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let code = lookupExact(index, lon, lat);
    if (!code) {
      for (const [dx, dy] of probes) {
        code = lookupExact(index, lon + dx, lat + dy);
        if (code) break;
      }
    }
    cache.set(key, code);
    return code;
  };
}

let loaded: Promise<CountryIndex> | null = null;

/** Carga perezosa del mapa de países (≈750 KB) solo cuando hace falta. */
export function loadCountryIndex(): Promise<CountryIndex> {
  loaded ??= import('world-atlas/countries-50m.json').then((m) =>
    buildCountryIndex((m as { default?: unknown }).default ?? m),
  );
  return loaded;
}
