/** Metadatos de una foto. La foto en sí nunca sale del dispositivo. */
export type PhotoMeta = {
  /** Clave estable para no duplicar al reimportar (nombre + tamaño + fecha, o id de la fototeca). */
  sourceKey: string;
  source: 'file' | 'ios' | 'android';
  /** Milisegundos desde epoch. */
  takenAt: number;
  lat: number | null;
  lon: number | null;
  /** ISO 3166-1 alfa-2 (ES, IT…) o null si no hay GPS o cae en el mar. */
  country: string | null;
};

export type Trip = {
  id: string;
  title: string;
  startAt: number;
  endAt: number;
  photoCount: number;
  geoPhotoCount: number;
  centerLat: number;
  centerLon: number;
  /** Países ordenados por número de fotos. */
  countries: string[];
};

/** Punto agregado para el mapa de calor: [lon, lat, peso]. */
export type HeatPoint = [number, number, number];

export type Home = { lat: number; lon: number };
