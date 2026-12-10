import { describe, expect, it } from 'vitest';

import { previousSpot } from '@/lib/trips/spots';

const items = [
  { id: 'a', takenAt: 1, lat: 1, lon: 1 },
  { id: 'b', takenAt: 2, lat: null, lon: null },
  { id: 'c', takenAt: 3, lat: 3, lon: 3 },
  { id: 'd', takenAt: 4, lat: null, lon: null },
];

describe('previousSpot', () => {
  it('usa la foto ubicada justo anterior', () => {
    expect(previousSpot(items, 'b')).toEqual({ lat: 1, lon: 1 });
    expect(previousSpot(items, 'd')).toEqual({ lat: 3, lon: 3 });
  });

  it('si no hay anterior, la siguiente', () => {
    expect(previousSpot([{ id: 'x', takenAt: 0, lat: null, lon: null }, ...items], 'x')).toEqual({ lat: 1, lon: 1 });
  });

  it('ninguna ubicada o id desconocido → null', () => {
    expect(previousSpot([{ id: 'x', takenAt: 0, lat: null, lon: null }], 'x')).toBeNull();
    expect(previousSpot(items, 'zz')).toBeNull();
  });
});
