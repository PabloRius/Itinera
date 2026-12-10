import type { BBox, HeatPoint, Home, NewPhoto, PhotoMeta, Trip, TripPhoto } from '@/lib/types';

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
  /** Puntos finos (~50 m) de una zona del mapa. */
  heatIn(box: BBox): Promise<HeatPoint[]>;

  // ── Viajes manuales con unas pocas fotos ──
  /** Crea un viaje con sus fotos y devuelve su id. */
  createTrip(title: string, photos: NewPhoto[], onProgress?: (done: number) => void): Promise<string>;
  addTripPhotos(tripId: string, photos: NewPhoto[], onProgress?: (done: number) => void): Promise<void>;
  tripPhotos(tripId: string): Promise<TripPhoto[]>;
  setPhotoLocation(photoId: string, loc: { lat: number; lon: number; country: string | null } | null): Promise<void>;
  deletePhoto(photoId: string): Promise<void>;
  renameTrip(tripId: string, title: string): Promise<void>;
  deleteTrip(tripId: string): Promise<void>;

  /** Borra todos los datos del usuario. */
  clear(): Promise<void>;
}

export const EMPTY_SNAPSHOT: LibrarySnapshot = {
  home: null,
  trips: [],
  heat: [],
  countries: [],
  stats: { total: 0, geo: 0, firstAt: null, lastAt: null },
};
