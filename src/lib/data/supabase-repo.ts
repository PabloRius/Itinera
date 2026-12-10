import type { SupabaseClient } from '@supabase/supabase-js';

import { hashKey } from '@/lib/import/parse';
import { readImageBytes } from '@/lib/media/bytes';
import { buildTrips, dropOverlapping, summarizeTrip, tripTitle } from '@/lib/trips/build';
import type { BBox, HeatPoint, MapPhoto, NewPhoto, PhotoMeta, Trip, TripPhoto } from '@/lib/types';

import type { LibraryRepo, LibrarySnapshot, TripDates } from './repo';

const UPLOAD_BATCH = 1000;
const POINTS_PAGE = 20000;
const BUCKET = 'photos';
/** Las URL firmadas caducan: lo justo para una sesión de uso. */
const SIGNED_TTL = 60 * 60;

type TripRow = {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  photo_count: number;
  geo_photo_count: number;
  center_lat: number;
  center_lon: number;
  countries: string[];
  manual: boolean;
  manual_dates: boolean;
};

type PhotoRow = {
  id: number;
  trip_id: string | null;
  taken_at: string;
  lat: number | null;
  lon: number | null;
  country: string | null;
  storage_path: string | null;
};

export class SupabaseRepo implements LibraryRepo {
  readonly kind = 'supabase' as const;

  constructor(private readonly db: SupabaseClient) {}

  private async userId(): Promise<string> {
    const { data } = await this.db.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Sesión caducada: vuelve a entrar.');
    return id;
  }

  private async sign(paths: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (paths.length === 0) return out;
    const { data, error } = await this.db.storage.from(BUCKET).createSignedUrls(paths, SIGNED_TTL);
    if (error) throw error;
    for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
    return out;
  }

  async load(): Promise<LibrarySnapshot> {
    const [profile, trips, heat, countries, stats, covers] = await Promise.all([
      this.db.from('profiles').select('home_lat, home_lon').maybeSingle(),
      this.db.from('trips').select('*').order('start_at', { ascending: false }),
      this.db.rpc('heat_points'),
      this.db.rpc('visited_countries'),
      this.db.rpc('photo_stats').single(),
      this.db
        .from('photos')
        .select('trip_id, storage_path')
        .not('trip_id', 'is', null)
        .not('storage_path', 'is', null)
        .order('taken_at'),
    ]);
    for (const r of [profile, trips, heat, countries, stats, covers]) if (r.error) throw r.error;

    // Portada = primera foto guardada de cada viaje manual.
    const coverPath = new Map<string, string>();
    for (const c of covers.data as { trip_id: string; storage_path: string }[]) {
      if (!coverPath.has(c.trip_id)) coverPath.set(c.trip_id, c.storage_path);
    }
    const signed = await this.sign([...coverPath.values()]);

    const s = stats.data as { total: number; geo: number; first_at: string | null; last_at: string | null };
    const p = profile.data;
    return {
      home: p?.home_lat != null && p.home_lon != null ? { lat: p.home_lat, lon: p.home_lon } : null,
      trips: (trips.data as TripRow[]).map(
        (t): Trip => ({
          id: t.id,
          title: t.title,
          startAt: Date.parse(t.start_at),
          endAt: Date.parse(t.end_at),
          photoCount: t.photo_count,
          geoPhotoCount: t.geo_photo_count,
          centerLat: t.center_lat,
          centerLon: t.center_lon,
          countries: t.countries,
          manual: t.manual,
          manualDates: t.manual_dates,
          coverUrl: signed.get(coverPath.get(t.id) ?? '') ?? null,
        }),
      ),
      heat: heat.data as HeatPoint[],
      countries: (countries.data as { country: string; n: number; first_at: string }[])
        .map((c) => ({ code: c.country, photos: c.n, firstAt: Date.parse(c.first_at) }))
        .sort((a, b) => b.photos - a.photos),
      stats: {
        total: s.total,
        geo: s.geo,
        firstAt: s.first_at ? Date.parse(s.first_at) : null,
        lastAt: s.last_at ? Date.parse(s.last_at) : null,
      },
    };
  }

