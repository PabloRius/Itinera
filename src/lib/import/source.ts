import { Asset, AssetField, MediaType, Query, requestPermissionsAsync } from 'expo-media-library';

import type { PhotoMeta } from '@/lib/types';

import { hashKey, validCoords } from './parse';
import { BATCH_SIZE, type PickedSource, type ScanProgress } from './scan-types';

export const sourceDescription =
  'Lee la fototeca de este teléfono. Las fotos no se suben: solo se leen la fecha y el lugar.';
export const pickLabel = 'Leer la fototeca';

const PAGE = 500;
const CONCURRENCY = 12;

/** Pide permiso a la fototeca. Devuelve null si se deniega. */
export async function pickSource(): Promise<PickedSource | null> {
  const perm = await requestPermissionsAsync();
  if (!perm.granted) return null;
  const total = (await new Query().eq(AssetField.MEDIA_TYPE, MediaType.IMAGE).exeForMetadata()).length;
  return { label: 'Fototeca', total, scan: (opts) => scanLibrary(total, opts) };
}

async function scanLibrary(
  total: number,
  { lookupCountry, onProgress, onBatch, signal }: Parameters<PickedSource['scan']>[0],
): Promise<ScanProgress> {
  const progress: ScanProgress = { scanned: 0, total, dated: 0, withGps: 0 };
  for (let offset = 0; offset < total && !signal.aborted; offset += PAGE) {
    const page = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
      .orderBy({ key: AssetField.CREATION_TIME, ascending: true })
      .offset(offset)
      .limit(PAGE)
      .exeForMetadata();

    const photos: PhotoMeta[] = [];
    let i = 0;
    const worker = async () => {
      while (i < page.length && !signal.aborted) {
        const meta = page[i++];
        progress.scanned++;
        if (meta.creationTime == null) continue;
        let loc: { latitude: number; longitude: number } | null = null;
        try {
          loc = await new Asset(meta.id).getLocation();
        } catch {
          loc = null;
        }
        const ok = loc != null && validCoords(loc.latitude, loc.longitude);
        photos.push({
          sourceKey: hashKey(`ios|${meta.id}`),
          source: 'ios',
          takenAt: meta.creationTime,
          lat: ok ? loc!.latitude : null,
          lon: ok ? loc!.longitude : null,
          country: ok ? lookupCountry(loc!.latitude, loc!.longitude) : null,
        });
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    progress.dated += photos.length;
    progress.withGps += photos.filter((p) => p.lat != null).length;
    for (let b = 0; b < photos.length; b += BATCH_SIZE) await onBatch(photos.slice(b, b + BATCH_SIZE));
    onProgress({ ...progress });
  }
  return progress;
}
