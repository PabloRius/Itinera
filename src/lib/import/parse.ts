import type { PhotoMeta } from '@/lib/types';

/** Hash rápido no criptográfico (cyrb53) dos veces → 106 bits. Basta para deduplicar. */
export function hashKey(str: string): string {
  const h = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };
  return `${h(1)}${h(2)}`;
}

const IMAGE_EXT = /\.(jpe?g|heic|heif|png|tiff?|webp|dng|cr2|cr3|nef|arw|orf|rw2|raf)$/i;
export const isImageName = (name: string) => IMAGE_EXT.test(name);

/** Coordenadas plausibles: descarta (0,0), que es lo que escriben muchas cámaras sin señal. */
export function validCoords(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    !(Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6)
  );
}

/** Fecha razonable: ni antes de 1900 ni en el futuro (relojes de cámara mal puestos). */
function validDate(ms: number | null | undefined): ms is number {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > Date.UTC(1900, 0, 1) && ms < Date.now() + 86_400_000;
}

export type ExifSubset = {
  DateTimeOriginal?: Date;
  CreateDate?: Date;
  DateTime?: Date;
  ModifyDate?: Date;
  latitude?: number;
  longitude?: number;
};

/** Sidecar de Google Takeout (foto.jpg.json / foto.jpg.supplemental-metadata.json). */
export type TakeoutSidecar = {
  photoTakenTime?: { timestamp?: string };
  geoData?: { latitude?: number; longitude?: number };
  geoDataExif?: { latitude?: number; longitude?: number };
};

export const EXIF_PICK = ['DateTimeOriginal', 'CreateDate', 'DateTime', 'ModifyDate', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'];

export function photoFromFile(
  file: { name: string; size: number },
  exif: ExifSubset | undefined,
  sidecar: TakeoutSidecar | undefined,
  lookupCountry: (lat: number, lon: number) => string | null,
): PhotoMeta | null {
  const exifDate = (exif?.DateTimeOriginal ?? exif?.CreateDate ?? exif?.DateTime ?? exif?.ModifyDate)?.getTime();
  const sidecarDate = sidecar?.photoTakenTime?.timestamp ? Number(sidecar.photoTakenTime.timestamp) * 1000 : undefined;
  const takenAt = validDate(exifDate) ? exifDate : validDate(sidecarDate) ? sidecarDate : null;
  if (takenAt == null) return null;

  let lat: number | null = null;
  let lon: number | null = null;
  for (const c of [
    { lat: exif?.latitude, lon: exif?.longitude },
    sidecar?.geoData && { lat: sidecar.geoData.latitude, lon: sidecar.geoData.longitude },
    sidecar?.geoDataExif && { lat: sidecar.geoDataExif.latitude, lon: sidecar.geoDataExif.longitude },
  ]) {
    if (c && validCoords(c.lat, c.lon)) {
      lat = c.lat;
      lon = c.lon as number;
      break;
    }
  }

  return {
    sourceKey: hashKey(`${file.name.toLowerCase()}|${file.size}|${takenAt}`),
    source: 'file',
    takenAt,
    lat,
    lon,
    country: lat != null && lon != null ? lookupCountry(lat, lon) : null,
  };
}

/** Busca el sidecar de Takeout de una foto entre los archivos .json seleccionados. */
export function sidecarNameCandidates(path: string): string[] {
  return [`${path}.json`, `${path}.supplemental-metadata.json`];
}
