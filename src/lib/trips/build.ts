import { countryName } from '@/lib/geo/countries';
import type { Home, PhotoMeta, Trip } from '@/lib/types';

import { clusterTrips, DEFAULT_CLUSTER_OPTIONS, detectHome, type ClusterOptions } from './cluster';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function formatMonthYear(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateRange(start: number, end: number): string {
  const a = new Date(start);
  const b = new Date(end);
  const sameYear = a.getFullYear() === b.getFullYear();
  if (sameYear && a.getMonth() === b.getMonth()) {
    if (a.getDate() === b.getDate()) return `${a.getDate()} de ${MONTHS[a.getMonth()]} de ${a.getFullYear()}`;
    return `${a.getDate()}–${b.getDate()} de ${MONTHS[a.getMonth()]} de ${a.getFullYear()}`;
  }
  const left = `${a.getDate()} de ${MONTHS[a.getMonth()]}${sameYear ? '' : ` de ${a.getFullYear()}`}`;
  return `${left} – ${b.getDate()} de ${MONTHS[b.getMonth()]} de ${b.getFullYear()}`;
}

export function tripTitle(countries: string[]): string {
  if (countries.length === 0) return 'Viaje';
  const names = countries.slice(0, 2).map(countryName);
  if (countries.length > 2) return `${names.join(', ')} y más`;
  return names.join(' y ');
}

/** Id estable para que reimportar no cambie las URLs de los viajes ya conocidos. */
function tripId(startAt: number): string {
  return `t${startAt.toString(36)}`;
}

export function buildTrips(
  photos: PhotoMeta[],
  opts: { home?: Home | null; options?: ClusterOptions } = {},
): { home: Home | null; trips: Trip[] } {
  const home = opts.home ?? detectHome(photos);
  const { sorted, trips } = clusterTrips(photos, home, opts.options ?? DEFAULT_CLUSTER_OPTIONS);
  const result = trips.map((c): Trip => {
    const counts = new Map<string, number>();
    let lat = 0;
    let lon = 0;
    let geo = 0;
    for (const i of c.photoIndexes) {
      const p = sorted[i];
      if (p.lat == null || p.lon == null) continue;
      geo++;
      lat += p.lat;
      lon += p.lon;
      if (p.country) counts.set(p.country, (counts.get(p.country) ?? 0) + 1);
    }
    const countries = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code);
    return {
      id: tripId(c.startAt),
      title: tripTitle(countries),
      startAt: c.startAt,
      endAt: c.endAt,
      photoCount: c.photoIndexes.length,
      geoPhotoCount: geo,
      centerLat: geo ? lat / geo : 0,
      centerLon: geo ? lon / geo : 0,
      countries,
      manual: false,
    };
  });
  return { home, trips: result.reverse() };
}

/** Países por número de fotos, de más a menos. */
function rankCountries(photos: { country: string | null }[]): string[] {
  const counts = new Map<string, number>();
  for (const p of photos) if (p.country) counts.set(p.country, (counts.get(p.country) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** Resumen de un viaje manual a partir de sus fotos: fechas, centro y países. */
export function summarizeTrip(photos: { takenAt: number; lat: number | null; lon: number | null; country: string | null }[]) {
  const geo = photos.filter((p) => p.lat != null && p.lon != null);
  const times = photos.map((p) => p.takenAt);
  return {
    startAt: times.length ? Math.min(...times) : Date.now(),
    endAt: times.length ? Math.max(...times) : Date.now(),
    photoCount: photos.length,
    geoPhotoCount: geo.length,
    centerLat: geo.length ? geo.reduce((s, p) => s + p.lat!, 0) / geo.length : 0,
    centerLon: geo.length ? geo.reduce((s, p) => s + p.lon!, 0) / geo.length : 0,
    countries: rankCountries(photos),
  };
}

/** Quita los viajes automáticos que se solapan con uno manual (el manual manda). */
export function dropOverlapping<T extends { startAt: number; endAt: number }>(auto: T[], manual: { startAt: number; endAt: number }[]): T[] {
  return auto.filter((a) => !manual.some((m) => a.startAt <= m.endAt && m.startAt <= a.endAt));
}

/** Mezcla viajes manuales y automáticos, del más reciente al más antiguo. */
export function mergeTrips(manual: Trip[], auto: Trip[]): Trip[] {
  return [...manual, ...dropOverlapping(auto, manual)].sort((a, b) => b.startAt - a.startAt);
}

/** Agrega fotos en celdas de ~1 km para el mapa de calor. */
export function heatPoints(photos: PhotoMeta[], cellDeg = 0.01): [number, number, number][] {
  const cells = new Map<string, [number, number, number]>();
  for (const p of photos) {
    if (p.lat == null || p.lon == null) continue;
    const la = Math.round(p.lat / cellDeg) * cellDeg;
    const lo = Math.round(p.lon / cellDeg) * cellDeg;
    const key = `${la.toFixed(4)}:${lo.toFixed(4)}`;
    const c = cells.get(key);
    if (c) c[2]++;
    else cells.set(key, [Number(lo.toFixed(4)), Number(la.toFixed(4)), 1]);
  }
  return [...cells.values()];
}
