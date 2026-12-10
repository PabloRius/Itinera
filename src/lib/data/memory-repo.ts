import { buildTrips, heatPoints, mergeTrips, summarizeTrip, tripTitle } from '@/lib/trips/build';
import { readImageBytes } from '@/lib/media/bytes';
import type { BBox, MapPhoto, NewPhoto, PhotoMeta, Trip, TripPhoto, Wish } from '@/lib/types';

import type { LibraryRepo, LibrarySnapshot, ShareResult, TripDates, TripInvite, TripPerson, VisitedCountry } from './repo';

type StoredPhoto = PhotoMeta & { id: string; tripId: string | null; url: string | null; thumbUrl?: string | null; kind?: 'photo' | 'place'; label?: string | null };
type ManualTrip = { id: string; title: string; dates: TripDates | null };

/** Repositorio en memoria: modo ejemplo, sin cuenta ni servidor. Se pierde al recargar. */
export class MemoryRepo implements LibraryRepo {
  readonly kind = 'demo' as const;
  private photos = new Map<string, StoredPhoto>();
  private manual = new Map<string, ManualTrip>();
  private seq = 0;
  private wishList: Wish[] = [];
  /** Demo: personas con las que se ha compartido cada viaje (no hay otras cuentas de verdad). */
  private shares = new Map<string, TripPerson[]>();

  constructor(seed: PhotoMeta[] = []) {
    for (const p of seed) this.photos.set(p.sourceKey, { ...p, id: String(++this.seq), tripId: null, url: null });
  }

  async load(): Promise<LibrarySnapshot> {
    const all = [...this.photos.values()];
    const loose = all.filter((p) => p.tripId == null);
    const snap = snapshotFrom(all);
    snap.trips = mergeTrips(this.manualTrips(all), buildTrips(loose).trips);
    return snap;
  }

  private manualTrips(all: StoredPhoto[]): Trip[] {
    return [...this.manual.values()].map((m) => {
      const photos = all.filter((p) => p.tripId === m.id).sort((a, b) => a.takenAt - b.takenAt);
      return {
        id: m.id,
        title: m.title,
        ...summarizeTrip(photos),
        ...(m.dates ?? {}),
        manual: true,
        manualDates: m.dates != null,
        ownerId: 'demo',
        sharing: this.shares.get(m.id)?.length ? 'owner' : null,
        coverUrl: (() => {
          const c = photos.find((p) => p.url);
          return c ? (c.thumbUrl ?? c.url) : null;
        })(),
      };
    });
  }

  async addPhotos(photos: PhotoMeta[]) {
    let added = 0;
    for (const p of photos) {
      if (this.photos.has(p.sourceKey)) continue;
      this.photos.set(p.sourceKey, { ...p, id: String(++this.seq), tripId: null, url: null });
      added++;
    }
    return { added };
  }

  async rebuildTrips() {
    // En memoria los viajes se calculan al cargar.
  }

  async heatBetween(startAt: number, endAt: number, cell?: number) {
    return heatPoints([...this.photos.values()].filter((p) => p.takenAt >= startAt && p.takenAt <= endAt), cell);
  }

  async heatIn(box: BBox, range?: { from: number; to: number } | null) {
    return heatPoints(
      [...this.photos.values()].filter(
        (p) =>
          p.lat != null &&
          p.lon != null &&
          p.lat >= box.south &&
          p.lat <= box.north &&
          p.lon >= box.west &&
          p.lon <= box.east &&
          (!range || (p.takenAt >= range.from && p.takenAt <= range.to)),
      ),
      0.0005,
    );
  }

  async createTrip(title: string, photos: NewPhoto[], onProgress?: (done: number) => void, dates?: TripDates | null) {
    const id = `m${++this.seq}`;
    this.manual.set(id, { id, title: title.trim() || tripTitle(summarizeTrip(photos).countries), dates: dates ?? null });
    await this.addTripPhotos(id, photos, onProgress);
    return id;
  }

  async addTripPhotos(tripId: string, photos: NewPhoto[], onProgress?: (done: number) => void) {
    let done = 0;
    for (const p of photos) {
      // Lee la foto igual que la subida real, para que el modo ejemplo falle donde fallaría ella.
      if (p.image) await readImageBytes(p.image.uri);
      this.photos.set(p.sourceKey, {
        sourceKey: p.sourceKey,
        source: 'file',
        takenAt: p.takenAt,
        lat: p.lat,
        lon: p.lon,
        country: p.country,
        id: String(++this.seq),
        tripId,
        url: p.image?.uri ?? null,
        thumbUrl: p.image?.thumbUri ?? null,
        kind: p.kind ?? 'photo',
        label: p.label ?? null,
      });
      onProgress?.(++done);
    }
  }

