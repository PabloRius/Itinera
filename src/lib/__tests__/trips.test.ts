import { describe, expect, it } from 'vitest';
import countries50m from 'world-atlas/countries-50m.json';

import { buildCountryIndex, countryName, createCountryLookup } from '@/lib/geo/countries';
import { clusterTrips, detectHome } from '@/lib/trips/cluster';
import { buildTrips, formatDateRange, heatPoints } from '@/lib/trips/build';
import type { PhotoMeta } from '@/lib/types';

const DAY = 86_400_000;
const MADRID = { lat: 40.4168, lon: -3.7038 };
const ROMA = { lat: 41.9028, lon: 12.4964 };
const FLORENCIA = { lat: 43.7696, lon: 11.2558 };
const LISBOA = { lat: 38.7223, lon: -9.1393 };

let n = 0;
function photo(at: number, place: { lat: number; lon: number } | null, country: string | null = null): PhotoMeta {
  return { sourceKey: `k${n++}`, source: 'file', takenAt: at, lat: place?.lat ?? null, lon: place?.lon ?? null, country };
}

function daysAt(start: number, days: number, place: { lat: number; lon: number }, country: string, perDay = 3) {
  const out: PhotoMeta[] = [];
  for (let d = 0; d < days; d++) for (let k = 0; k < perDay; k++) out.push(photo(start + d * DAY + k * 3_600_000, place, country));
  return out;
}

const t0 = Date.UTC(2015, 0, 1);
const library: PhotoMeta[] = [
  ...daysAt(t0, 120, MADRID, 'ES', 1).filter(
    (p) => !(p.takenAt >= t0 + 40 * DAY && p.takenAt < t0 + 48 * DAY) && !(p.takenAt >= t0 + 90 * DAY && p.takenAt < t0 + 92 * DAY),
  ),
  // Italia: Roma y Florencia, 8 días seguidos
  ...daysAt(t0 + 40 * DAY, 4, ROMA, 'IT'),
  ...daysAt(t0 + 44 * DAY, 4, FLORENCIA, 'IT'),
  // foto sin GPS durante el viaje (cámara réflex)
  photo(t0 + 42 * DAY + 5_000, null),
  // Lisboa, fin de semana
  ...daysAt(t0 + 90 * DAY, 2, LISBOA, 'PT'),
];

describe('detectHome', () => {
  it('elige el sitio con más días distintos, no con más fotos', () => {
    const home = detectHome(library)!;
    expect(Math.abs(home.lat - MADRID.lat)).toBeLessThan(0.01);
  });
});

describe('clusterTrips', () => {
  it('separa Italia y Lisboa, y no corta Italia al cambiar de ciudad', () => {
    const { trips } = clusterTrips(library, MADRID);
    expect(trips).toHaveLength(2);
  });

  it('una foto suelta en casa no corta el viaje, pero volver sí', () => {
    const blip = [...daysAt(t0, 2, ROMA, 'IT'), photo(t0 + DAY + 7_200_000, MADRID, 'ES'), ...daysAt(t0 + 2 * DAY, 2, ROMA, 'IT')];
    expect(clusterTrips(blip, MADRID).trips).toHaveLength(1);
    const back = [...daysAt(t0, 2, ROMA, 'IT'), ...daysAt(t0 + 2 * DAY, 3, MADRID, 'ES'), ...daysAt(t0 + 5 * DAY, 2, ROMA, 'IT')];
    expect(clusterTrips(back, MADRID).trips).toHaveLength(2);
  });

  it('un hueco largo sin fotos corta el viaje', () => {
    const photos = [...daysAt(t0, 2, ROMA, 'IT'), ...daysAt(t0 + 10 * DAY, 2, ROMA, 'IT')];
    expect(clusterTrips(photos, MADRID).trips).toHaveLength(2);
  });
});

describe('buildTrips', () => {
  it('pone título por país, cuenta las fotos sin GPS y ordena del más reciente', () => {
    const { trips } = buildTrips(library);
    expect(trips.map((t) => t.title)).toEqual(['Portugal', 'Italia']);
    const italia = trips[1];
    expect(italia.photoCount).toBe(8 * 3 + 1);
    expect(italia.geoPhotoCount).toBe(8 * 3);
  });
});

describe('países', () => {
  const lookup = createCountryLookup(buildCountryIndex(countries50m));
  it('resuelve ciudades', () => {
    expect(lookup(MADRID.lat, MADRID.lon)).toBe('ES');
    expect(lookup(ROMA.lat, ROMA.lon)).toBe('IT');
    expect(lookup(35.6762, 139.6503)).toBe('JP');
    expect(lookup(-33.8688, 151.2093)).toBe('AU');
  });
  it('una foto desde la playa (justo en el agua) cuenta para el país', () => {
    expect(lookup(39.4699, -0.3)).toBe('ES'); // frente a Valencia
  });
  it('el mar abierto no es ningún país', () => {
    expect(lookup(40, -40)).toBeNull();
  });
  it('nombres en español', () => {
    expect(countryName('DE')).toBe('Alemania');
    expect(countryName('XK')).toBe('Kosovo');
  });
});

describe('formato', () => {
  it('rangos de fechas legibles', () => {
    expect(formatDateRange(Date.UTC(2014, 4, 3, 12), Date.UTC(2014, 4, 11, 12))).toBe('3–11 de mayo de 2014');
  });
  it('agrega el mapa de calor por celdas', () => {
    expect(heatPoints(daysAt(t0, 3, ROMA, 'IT'))).toHaveLength(1);
  });
});

describe('sugerencias', async () => {
  const { suggestNeighbors } = await import('@/lib/geo/suggest');
  const index = buildCountryIndex(countries50m);
  it('propone vecinos no visitados, primero los más rodeados', () => {
    const s = suggestNeighbors([{ code: 'ES', photos: 900 }, { code: 'FR', photos: 50 }, { code: 'IT', photos: 80 }], index.neighbors);
    const codes = s.map((x) => x.code);
    expect(codes).toContain('AD'); // Andorra: entre España y Francia
    expect(codes).not.toContain('ES');
    expect(s[0].via.length).toBeGreaterThanOrEqual(2);
  });
});

describe('viajes manuales', async () => {
  const { summarizeTrip, mergeTrips } = await import('@/lib/trips/build');
  it('resume fechas, centro y países con fotos con y sin lugar', () => {
    const s = summarizeTrip([
      { takenAt: 100, lat: 40.7, lon: 0.8, country: 'ES' },
      { takenAt: 300, lat: 40.6, lon: 0.6, country: 'ES' },
      { takenAt: 200, lat: null, lon: null, country: null },
    ]);
    expect([s.startAt, s.endAt, s.photoCount, s.geoPhotoCount]).toEqual([100, 300, 3, 2]);
    expect(s.centerLat).toBeCloseTo(40.65);
    expect(s.countries).toEqual(['ES']);
  });
  it('un viaje manual tapa al automático de las mismas fechas', () => {
    const base = { title: '', photoCount: 1, geoPhotoCount: 1, centerLat: 0, centerLon: 0, countries: [] };
    const manual = [{ ...base, id: 'm', startAt: 10 * DAY, endAt: 12 * DAY, manual: true }];
    const auto = [
      { ...base, id: 'a1', startAt: 11 * DAY, endAt: 14 * DAY, manual: false },
      { ...base, id: 'a2', startAt: 20 * DAY, endAt: 21 * DAY, manual: false },
    ];
    expect(mergeTrips(manual, auto).map((t) => t.id)).toEqual(['a2', 'm']);
  });
});
