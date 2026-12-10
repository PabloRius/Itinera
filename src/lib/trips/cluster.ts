import { distanceKm } from '@/lib/geo/distance';
import type { Home, PhotoMeta } from '@/lib/types';

export type ClusterOptions = {
  /** A partir de qué distancia de casa se considera "fuera". */
  awayKm: number;
  /** Horas sin fotos de viaje que cortan un viaje en dos. */
  maxGapHours: number;
  /** Mínimo de fotos geolocalizadas para que cuente como viaje. */
  minGeoPhotos: number;
};

export const DEFAULT_CLUSTER_OPTIONS: ClusterOptions = {
  awayKm: 60,
  maxGapHours: 72,
  minGeoPhotos: 3,
};

export type TripCluster = {
  startAt: number;
  endAt: number;
  /** Índices dentro del array ordenado devuelto en `sorted`. */
  photoIndexes: number[];
};

/**
 * Detecta la "casa": la celda de ~25 km donde hay fotos en más días distintos.
 * Contar días (y no fotos) evita que un viaje con 3.000 fotos gane a años de vida diaria.
 */
export function detectHome(photos: PhotoMeta[]): Home | null {
  const CELL = 0.25;
  const days = new Map<string, Set<number>>();
  const sums = new Map<string, { lat: number; lon: number; n: number }>();
  for (const p of photos) {
    if (p.lat == null || p.lon == null) continue;
    const key = `${Math.round(p.lat / CELL)}:${Math.round(p.lon / CELL)}`;
    const day = Math.floor(p.takenAt / 86_400_000);
    let set = days.get(key);
    if (!set) days.set(key, (set = new Set()));
    set.add(day);
    const s = sums.get(key) ?? { lat: 0, lon: 0, n: 0 };
    s.lat += p.lat;
    s.lon += p.lon;
    s.n++;
    sums.set(key, s);
  }
  let best: string | null = null;
  let bestDays = 0;
  for (const [key, set] of days) {
    if (set.size > bestDays) {
      best = key;
      bestDays = set.size;
    }
  }
  if (!best) return null;
  const s = sums.get(best)!;
  return { lat: s.lat / s.n, lon: s.lon / s.n };
}

/**
 * Agrupa fotos en viajes.
 *
 * Recorre las fotos en orden cronológico. Una foto geolocalizada lejos de casa abre o
 * alarga un viaje; volver a casa (fotos en casa durante más de 12 h) lo cierra; un hueco de más de `maxGapHours` sin
 * fotos de viaje también lo cierra. Las fotos sin GPS que caen dentro del intervalo de
 * un viaje se le asignan (útil con cámaras sin GPS).
 */
export function clusterTrips(
  photos: PhotoMeta[],
  home: Home | null,
  options: ClusterOptions = DEFAULT_CLUSTER_OPTIONS,
): { sorted: PhotoMeta[]; trips: TripCluster[] } {
  const sorted = [...photos].sort((a, b) => a.takenAt - b.takenAt);
  if (!home) return { sorted, trips: [] };

  const maxGap = options.maxGapHours * 3_600_000;
  const trips: TripCluster[] = [];
  let current: { geo: number[]; startAt: number; endAt: number } | null = null;

  const close = () => {
    if (current && current.geo.length >= options.minGeoPhotos) {
      trips.push({ startAt: current.startAt, endAt: current.endAt, photoIndexes: [] });
    }
    current = null;
    homeSince = homeLast = null;
  };

  // Primera y última foto en casa desde la última foto de viaje. Una foto suelta "en casa"
  // (p. ej. una recibida de la familia) no corta el viaje; 12 h de fotos en casa, sí.
  let homeSince: number | null = null;
  let homeLast: number | null = null;
  const HOME_CONFIRM = 12 * 3_600_000;

  sorted.forEach((p, i) => {
    if (p.lat == null || p.lon == null) return;
    const away = distanceKm(home.lat, home.lon, p.lat, p.lon) > options.awayKm;
    if (!away) {
      if (!current) return;
      homeSince ??= p.takenAt;
      homeLast = p.takenAt;
      if (homeLast - homeSince > HOME_CONFIRM) close();
      return;
    }
    if (current && (p.takenAt - current.endAt > maxGap || (homeSince != null && homeLast != null && homeLast - homeSince > HOME_CONFIRM))) {
      close();
    }
    homeSince = homeLast = null;
    if (!current) current = { geo: [], startAt: p.takenAt, endAt: p.takenAt };
    current.geo.push(i);
    current.endAt = p.takenAt;
  });
  close();

  // Segunda pasada: asigna cada foto (con o sin GPS) al viaje cuyo intervalo la contiene.
  let t = 0;
  sorted.forEach((p, i) => {
    while (t < trips.length && trips[t].endAt < p.takenAt) t++;
    if (t >= trips.length) return;
    const trip = trips[t];
    if (p.takenAt < trip.startAt) return;
    if (p.lat != null && p.lon != null && distanceKm(home.lat, home.lon, p.lat, p.lon) <= options.awayKm) return;
    trip.photoIndexes.push(i);
  });

  return { sorted, trips };
}
