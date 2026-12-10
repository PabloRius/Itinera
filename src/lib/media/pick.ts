import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { hashKey, validCoords } from '@/lib/import/parse';
import type { PreparedImage } from '@/lib/types';

import { fillMissingDates, localKey, MAX_PHOTOS_PER_PICK, MAX_SIDE, parseExifDate, type PickResult } from './pick-common';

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

async function prepare(uri: string, width: number, height: number): Promise<PreparedImage | null> {
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const ctx = ImageManipulator.manipulate(uri);
    if (scale < 1) ctx.resize({ width: Math.round(width * scale) });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    return { uri: out.uri, mime: 'image/jpeg', width: out.width, height: out.height };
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
