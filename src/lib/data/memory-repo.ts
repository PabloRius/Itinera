import { buildTrips, heatPoints } from '@/lib/trips/build';
import type { PhotoMeta } from '@/lib/types';

import type { LibraryRepo, LibrarySnapshot, VisitedCountry } from './repo';

/** Repositorio en memoria: modo demo, sin cuenta ni servidor. Se pierde al recargar. */
export class MemoryRepo implements LibraryRepo {
  readonly kind = 'demo' as const;
  private photos = new Map<string, PhotoMeta>();

  constructor(seed: PhotoMeta[] = []) {
    for (const p of seed) this.photos.set(p.sourceKey, p);
  }

  async load(): Promise<LibrarySnapshot> {
    return snapshotFrom([...this.photos.values()]);
  }

  async addPhotos(photos: PhotoMeta[]) {
    let added = 0;
    for (const p of photos) {
      if (this.photos.has(p.sourceKey)) continue;
      this.photos.set(p.sourceKey, p);
      added++;
    }
    return { added };
  }

  async heatBetween(startAt: number, endAt: number) {
    return heatPoints([...this.photos.values()].filter((p) => p.takenAt >= startAt && p.takenAt <= endAt));
  }

  async rebuildTrips() {
    // En memoria los viajes se calculan al cargar.
  }

  async clear() {
    this.photos.clear();
  }
}

export function snapshotFrom(photos: PhotoMeta[]): LibrarySnapshot {
  const { home, trips } = buildTrips(photos);
  const byCountry = new Map<string, VisitedCountry>();
  let geo = 0;
  let firstAt: number | null = null;
  let lastAt: number | null = null;
  for (const p of photos) {
    if (p.lat != null) geo++;
    firstAt = firstAt == null ? p.takenAt : Math.min(firstAt, p.takenAt);
    lastAt = lastAt == null ? p.takenAt : Math.max(lastAt, p.takenAt);
    if (!p.country) continue;
    const c = byCountry.get(p.country) ?? { code: p.country, photos: 0, firstAt: p.takenAt };
    c.photos++;
    c.firstAt = Math.min(c.firstAt, p.takenAt);
    byCountry.set(p.country, c);
  }
  return {
    home,
    trips,
    heat: heatPoints(photos),
    countries: [...byCountry.values()].sort((a, b) => b.photos - a.photos),
    stats: { total: photos.length, geo, firstAt, lastAt },
  };
}
