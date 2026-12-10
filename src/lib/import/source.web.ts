import { parse as parseExif } from 'exifr';

import type { PhotoMeta } from '@/lib/types';

import { EXIF_PICK, isImageName, photoFromFile, sidecarNameCandidates, type ExifSubset, type TakeoutSidecar } from './parse';
import { BATCH_SIZE, type PickedSource, type ScanProgress } from './scan-types';

export const sourceDescription =
  'Elige la carpeta donde guardáis las fotos en el ordenador (sirve también una exportación de Google Fotos). Las fotos no se suben: solo se leen la fecha y el lugar.';
export const pickLabel = 'Elegir carpeta';

const CONCURRENCY = 8;

const pathOf = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;

/**
 * Abre el selector de carpeta del navegador. Debe llamarse directamente desde un toque/clic.
 * Devuelve null si se cancela.
 */
export function pickSource(): Promise<PickedSource | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) return resolve(null);
      const images = files.filter((f) => isImageName(f.name));
      const sidecars = new Map<string, File>();
      for (const f of files) if (f.name.endsWith('.json')) sidecars.set(pathOf(f), f);
      const folder = pathOf(files[0]).split('/')[0] || 'carpeta';
      resolve({
        label: folder,
        total: images.length,
        scan: (opts) => scanFiles(images, sidecars, opts),
      });
    });
    input.click();
  });
}

async function readSidecar(path: string, sidecars: Map<string, File>): Promise<TakeoutSidecar | undefined> {
  if (sidecars.size === 0) return undefined;
  for (const name of sidecarNameCandidates(path)) {
    const f = sidecars.get(name);
    if (!f) continue;
    try {
      return JSON.parse(await f.text()) as TakeoutSidecar;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function scanFiles(
  files: File[],
  sidecars: Map<string, File>,
  { lookupCountry, onProgress, onBatch, signal }: Parameters<PickedSource['scan']>[0],
): Promise<ScanProgress> {
  const progress: ScanProgress = { scanned: 0, total: files.length, dated: 0, withGps: 0 };
  let batch: PhotoMeta[] = [];
  let next = 0;
  let flushing = Promise.resolve();

  const flush = () => {
    if (batch.length === 0) return flushing;
    const out = batch;
    batch = [];
    // Los lotes se guardan en orden y de uno en uno; el escaneo sigue mientras tanto.
    flushing = flushing.then(() => onBatch(out));
    return flushing;
  };

  const worker = async () => {
    while (next < files.length && !signal.aborted) {
      const file = files[next++];
      let exif: ExifSubset | undefined;
      try {
        exif = await parseExif(file, { pick: EXIF_PICK });
      } catch {
        exif = undefined; // archivo dañado o formato sin EXIF: se intenta con el sidecar
      }
      const photo = photoFromFile(file, exif, await readSidecar(pathOf(file), sidecars), lookupCountry);
      progress.scanned++;
      if (photo) {
        progress.dated++;
        if (photo.lat != null) progress.withGps++;
        batch.push(photo);
        if (batch.length >= BATCH_SIZE) await flush();
      }
      if (progress.scanned % 50 === 0) onProgress({ ...progress });
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await flush();
  onProgress({ ...progress });
  return progress;
}
