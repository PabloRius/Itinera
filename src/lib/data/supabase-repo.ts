import type { SupabaseClient } from '@supabase/supabase-js';

import { buildTrips } from '@/lib/trips/build';
import type { HeatPoint, PhotoMeta } from '@/lib/types';

import type { LibraryRepo, LibrarySnapshot } from './repo';

const UPLOAD_BATCH = 1000;
const POINTS_PAGE = 20000;

export class SupabaseRepo implements LibraryRepo {
  readonly kind = 'supabase' as const;

  constructor(private readonly db: SupabaseClient) {}

  async load(): Promise<LibrarySnapshot> {
    const [profile, trips, heat, countries, stats] = await Promise.all([
      this.db.from('profiles').select('home_lat, home_lon').maybeSingle(),
      this.db.from('trips').select('*').order('start_at', { ascending: false }),
      this.db.rpc('heat_points'),
      this.db.rpc('visited_countries'),
      this.db.rpc('photo_stats').single(),
    ]);
    for (const r of [profile, trips, heat, countries, stats]) if (r.error) throw r.error;

    const s = stats.data as { total: number; geo: number; first_at: string | null; last_at: string | null };
    const p = profile.data;
    return {
      home: p?.home_lat != null && p.home_lon != null ? { lat: p.home_lat, lon: p.home_lon } : null,
      trips: (trips.data ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        startAt: Date.parse(t.start_at),
        endAt: Date.parse(t.end_at),
        photoCount: t.photo_count,
        geoPhotoCount: t.geo_photo_count,
        centerLat: t.center_lat,
        centerLon: t.center_lon,
        countries: t.countries,
      })),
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

  /** Descarga los puntos de todas las fotos, recalcula los viajes y los guarda. */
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

    // Sustituye los viajes automáticos; los editados a mano se respetan.
    const del = await this.db.from('trips').delete().eq('edited', false);
    if (del.error) throw del.error;
    const edited = await this.db.from('trips').select('id');
    if (edited.error) throw edited.error;
    const keep = new Set((edited.data ?? []).map((t) => t.id as string));
    const rows = trips
      .filter((t) => !keep.has(t.id))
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

  async clear() {
    const { data } = await this.db.auth.getUser();
    if (!data.user) return;
    for (const table of ['trips', 'photos'] as const) {
      const { error } = await this.db.from(table).delete().eq('user_id', data.user.id);
      if (error) throw error;
    }
  }
}
