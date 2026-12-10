import { parse as parseExif } from 'exifr';

import { EXIF_PICK, hashKey, validCoords, type ExifSubset } from '@/lib/import/parse';
import type { PreparedImage } from '@/lib/types';

import { keepBlob } from './blob-store.web';

import { fillMissingDates, localKey, MAX_PHOTOS_PER_PICK, MAX_SIDE, type PickResult } from './pick-common';

/** Reduce la foto en el navegador. Devuelve null si el navegador no sabe abrirla (p. ej. HEIC en Chrome). */
async function prepare(file: File): Promise<PreparedImage | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82));
  // WebP si el navegador sabe generarlo; si no, JPEG.
  let blob = await toBlob('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg');
  if (!blob) return null;
  return { uri: keepBlob(blob), mime: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg', width: w, height: h };
}

/** Abre el selector de fotos. Debe llamarse directamente desde un clic. */
export function pickPhotos(lookupCountry: (lat: number, lon: number) => string | null): Promise<PickResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/*';
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', async () => {
      const files = Array.from(input.files ?? []).slice(0, MAX_PHOTOS_PER_PICK);
      if (files.length === 0) return resolve(null);
      const failed: string[] = [];
      const items = await Promise.all(
        files.map(async (file) => {
          let exif: ExifSubset | undefined;
          try {
            exif = await parseExif(file, { pick: EXIF_PICK });
          } catch {
            exif = undefined;
          }
          const image = await prepare(file);
          if (!image) failed.push(file.name);
          const date = (exif?.DateTimeOriginal ?? exif?.CreateDate ?? exif?.DateTime)?.getTime() ?? null;
          const gps = validCoords(exif?.latitude, exif?.longitude);
          const lat = gps ? exif!.latitude! : null;
          const lon = gps ? exif!.longitude! : null;
          return {
            key: localKey(),
            sourceKey: hashKey(`${file.name.toLowerCase()}|${file.size}|${date ?? file.lastModified}`),
            name: file.name,
            // Sin fecha EXIF, la del archivo suele ser la de la copia: mejor la de las otras fotos.
            takenAt: date,
            lat,
            lon,
            country: lat != null && lon != null ? lookupCountry(lat, lon) : null,
            locationSource: gps ? ('exif' as const) : null,
            image,
          };
        }),
      );
      resolve({ photos: fillMissingDates(items), failed });
    });
    input.click();
  });
}
