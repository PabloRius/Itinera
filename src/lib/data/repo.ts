import type { HeatPoint, Home, PhotoMeta, Trip } from '@/lib/types';

export type VisitedCountry = { code: string; photos: number; firstAt: number };

export type LibrarySnapshot = {
  home: Home | null;
  trips: Trip[];
  heat: HeatPoint[];
  countries: VisitedCountry[];
  stats: { total: number; geo: number; firstAt: number | null; lastAt: number | null };
};

/** Acceso a los datos del usuario. Hay una implementación con Supabase y otra en memoria (demo). */
export interface LibraryRepo {
  readonly kind: 'supabase' | 'demo';
  load(): Promise<LibrarySnapshot>;
  /** Guarda metadatos sin duplicar. Devuelve cuántas fotos eran nuevas. Se llama por lotes. */
  addPhotos(photos: PhotoMeta[]): Promise<{ added: number }>;
  /** Recalcula los viajes con todas las fotos guardadas. */
  rebuildTrips(onProgress?: (loaded: number) => void): Promise<void>;
  /** Puntos del mapa de un intervalo (un viaje). */
  heatBetween(startAt: number, endAt: number): Promise<HeatPoint[]>;
  /** Borra todos los datos del usuario (no las fotos, que nunca estuvieron aquí). */
  clear(): Promise<void>;
}

export const EMPTY_SNAPSHOT: LibrarySnapshot = {
  home: null,
  trips: [],
  heat: [],
  countries: [],
  stats: { total: 0, geo: 0, firstAt: null, lastAt: null },
};
