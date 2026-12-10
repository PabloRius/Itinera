import type { BBox, HeatPoint, Home, MapPhoto, NewPhoto, PhotoMeta, Trip, TripPhoto } from '@/lib/types';

/** Fechas de un viaje puestas a mano (de las 00:00 del primer día a las 23:59 del último). */
export type TripDates = { startAt: number; endAt: number };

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
  /** Crea un viaje con sus fotos y devuelve su id. Sin `dates`, las fechas salen de las fotos. */
  createTrip(title: string, photos: NewPhoto[], onProgress?: (done: number) => void, dates?: TripDates | null): Promise<string>;
  addTripPhotos(tripId: string, photos: NewPhoto[], onProgress?: (done: number) => void): Promise<void>;
  tripPhotos(tripId: string): Promise<TripPhoto[]>;
  setPhotoLocation(photoId: string, loc: { lat: number; lon: number; country: string | null } | null): Promise<void>;
  deletePhoto(photoId: string): Promise<void>;
  renameTrip(tripId: string, title: string): Promise<void>;
  deleteTrip(tripId: string): Promise<void>;
  /** Fechas a mano; null vuelve a calcularlas a partir de las fotos. */
  setTripDates(tripId: string, dates: TripDates | null): Promise<void>;
  setPhotoDate(photoId: string, takenAt: number): Promise<void>;

  // ── Mapa ──
  /** Fotos guardadas con lugar, para pintarlas como puntos. */
  mapPhotos(): Promise<MapPhoto[]>;
  /** Fotos concretas (las de un grupo del mapa), con su URL. */
  photosByIds(ids: string[]): Promise<TripPhoto[]>;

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
