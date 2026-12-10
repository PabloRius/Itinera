import { describe, expect, it } from 'vitest';

import { TRIP_PALETTE, tripColors } from '@/lib/trips/colors';

describe('tripColors', () => {
  it('asigna por fecha de inicio y repite la paleta al acabarse', () => {
    const trips = Array.from({ length: TRIP_PALETTE.length + 1 }, (_, i) => ({ id: `t${i}`, startAt: 1000 - i }));
    const c = tripColors(trips);
    // El más antiguo (último de la lista) recibe el primer color.
    expect(c[`t${TRIP_PALETTE.length}`]).toBe(TRIP_PALETTE[0]);
    expect(c.t0).toBe(TRIP_PALETTE[0]);
    expect(new Set(Object.values(c)).size).toBe(TRIP_PALETTE.length);
  });

  it('viajes seguidos tienen colores distintos', () => {
    const c = tripColors([
      { id: 'a', startAt: 1 },
      { id: 'b', startAt: 2 },
    ]);
    expect(c.a).not.toBe(c.b);
  });
});
