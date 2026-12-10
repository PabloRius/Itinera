import { parse as parseExif } from 'exifr';

import { EXIF_PICK, hashKey, validCoords, type ExifSubset } from '@/lib/import/parse';
import type { PreparedImage } from '@/lib/types';

import { keepBlob } from './blob-store.web';

import { fillMissingDates, localKey, MAX_PHOTOS_PER_PICK, MAX_SIDE, paperPhoto, THUMB_SIDE, type PickResult } from './pick-common';

async function encode(bitmap: ImageBitmap, side: number, quality: number): Promise<{ blob: Blob; w: number; h: number } | null> {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  // WebP si el navegador sabe generarlo; si no, JPEG.
  let blob = await toBlob('image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg');
  return blob ? { blob, w, h } : null;
}

/**
 * Abre una foto HEIC/HEIF del iPhone en navegadores que no la entienden (Chrome, Firefox).
 * El conversor pesa ~3 MB: se descarga solo la primera vez que hace falta.
 */
async function decodeHeic(file: File): Promise<ImageBitmap | null> {
  try {
    const { heicTo, isHeic } = await import('heic-to/csp');
    if (!(await isHeic(file))) return null;
    return await heicTo({ blob: file, type: 'bitmap' });
  } catch {
    return null;
  }
}

/** Reduce la foto en el navegador (copia + miniatura). Null si no sabe abrirla. */
async function prepare(file: File): Promise<PreparedImage | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const heic = await decodeHeic(file);
    if (!heic) return null;
    bitmap = heic;
  }
  try {
    const big = await encode(bitmap, MAX_SIDE, 0.82);
    if (!big) return null;
    const thumb = await encode(bitmap, THUMB_SIDE, 0.75);
    return {
      uri: keepBlob(big.blob),
      mime: big.blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg',
      width: big.w,
      height: big.h,
      // Mismo formato que la grande (se suben con el mismo tipo).
      thumbUri: thumb && thumb.blob.type === big.blob.type ? keepBlob(thumb.blob) : null,
    };
  } finally {
    bitmap.close();
  }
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

/**
 * Foto de una foto en papel. En el móvil abre la cámara; en el ordenador, el selector.
 * Se ignoran la fecha y el GPS de la cámara (son de hoy y de casa, no del viaje).
 */
export function takePaperPhoto(): Promise<PickResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const image = await prepare(file);
      if (!image) return resolve({ photos: [], failed: [file.name] });
      resolve({ photos: [paperPhoto(image)], failed: [] });
    });
    input.click();
  });
}