  async tripPhotos(tripId: string): Promise<TripPhoto[]> {
    return [...this.photos.values()]
      .filter((p) => p.tripId === tripId)
      .sort((a, b) => a.takenAt - b.takenAt)
      .map(toTripPhoto);
  }

  async mapPhotos(): Promise<MapPhoto[]> {
    return [...this.photos.values()]
      .filter((p) => p.tripId != null && p.lat != null && p.lon != null)
      .map((p) => ({ id: p.id, lat: p.lat!, lon: p.lon!, t: p.takenAt, trip: p.tripId! }));
  }

  async photosByIds(ids: string[]): Promise<TripPhoto[]> {
    const want = new Set(ids);
    return [...this.photos.values()]
      .filter((p) => want.has(p.id))
      .sort((a, b) => a.takenAt - b.takenAt)
      .map(toTripPhoto);
  }

  async wishes() {
    return [...this.wishList];
  }

  async addWish(w: { title: string; note: string | null; lat: number; lon: number }) {
    const wish: Wish = { id: `w${++this.seq}`, title: w.title.trim(), note: w.note?.trim() || null, lat: w.lat, lon: w.lon, createdAt: Date.now() };
    this.wishList = [wish, ...this.wishList];
    return wish;
  }

  async updateWish(id: string, patch: { title?: string; note?: string | null; lat?: number; lon?: number }) {
    this.wishList = this.wishList.map((w) => (w.id === id ? { ...w, ...patch, title: (patch.title ?? w.title).trim() } : w));
  }

  async deleteWish(id: string) {
    this.wishList = this.wishList.filter((w) => w.id !== id);
  }

  async setTripDates(tripId: string, dates: TripDates | null) {
    const t = this.manual.get(tripId);
    if (t) t.dates = dates;
  }

  async setPhotoDate(photoId: string, takenAt: number) {
    const p = this.byId(photoId);
    if (p) p.takenAt = takenAt;
  }

  private byId(id: string): StoredPhoto | undefined {
    for (const p of this.photos.values()) if (p.id === id) return p;
    return undefined;
  }

  async setPhotoLocation(photoId: string, loc: { lat: number; lon: number; country: string | null } | null) {
    const p = this.byId(photoId);
    if (!p) return;
    p.lat = loc?.lat ?? null;
    p.lon = loc?.lon ?? null;
    p.country = loc?.country ?? null;
  }

  async deletePhoto(photoId: string) {
    const p = this.byId(photoId);
    if (p) this.photos.delete(p.sourceKey);
  }

  async renameTrip(tripId: string, title: string) {
    const t = this.manual.get(tripId);
    if (t) t.title = title.trim();
  }

  async deleteTrip(tripId: string) {
    this.manual.delete(tripId);
    this.shares.delete(tripId);
    for (const p of [...this.photos.values()]) if (p.tripId === tripId) this.photos.delete(p.sourceKey);
  }

  async tripPeople(tripId: string): Promise<TripPerson[]> {
    return [{ id: 'demo', email: 'tú (ejemplo)', owner: true, me: true, pending: false }, ...(this.shares.get(tripId) ?? [])];
  }

  async shareTrip(tripId: string, email: string): Promise<ShareResult> {
    const e = email.trim().toLowerCase();
    if (!this.manual.has(tripId)) return 'not_owner';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return 'invalid';
    // En el ejemplo nadie acepta: las invitaciones se quedan pendientes.
    const list = this.shares.get(tripId) ?? [];
    if (!list.some((p) => p.email === e)) this.shares.set(tripId, [...list, { id: null, email: e, owner: false, me: false, pending: true }]);
    return 'ok';
  }

  async removeFromTrip(tripId: string, person: TripPerson) {
    this.shares.set(tripId, (this.shares.get(tripId) ?? []).filter((p) => p.email !== person.email));
  }

  async invites(): Promise<TripInvite[]> {
    return [];
  }

  async acceptInvite() {}

  async declineInvite() {}

  async clear() {
    this.shares.clear();
    this.photos.clear();
    this.manual.clear();
    this.wishList = [];
  }
}

const toTripPhoto = (p: StoredPhoto): TripPhoto => ({
  id: p.id,
  tripId: p.tripId,
  takenAt: p.takenAt,
  lat: p.lat,
  lon: p.lon,
  country: p.country,
  url: p.url,
  thumbUrl: p.thumbUrl ?? null,
  kind: p.kind ?? 'photo',
  label: p.label ?? null,
});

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
