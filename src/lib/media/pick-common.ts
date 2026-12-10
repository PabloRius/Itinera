import { hashKey } from '@/lib/import/parse';
import type { NewPhoto, PreparedImage } from '@/lib/types';

/** Lado mayor de la copia guardada: suficiente para verla a pantalla completa en un móvil. */
export const MAX_SIDE = 1600;
/** Lado mayor de la miniatura de listas y paneles. */
export const THUMB_SIDE = 400;
/** Unas pocas fotos por viaje: límite para que nadie suba un carrete entero por error. */
export const MAX_PHOTOS_PER_PICK = 40;

export type PickResult = { photos: NewPhoto[]; failed: string[] };

/** Fecha EXIF "2023:05:01 10:20:30" (hora local de la cámara) → ms. */
export function parseExifDate(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return Number.isFinite(t) && t > Date.UTC(1900, 0, 1) ? t : null;
}

/** Las fotos sin fecha toman la de las demás del mismo lote (o hoy, si ninguna tiene). */
export function fillMissingDates<T extends { takenAt: number | null }>(items: T[]): (T & { takenAt: number; dateKnown: boolean })[] {
  const known = items.map((i) => i.takenAt).filter((t): t is number => t != null).sort((a, b) => a - b);
  const fallback = known.length ? known[Math.floor(known.length / 2)] : Date.now();
  return items.map((i) => ({ ...i, takenAt: i.takenAt ?? fallback, dateKnown: i.takenAt != null }));
}

let seq = 0;
export const localKey = () => `p${Date.now().toString(36)}${(++seq).toString(36)}`;

/** Foto de una foto en papel: sin fecha ni lugar (se ponen a mano o toman los del viaje). */
export function paperPhoto(image: PreparedImage): NewPhoto {
  return {
    key: localKey(),
    sourceKey: hashKey(`papel|${Date.now()}|${Math.random()}`),
    name: 'Foto en papel',
    takenAt: Date.now(),
    dateKnown: false,
    lat: null,
    lon: null,
    country: null,
    locationSource: null,
    image,
  };
}

/** Sitio sin foto (viajes de antes de las cámaras digitales): solo nombre, lugar y fecha. */
export function newPlace(takenAt: number): NewPhoto {
  return {
    key: localKey(),
    sourceKey: hashKey(`sitio|${Date.now()}|${Math.random()}`),
    name: 'Sitio',
    takenAt,
    dateKnown: false,
    lat: null,
    lon: null,
    country: null,
    locationSource: null,
    image: null,
    kind: 'place',
    label: null,
  };
}