  async addPhotos(photos: PhotoMeta[]) {
    let added = 0;
    for (let i = 0; i < photos.length; i += UPLOAD_BATCH) {
      const rows = photos.slice(i, i + UPLOAD_BATCH).map((p) => ({
        source: p.source,
        source_key: p.sourceKey,
        taken_at: new Date(p.takenAt).toISOString(),
        lat: p.lat,
        lon: p.lon,
        country: p.country,
      }));
      const { data, error } = await this.db
        .from('photos')
        .upsert(rows, { onConflict: 'user_id,source_key', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;
      added += data?.length ?? 0;
    }
    return { added };
  }

  /** Descarga los puntos de las fotos sueltas, recalcula los viajes automáticos y los guarda. */
  async rebuildTrips(onProgress?: (loaded: number) => void) {
    const all: PhotoMeta[] = [];
    let afterTs = '-infinity';
    let afterId = 0;
    for (;;) {
      const { data, error } = await this.db.rpc('photo_points', {
        after_ts: afterTs,
        after_id: afterId,
        max_rows: POINTS_PAGE,
      });
      if (error) throw error;
      const rows = data as [number, number, number | null, number | null, string | null][];
      for (const [id, t, lat, lon, country] of rows) {
        all.push({ sourceKey: String(id), source: 'file', takenAt: t, lat, lon, country });
      }
      onProgress?.(all.length);
      if (rows.length < POINTS_PAGE) break;
      const last = rows[rows.length - 1];
      afterTs = new Date(last[1]).toISOString();
      afterId = last[0];
    }

    const profile = await this.db.from('profiles').select('home_lat, home_lon').maybeSingle();
    const p = profile.data;
    const home = p?.home_lat != null && p.home_lon != null ? { lat: p.home_lat, lon: p.home_lon } : null;
    const { trips } = buildTrips(all, { home });

    // Sustituye los viajes automáticos; los manuales y editados se respetan y tapan a los
    // automáticos de las mismas fechas.
    const del = await this.db.from('trips').delete().eq('edited', false);
    if (del.error) throw del.error;
    const kept = await this.db.from('trips').select('id, start_at, end_at');
    if (kept.error) throw kept.error;
    const keptTrips = (kept.data ?? []).map((t) => ({ id: t.id as string, startAt: Date.parse(t.start_at), endAt: Date.parse(t.end_at) }));
    const keepIds = new Set(keptTrips.map((t) => t.id));
    const rows = dropOverlapping(trips, keptTrips)
      .filter((t) => !keepIds.has(t.id))
      .map((t) => ({
        id: t.id,
        title: t.title,
        start_at: new Date(t.startAt).toISOString(),
        end_at: new Date(t.endAt).toISOString(),
        photo_count: t.photoCount,
        geo_photo_count: t.geoPhotoCount,
        center_lat: t.centerLat,
        center_lon: t.centerLon,
        countries: t.countries,
      }));
    for (let i = 0; i < rows.length; i += UPLOAD_BATCH) {
      const { error } = await this.db.from('trips').insert(rows.slice(i, i + UPLOAD_BATCH));
      if (error) throw error;
    }
  }

  async heatBetween(startAt: number, endAt: number): Promise<HeatPoint[]> {
    const { data, error } = await this.db.rpc('heat_points', {
      cell: 0.002,
      from_ts: new Date(startAt).toISOString(),
      to_ts: new Date(endAt).toISOString(),
    });
    if (error) throw error;
    return data as HeatPoint[];
  }

  async heatIn(box: BBox): Promise<HeatPoint[]> {
    const { data, error } = await this.db.rpc('heat_in_box', box);
    if (error) throw error;
    return data as HeatPoint[];
  }

  // ── Viajes manuales ──

  async createTrip(title: string, photos: NewPhoto[], onProgress?: (done: number) => void, dates?: TripDates | null) {
    const id = `m${hashKey(`${Date.now()}|${Math.random()}`).slice(0, 14)}`;
    const s = summarizeTrip(photos);
    const { error } = await this.db.from('trips').insert({
      id,
      title: title.trim() || tripTitle(s.countries),
      start_at: new Date(dates?.startAt ?? s.startAt).toISOString(),
      end_at: new Date(dates?.endAt ?? s.endAt).toISOString(),
      // Solo si hay fechas a mano: así crear viajes funciona aunque falte esa migración.
      ...(dates ? { manual_dates: true } : {}),
      photo_count: 0,
      geo_photo_count: 0,
      center_lat: s.centerLat,
      center_lon: s.centerLon,
      countries: s.countries,
      manual: true,
      edited: true,
    });
    if (error) throw error;
    let saved = 0;
    try {
      await this.addTripPhotos(id, photos, (n) => {
        saved = n;
        onProgress?.(n);
      });
    } catch (e) {
      // Si no se ha guardado ninguna foto, no dejamos un viaje vacío.
      if (saved === 0) await this.db.from('trips').delete().eq('id', id);
      throw e;
    }
    return id;
  }

  async addTripPhotos(tripId: string, photos: NewPhoto[], onProgress?: (done: number) => void) {
    const uid = await this.userId();
    let done = 0;
    try {
      await this.savePhotos(uid, tripId, photos, () => onProgress?.(++done));
    } finally {
      // Aunque falle a medias, el viaje refleja las fotos que sí se guardaron.
      if (done > 0) await this.refreshTrip(tripId);
    }
  }

  private async savePhotos(uid: string, tripId: string, photos: NewPhoto[], onSaved: () => void) {
    for (const p of photos) {
      let path: string | null = null;
      if (p.image) {
        path = `${uid}/${tripId}/${hashKey(`${p.sourceKey}|${Date.now()}|${Math.random()}`)}.${p.image.mime === 'image/webp' ? 'webp' : 'jpg'}`;
        const bytes = await readImageBytes(p.image.uri);
        const up = await this.db.storage.from(BUCKET).upload(path, bytes, { contentType: p.image.mime, upsert: false });
        if (up.error) throw up.error;
      }
      const { error } = await this.db.from('photos').upsert(
        {
          source: 'file',
          source_key: p.sourceKey,
          taken_at: new Date(p.takenAt).toISOString(),
          lat: p.lat,
          lon: p.lon,
          country: p.country,
          trip_id: tripId,
          storage_path: path,
          location_source: p.locationSource,
          width: p.image?.width ?? null,
          height: p.image?.height ?? null,
        },
        // Si ya estaba (importación masiva), se asocia al viaje y gana la versión nueva.
        { onConflict: 'user_id,source_key' },
      );
      if (error) {
        if (path) await this.db.storage.from(BUCKET).remove([path]);
        throw error;
      }
      onSaved();
    }
  }

  /** Recalcula fechas (si no son a mano), centro y países de un viaje manual a partir de sus fotos. */
  private async refreshTrip(tripId: string) {
    const [{ data, error }, trip] = await Promise.all([
      this.db.from('photos').select('taken_at, lat, lon, country').eq('trip_id', tripId),
      // '*' y no 'manual_dates': si falta la columna (migración pendiente) no debe romper.
      this.db.from('trips').select('*').eq('id', tripId).maybeSingle(),
    ]);
    if (error) throw error;
    if (trip.error) throw trip.error;
    const photos = (data ?? []).map((r) => ({ takenAt: Date.parse(r.taken_at), lat: r.lat, lon: r.lon, country: r.country }));
    if (photos.length === 0) return;
    const s = summarizeTrip(photos);
    const dates = trip.data?.manual_dates ? {} : { start_at: new Date(s.startAt).toISOString(), end_at: new Date(s.endAt).toISOString() };
    const up = await this.db
      .from('trips')
      .update({
        ...dates,
        photo_count: s.photoCount,
        geo_photo_count: s.geoPhotoCount,
        center_lat: s.centerLat,
        center_lon: s.centerLon,
        countries: s.countries,
        updated_at: new Date().toISOString(),
      })
      .eq('id', tripId);
    if (up.error) throw up.error;
  }

  async tripPhotos(tripId: string): Promise<TripPhoto[]> {
    const { data, error } = await this.db
      .from('photos')
      .select('id, trip_id, taken_at, lat, lon, country, storage_path')
      .eq('trip_id', tripId)
      .order('taken_at');
    if (error) throw error;
    return this.withUrls(data as PhotoRow[]);
  }

  async setPhotoLocation(photoId: string, loc: { lat: number; lon: number; country: string | null } | null) {
    const { data, error } = await this.db
      .from('photos')
      .update({ lat: loc?.lat ?? null, lon: loc?.lon ?? null, country: loc?.country ?? null, location_source: loc ? 'manual' : null })
      .eq('id', Number(photoId))
      .select('trip_id')
      .single();
    if (error) throw error;
    if (data?.trip_id) await this.refreshTrip(data.trip_id);
  }

  async deletePhoto(photoId: string) {
    const { data, error } = await this.db
      .from('photos')
      .delete()
      .eq('id', Number(photoId))
      .select('trip_id, storage_path')
      .single();
    if (error) throw error;
    if (data?.storage_path) await this.db.storage.from(BUCKET).remove([data.storage_path]);
    if (data?.trip_id) await this.refreshTrip(data.trip_id);
  }

  async renameTrip(tripId: string, title: string) {
    const { error } = await this.db.from('trips').update({ title: title.trim(), edited: true }).eq('id', tripId);
    if (error) throw error;
  }

  async setTripDates(tripId: string, dates: TripDates | null) {
    const { error } = await this.db
      .from('trips')
      .update(
        dates
          ? { start_at: new Date(dates.startAt).toISOString(), end_at: new Date(dates.endAt).toISOString(), manual_dates: true, edited: true }
          : { manual_dates: false },
      )
      .eq('id', tripId);
    if (error) throw error;
    if (!dates) await this.refreshTrip(tripId);
  }

  async setPhotoDate(photoId: string, takenAt: number) {
    const { data, error } = await this.db
      .from('photos')
      .update({ taken_at: new Date(takenAt).toISOString() })
      .eq('id', Number(photoId))
      .select('trip_id')
      .single();
    if (error) throw error;
    if (data?.trip_id) await this.refreshTrip(data.trip_id);
  }

  async mapPhotos(): Promise<MapPhoto[]> {
    const out: MapPhoto[] = [];
    const PAGE = 1000; // tope de filas por petición de PostgREST
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.db
        .from('photos')
        .select('id, lat, lon')
        .not('trip_id', 'is', null)
        .not('lat', 'is', null)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data ?? []) out.push({ id: String(r.id), lat: r.lat as number, lon: r.lon as number });
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  async photosByIds(ids: string[]): Promise<TripPhoto[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.db
      .from('photos')
      .select('id, trip_id, taken_at, lat, lon, country, storage_path')
      .in('id', ids.map(Number))
      .order('taken_at');
    if (error) throw error;
    return this.withUrls(data as PhotoRow[]);
  }

  private async withUrls(rows: PhotoRow[]): Promise<TripPhoto[]> {
    const signed = await this.sign(rows.flatMap((r) => (r.storage_path ? [r.storage_path] : [])));
    return rows.map((r) => ({
      id: String(r.id),
      tripId: r.trip_id,
      takenAt: Date.parse(r.taken_at),
      lat: r.lat,
      lon: r.lon,
      country: r.country,
      url: r.storage_path ? (signed.get(r.storage_path) ?? null) : null,
    }));
  }

  async deleteTrip(tripId: string) {
    // Las fotos de un viaje manual (y sus copias) se borran con él.
    const { data, error } = await this.db.from('photos').delete().eq('trip_id', tripId).select('storage_path');
    if (error) throw error;
    const paths = (data ?? []).flatMap((r) => (r.storage_path ? [r.storage_path as string] : []));
    if (paths.length) await this.db.storage.from(BUCKET).remove(paths);
    const del = await this.db.from('trips').delete().eq('id', tripId);
    if (del.error) throw del.error;
  }

  async clear() {
    const uid = await this.userId();
    const { data } = await this.db.from('photos').select('storage_path').not('storage_path', 'is', null);
    const paths = (data ?? []).map((r) => r.storage_path as string);
    for (let i = 0; i < paths.length; i += 100) await this.db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    for (const table of ['photos', 'trips'] as const) {
      const { error } = await this.db.from(table).delete().eq('user_id', uid);
      if (error) throw error;
    }
  }
}
