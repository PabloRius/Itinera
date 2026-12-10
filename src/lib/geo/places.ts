import { distanceKm } from './distance';

/** Foto con lugar, fecha y viaje (lo que da `mapPhotos`). */
type Spot = { id: string; lat: number; lon: number; t: number; trip?: string };

export type Place = {
  /** Estable mientras no cambien sus fotos: la foto más antigua de la zona. */
  key: string;
  lat: number;
  lon: number;
  photoIds: string[];
  /** Viajes que pasaron por aquí, del más antiguo al más reciente. */
  trips: string[];
  firstAt: number;
  lastAt: number;
};

/** Radio de una zona: lo bastante para juntar un pueblo y sus playas, no dos ciudades. */
export const PLACE_RADIUS_KM = 15;

/**
 * Agrupa las fotos en zonas: cada foto, por orden de fecha, entra en la zona cuyo
 * centro le quede a menos de `radiusKm`, o abre una nueva. Las zonas salen ordenadas
 * por visitas (viajes distintos) y luego por número de fotos.
 */
export function groupPlaces(spots: Spot[], radiusKm = PLACE_RADIUS_KM): Place[] {
  type Acc = Place & { sumLat: number; sumLon: number };
  const zones: Acc[] = [];
  for (const s of [...spots].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1))) {
    let best: Acc | null = null;
    let bestD = radiusKm;
    for (const z of zones) {
      const d = distanceKm(s.lat, s.lon, z.lat, z.lon);
      if (d < bestD) {
        best = z;
        bestD = d;
      }
    }
    if (!best) {
      best = { key: s.id, lat: s.lat, lon: s.lon, sumLat: 0, sumLon: 0, photoIds: [], trips: [], firstAt: s.t, lastAt: s.t };
      zones.push(best);
    }
    best.photoIds.push(s.id);
    best.sumLat += s.lat;
    best.sumLon += s.lon;
    best.lat = best.sumLat / best.photoIds.length;
    best.lon = best.sumLon / best.photoIds.length;
    best.lastAt = Math.max(best.lastAt, s.t);
    if (s.trip && !best.trips.includes(s.trip)) best.trips.push(s.trip);
  }
  return zones
    .map(({ sumLat: _a, sumLon: _b, ...z }) => z)
    .sort((a, b) => b.trips.length - a.trips.length || b.photoIds.length - a.photoIds.length || a.firstAt - b.firstAt);
}
