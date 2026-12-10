import { describe, expect, it } from 'vitest';

import { groupPlaces } from '@/lib/geo/places';

const DAY = 86_400_000;

describe('groupPlaces', () => {
  it('junta fotos cercanas de varios viajes y cuenta las visitas', () => {
    const places = groupPlaces([
      { id: 'a', lat: 40.72, lon: 0.87, t: 1 * DAY, trip: 'delta19' },
      { id: 'b', lat: 40.71, lon: 0.72, t: 2 * DAY, trip: 'delta19' },
      { id: 'c', lat: 40.73, lon: 0.8, t: 400 * DAY, trip: 'delta20' },
      { id: 'd', lat: 41.9, lon: 12.5, t: 500 * DAY, trip: 'roma' },
    ]);
    expect(places).toHaveLength(2);
    expect(places[0].trips).toEqual(['delta19', 'delta20']);
    expect(places[0].photoIds).toEqual(['a', 'b', 'c']);
    expect(places[0].key).toBe('a');
    expect(places[0].lastAt).toBe(400 * DAY);
    expect(places[1].trips).toEqual(['roma']);
  });

  it('no junta ciudades lejanas', () => {
    const places = groupPlaces([
      { id: 'bcn', lat: 41.38, lon: 2.17, t: 1 },
      { id: 'tgn', lat: 41.12, lon: 1.25, t: 2 },
    ]);
    expect(places).toHaveLength(2);
  });

  it('sin fotos, sin zonas', () => {
    expect(groupPlaces([])).toEqual([]);
  });
});
