import { describe, expect, it } from 'vitest';
import { buildOverpassQuery, fetchSpots, OVERPASS_ENDPOINTS, parseSpots, rankUnseen, unseenThresholdKm } from '@/lib/geo/explore';

const box = { west: 0.6, south: 40.55, east: 0.95, north: 40.8 };

describe('explorar zona', () => {
  it('construye una consulta acotada a la zona y con nombre', () => {
    const q = buildOverpassQuery(box);
    expect(q).toContain('(40.55000,0.60000,40.80000,0.95000)');
    expect(q).toContain('nwr["tourism"~"^(viewpoint|attraction|museum)$"]["name"]');
    expect(q).toMatch(/out center tags \d+;$/);
  });

  it('interpreta nodos y vías, ignora los que no tienen nombre y quita duplicados', () => {
    const spots = parseSpots([
      { type: 'node', id: 1, lat: 40.6, lon: 0.7, tags: { tourism: 'viewpoint', name: 'Mirador A' } },
      { type: 'way', id: 2, center: { lat: 40.7, lon: 0.8 }, tags: { natural: 'beach', name: 'Platja B', wikipedia: 'ca:Platja B' } },
      { type: 'node', id: 3, lat: 40.6, lon: 0.7, tags: { tourism: 'viewpoint' } },
      { type: 'node', id: 4, lat: 40.61, lon: 0.71, tags: { tourism: 'viewpoint', name: 'mirador a' } },
      { type: 'node', id: 5, lat: 40.61, lon: 0.71, tags: { shop: 'bakery', name: 'Forn' } },
    ]);
    expect(spots.map((s) => s.name)).toEqual(['Mirador A', 'Platja B']);
    expect(spots[1]).toMatchObject({ kind: 'Playa', notable: true, wikipediaUrl: 'https://ca.wikipedia.org/wiki/Platja_B' });
  });

  it('se queda con lo lejano a las fotos y pone primero lo conocido', () => {
    const spots = parseSpots([
      { type: 'node', id: 1, lat: 40.6, lon: 0.7, tags: { tourism: 'viewpoint', name: 'Ya visto' } },
      { type: 'node', id: 2, lat: 40.72, lon: 0.86, tags: { tourism: 'museum', name: 'Museo lejano' } },
      { type: 'node', id: 3, lat: 40.75, lon: 0.65, tags: { natural: 'cape', name: 'Punta famosa', wikidata: 'Q1' } },
    ]);
    const t = unseenThresholdKm(box);
    const out = rankUnseen(spots, [[0.701, 40.601, 3]], t);
    expect(out.map((s) => s.name)).toEqual(['Punta famosa', 'Museo lejano']);
    expect(out[0].nearestKm).toBeGreaterThan(t);
  });

  it('el umbral crece con la zona pero tiene límites', () => {
    expect(unseenThresholdKm({ west: 0.7, south: 40.6, east: 0.71, north: 40.61 })).toBe(0.7);
    expect(unseenThresholdKm({ west: -10, south: 35, east: 5, north: 44 })).toBe(15);
  });
});

describe('fetchSpots: servidores de reserva', () => {
  const ok = (elements: unknown[]) => new Response(JSON.stringify({ elements }), { status: 200 });
  const node = { type: 'node', id: 1, lat: 40.6, lon: 0.7, tags: { tourism: 'viewpoint', name: 'Mirador' } };

  it('si el principal da 502, prueba el siguiente', async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      return urls.length === 1 ? new Response('', { status: 502 }) : ok([node]);
    }) as unknown as typeof fetch;
    const spots = await fetchSpots(box, undefined, fetcher);
    expect(spots.map((s) => s.name)).toEqual(['Mirador']);
    expect(urls).toEqual(OVERPASS_ENDPOINTS.slice(0, 2));
  });

  it('salta errores de red y avisos de tiempo agotado', async () => {
    let n = 0;
    const fetcher = (async () => {
      n++;
      if (n === 1) throw new TypeError('Failed to fetch');
      if (n === 2) return new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' }), { status: 200 });
      return ok([node]);
    }) as unknown as typeof fetch;
    expect(await fetchSpots(box, undefined, fetcher)).toHaveLength(1);
  });

  it('si todos fallan, da un mensaje claro', async () => {
    const fetcher = (async () => new Response('', { status: 504 })) as unknown as typeof fetch;
    await expect(fetchSpots(box, undefined, fetcher)).rejects.toThrow('muy ocupado');
  });

  it('un error de la consulta (400) no se reintenta', async () => {
    let n = 0;
    const fetcher = (async () => (n++, new Response('', { status: 400 }))) as unknown as typeof fetch;
    await expect(fetchSpots(box, undefined, fetcher)).rejects.toThrow('respondió 400');
    expect(n).toBe(1);
  });
});
