import { describe, expect, it } from 'vitest';

import { tripRoute } from '@/lib/trips/route';

describe('tripRoute', () => {
  it('ordena por fecha y devuelve [lon, lat]', () => {
    const r = tripRoute([
      { lat: 2, lon: 20, t: 300 },
      { lat: 1, lon: 10, t: 100 },
      { lat: 3, lon: 30, t: 200 },
    ]);
    expect(r).toEqual([
      [10, 1],
      [30, 3],
      [20, 2],
    ]);
  });

  it('quita paradas repetidas seguidas en el mismo sitio', () => {
    const r = tripRoute([
      { lat: 40.7, lon: 0.8, t: 1 },
      { lat: 40.70001, lon: 0.80001, t: 2 },
      { lat: 41, lon: 1, t: 3 },
    ]);
    expect(r).toHaveLength(2);
  });

  it('sin recorrido con menos de dos sitios', () => {
    expect(tripRoute([])).toEqual([]);
    expect(tripRoute([{ lat: 1, lon: 1, t: 1 }, { lat: 1, lon: 1, t: 2 }])).toEqual([]);
  });
});
