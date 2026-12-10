import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';

import { hashKey, validCoords } from '@/lib/import/parse';
import type { PreparedImage } from '@/lib/types';

import { fillMissingDates, localKey, MAX_PHOTOS_PER_PICK, MAX_SIDE, paperPhoto, parseExifDate, THUMB_SIDE, type PickResult } from './pick-common';

type Exif = Record<string, unknown>;

/** El EXIF llega distinto en iOS ({GPS}, {Exif}) y en Android (claves planas). */
function readGps(exif: Exif | null | undefined): { lat: number; lon: number } | null {
  if (!exif) return null;
  const gps = (exif['{GPS}'] as Exif | undefined) ?? exif;
  const lat = Number(gps.Latitude ?? gps.GPSLatitude);
  const lon = Number(gps.Longitude ?? gps.GPSLongitude);
  const latRef = String(gps.LatitudeRef ?? gps.GPSLatitudeRef ?? 'N');
  const lonRef = String(gps.LongitudeRef ?? gps.GPSLongitudeRef ?? 'E');
  const la = latRef === 'S' ? -Math.abs(lat) : lat;
  const lo = lonRef === 'W' ? -Math.abs(lon) : lon;
  return validCoords(la, lo) ? { lat: la, lon: lo } : null;
}

function readDate(exif: Exif | null | undefined): number | null {
  if (!exif) return null;
  const e = (exif['{Exif}'] as Exif | undefined) ?? exif;
  return parseExifDate(e.DateTimeOriginal) ?? parseExifDate(e.DateTimeDigitized) ?? parseExifDate(exif.DateTime);
}

async function resized(uri: string, width: number, height: number, side: number, compress: number) {
  const scale = Math.min(1, side / Math.max(width, height));
  const ctx = ImageManipulator.manipulate(uri);
  if (scale < 1) ctx.resize({ width: Math.round(width * scale) });
  const img = await ctx.renderAsync();
  return img.saveAsync({ format: SaveFormat.JPEG, compress });
}

async function prepare(uri: string, width: number, height: number): Promise<PreparedImage | null> {
  try {
    const big = await resized(uri, width, height, MAX_SIDE, 0.8);
    const thumb = await resized(uri, width, height, THUMB_SIDE, 0.7).catch(() => null);
    return { uri: big.uri, mime: 'image/jpeg', width: big.width, height: big.height, thumbUri: thumb?.uri ?? null };
  } catch {
    return null;
  }
}

/** Abre la fototeca del teléfono para elegir unas pocas fotos. */
export async function pickPhotos(lookupCountry: (lat: number, lon: number) => string | null): Promise<PickResult | null> {
  const res = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: MAX_PHOTOS_PER_PICK,
    exif: true,
    quality: 1,
  });
  if (res.canceled || res.assets.length === 0) return null;
  const failed: string[] = [];
  const items = await Promise.all(
    res.assets.map(async (a) => {
      const gps = readGps(a.exif);
      const image = await prepare(a.uri, a.width, a.height);
      if (!image) failed.push(a.fileName ?? 'foto');
      return {
        key: localKey(),
        sourceKey: hashKey(a.assetId ? `ios|${a.assetId}` : `${a.fileName}|${a.fileSize}|${a.width}x${a.height}`),
        name: a.fileName ?? 'Foto',
        takenAt: readDate(a.exif),
        lat: gps?.lat ?? null,
        lon: gps?.lon ?? null,
        country: gps ? lookupCountry(gps.lat, gps.lon) : null,
        locationSource: gps ? ('exif' as const) : null,
        image,
      };
    }),
  );
  return { photos: fillMissingDates(items), failed };
}

/**
 * Foto de una foto en papel con la cámara. Se ignoran la fecha y el GPS de la cámara
 * (son de hoy y de casa, no del viaje): se ponen a mano.
 */
export async function takePaperPhoto(): Promise<PickResult | null> {
  const perm = await requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Hace falta permiso para usar la cámara (Ajustes → Itinera → Cámara).');
  const res = await launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (res.canceled || res.assets.length === 0) return null;
  const a = res.assets[0];
  const image = await prepare(a.uri, a.width, a.height);
  if (!image) return { photos: [], failed: ['foto'] };
  return { photos: [paperPhoto(image)], failed: [] };
}
