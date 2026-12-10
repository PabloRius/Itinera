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
  /** Creado a mano con unas pocas fotos (no por la agrupación automática). */
  manual: boolean;
  /** Fechas puestas a mano: no se recalculan a partir de las fotos. */
  manualDates?: boolean;
  /** Miniatura de portada (URL temporal firmada), solo en viajes manuales. */
  coverUrl?: string | null;
  /** Usuario que lo creó. */
  ownerId?: string;
  /** 'owner': es mío y lo he compartido · 'guest': me lo han compartido · null: solo mío. */
  sharing?: 'owner' | 'guest' | null;
};

/** Foto guardada de un viaje manual. */
export type TripPhoto = {
  id: string;
  tripId: string | null;
  takenAt: number;
  lat: number | null;
  lon: number | null;
  country: string | null;
  /** URL para mostrarla (temporal), o null si no hay copia guardada. */
  url: string | null;
  /** Miniatura (temporal); si no hay, usar `url`. */
  thumbUrl: string | null;
  /** 'place': sitio marcado a mano, sin imagen (viajes de antes de las cámaras digitales). */
  kind: 'photo' | 'place';
  /** Nombre del sitio, en los marcados a mano. */
  label: string | null;
};

/** Sitio pendiente: un lugar al que queréis ir. */
export type Wish = { id: string; title: string; note: string | null; lat: number; lon: number; createdAt: number };

/** Imagen ya reducida, lista para guardar. `uri` es una URL blob: (web) o file:// (móvil). */
export type PreparedImage = {
  uri: string;
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  /** Miniatura (~400 px, mismo formato) para listas y paneles. */
  thumbUri: string | null;
};

/** Foto elegida para un viaje, antes de guardarla. */
export type NewPhoto = {
  /** Identificador local mientras se edita. */
  key: string;
  sourceKey: string;
  takenAt: number;
  /** false si la foto no traía fecha y se ha supuesto (se puede cambiar a mano). */
  dateKnown: boolean;
  lat: number | null;
  lon: number | null;
  country: string | null;
  locationSource: 'exif' | 'manual' | null;
  image: PreparedImage | null;
  /** Nombre del archivo, solo para mostrarlo mientras se edita (no se guarda). */
  name: string;
  /** 'place': sitio sin foto; `label` es su nombre y sí se guarda. */
  kind?: 'photo' | 'place';
  label?: string | null;
};

/** Foto con lugar para pintar como punto en el mapa (serializable para el componente DOM). */
export type MapPhoto = {
  id: string;
  lat: number;
  lon: number;
  /** fecha (ms), para filtrar por años */
  t: number;
  /** viaje al que pertenece */
  trip?: string;
  /** color del punto (por viaje); si falta, el de siempre */
  color?: string;
};

export type BBox = { west: number; south: number; east: number; north: number };

/** Punto agregado para el mapa de calor: [lon, lat, peso]. */
export type HeatPoint = [number, number, number];

export type Home = { lat: number; lon: number };
