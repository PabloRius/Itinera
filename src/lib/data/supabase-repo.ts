import type { SupabaseClient } from '@supabase/supabase-js';

import { hashKey } from '@/lib/import/parse';
import { readImageBytes } from '@/lib/media/bytes';
import { buildTrips, dropOverlapping, summarizeTrip, tripTitle } from '@/lib/trips/build';
import type { BBox, HeatPoint, MapPhoto, NewPhoto, PhotoMeta, Trip, TripPhoto, Wish } from '@/lib/types';

import type { LibraryRepo, LibrarySnapshot, ShareResult, TripDates, TripInvite, TripPerson } from './repo';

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
  user_id: string;
};

type PhotoRow = {
  id: number;
  trip_id: string | null;
  taken_at: string;
  lat: number | null;
  lon: number | null;
  country: string | null;
  storage_path: string | null;
  source: string;
  label?: string | null;
  thumb_path?: string | null;
};

type WishRow = { id: number; title: string; note: string | null; lat: number; lon: number; created_at: string };
const toWish = (r: WishRow): Wish => ({ id: String(r.id), title: r.title, note: r.note, lat: r.lat, lon: r.lon, createdAt: Date.parse(r.created_at) });

/** Columnas de una foto para enseñarla. '*' para no romper si falta alguna migración nueva. */
const PHOTO_COLS = '*';

/** Rutas de archivos (copia y miniatura) de unas filas de fotos. */
const filesOf = (rows: { storage_path?: string | null; thumb_path?: string | null }[]) =>
  rows.flatMap((r) => [r.storage_path, r.thumb_path].filter((x): x is string => !!x));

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
    const uid = await this.userId();
    const [profile, trips, heat, countries, stats, covers, members, invited] = await Promise.all([
      this.db.from('profiles').select('home_lat, home_lon').maybeSingle(),
      this.db.from('trips').select('*').order('start_at', { ascending: false }),
      this.db.rpc('heat_points'),
      this.db.rpc('visited_countries'),
      this.db.rpc('photo_stats').single(),
      this.db
        .from('photos')
        .select('*')
        .not('trip_id', 'is', null)
        .not('storage_path', 'is', null)
        .order('taken_at'),
      // Viajes compartidos (por mí o conmigo). Si falta la migración, se ignora.
      this.db.from('trip_members').select('owner_id, trip_id'),
      this.db.from('trip_invites').select('owner_id, trip_id'),
    ]);
    for (const r of [profile, trips, heat, countries, stats, covers]) if (r.error) throw r.error;
    const sharedByMe = new Set(
      [
        ...((members.error ? [] : members.data) as { owner_id: string; trip_id: string }[]),
        ...((invited.error ? [] : invited.data) as { owner_id: string; trip_id: string }[]),
      ]
        .filter((m) => m.owner_id === uid)
        .map((m) => m.trip_id),
    );

    // Portada = primera foto guardada de cada viaje manual.
    const coverPath = new Map<string, string>();
    for (const c of covers.data as { trip_id: string; storage_path: string; thumb_path?: string | null }[]) {
      if (!coverPath.has(c.trip_id)) coverPath.set(c.trip_id, c.thumb_path ?? c.storage_path);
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
          ownerId: t.user_id,
          sharing: t.user_id !== uid ? 'guest' : sharedByMe.has(t.id) ? 'owner' : null,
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

  async heatBetween(startAt: number, endAt: number, cell = 0.002): Promise<HeatPoint[]> {
    const { data, error } = await this.db.rpc('heat_points', {
      cell,
      from_ts: new Date(startAt).toISOString(),
      to_ts: new Date(endAt).toISOString(),
    });
    if (error) throw error;
    return data as HeatPoint[];
  }

  async heatIn(box: BBox, range?: { from: number; to: number } | null): Promise<HeatPoint[]> {
    const args = range ? { ...box, from_ts: new Date(range.from).toISOString(), to_ts: new Date(range.to).toISOString() } : box;
    const { data, error } = await this.db.rpc('heat_in_box', args);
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

  /** Dueño de un viaje (yo, o quien me lo ha compartido). */
  private async tripOwner(tripId: string): Promise<string> {
    const { data, error } = await this.db.from('trips').select('user_id').eq('id', tripId).single();
    if (error) throw error;
    return data.user_id as string;
  }

  async addTripPhotos(tripId: string, photos: NewPhoto[], onProgress?: (done: number) => void) {
    const [uid, owner] = await Promise.all([this.userId(), this.tripOwner(tripId)]);
    let done = 0;
    try {
      await this.savePhotos(uid, owner, tripId, photos, () => onProgress?.(++done));
    } finally {
      // Aunque falle a medias, el viaje refleja las fotos que sí se guardaron.
      if (done > 0) await this.refreshTrip(tripId);
    }
  }

  private async upload(path: string, uri: string, mime: string) {
    const bytes = await readImageBytes(uri);
    const up = await this.db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
    if (up.error) throw up.error;
  }

  /**
   * Guarda fotos en un viaje. Todo va a nombre del dueño del viaje (filas y carpeta), también
   * si las añade una persona invitada; la base de datos anota en added_by quién las subió.
   */
  private async savePhotos(uid: string, owner: string, tripId: string, photos: NewPhoto[], onSaved: () => void) {
    const guest = uid !== owner;
    for (const p of photos) {
      const uploaded: string[] = [];
      let path: string | null = null;
      let thumb: string | null = null;
      try {
        if (p.image) {
          const base = `${owner}/${tripId}/${hashKey(`${p.sourceKey}|${Date.now()}|${Math.random()}`)}`;
          const ext = p.image.mime === 'image/webp' ? 'webp' : 'jpg';
          path = `${base}.${ext}`;
          await this.upload(path, p.image.uri, p.image.mime);
          uploaded.push(path);
          if (p.image.thumbUri) {
            thumb = `${base}-mini.${ext}`;
            await this.upload(thumb, p.image.thumbUri, p.image.mime);
            uploaded.push(thumb);
          }
        }
        const isPlace = p.kind === 'place';
        const { error } = await this.db.from('photos').upsert(
          {
            user_id: owner,
            source: isPlace ? 'place' : 'file',
            // Un invitado no debe chocar con las fotos sueltas del dueño (misma foto, mismo hash).
            source_key: guest ? hashKey(`${p.sourceKey}|${uid}`) : p.sourceKey,
            taken_at: new Date(p.takenAt).toISOString(),
            lat: p.lat,
            lon: p.lon,
            country: p.country,
            trip_id: tripId,
            storage_path: path,
            location_source: p.locationSource,
            width: p.image?.width ?? null,
            height: p.image?.height ?? null,
            // Solo se envían si hay valor: así funciona aunque falte la migración de la 4.ª iteración.
            ...(thumb ? { thumb_path: thumb } : {}),
            ...(isPlace ? { label: p.label ?? null } : {}),
          },
          // Si ya estaba (importación masiva), se asocia al viaje y gana la versión nueva.
          { onConflict: 'user_id,source_key' },
        );
        if (error) throw error;
      } catch (e) {
        if (uploaded.length) await this.db.storage.from(BUCKET).remove(uploaded);
        throw e;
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
      .select(PHOTO_COLS)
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
      .select('*')
      .single();
    if (error) throw error;
    const files = data ? filesOf([data]) : [];
    if (files.length) await this.db.storage.from(BUCKET).remove(files);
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
        .select('id, lat, lon, taken_at, trip_id')
        .not('trip_id', 'is', null)
        .not('lat', 'is', null)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data ?? []) out.push({ id: String(r.id), lat: r.lat as number, lon: r.lon as number, t: Date.parse(r.taken_at as string), trip: String(r.trip_id) });
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  async photosByIds(ids: string[]): Promise<TripPhoto[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.db
      .from('photos')
      .select(PHOTO_COLS)
      .in('id', ids.map(Number))
      .order('taken_at');
    if (error) throw error;
    return this.withUrls(data as PhotoRow[]);
  }

  private async withUrls(rows: PhotoRow[]): Promise<TripPhoto[]> {
    const signed = await this.sign(filesOf(rows));
    return rows.map((r) => ({
      id: String(r.id),
      tripId: r.trip_id,
      takenAt: Date.parse(r.taken_at),
      lat: r.lat,
      lon: r.lon,
      country: r.country,
      url: r.storage_path ? (signed.get(r.storage_path) ?? null) : null,
      thumbUrl: r.thumb_path ? (signed.get(r.thumb_path) ?? null) : null,
      kind: r.source === 'place' ? 'place' : 'photo',
      label: r.label ?? null,
    }));
  }

  // ── Sitios pendientes ──

  async wishes(): Promise<Wish[]> {
    const { data, error } = await this.db.from('wishes').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return (data as WishRow[]).map(toWish);
  }

  async addWish(w: { title: string; note: string | null; lat: number; lon: number }): Promise<Wish> {
    const { data, error } = await this.db
      .from('wishes')
      .insert({ title: w.title.trim().slice(0, 120), note: w.note?.trim() || null, lat: w.lat, lon: w.lon })
      .select('*')
      .single();
    if (error) throw error;
    return toWish(data as WishRow);
  }

  async updateWish(id: string, patch: { title?: string; note?: string | null; lat?: number; lon?: number }) {
    const row: Record<string, unknown> = { ...patch };
    if (patch.title != null) row.title = patch.title.trim().slice(0, 120);
    if (patch.note !== undefined) row.note = patch.note?.trim() || null;
    const { error } = await this.db.from('wishes').update(row).eq('id', Number(id));
    if (error) throw error;
  }

  async deleteWish(id: string) {
    const { error } = await this.db.from('wishes').delete().eq('id', Number(id));
    if (error) throw error;
  }

  async deleteTrip(tripId: string) {
    // Solo quien lo creó; el invitado «se sale» con removeFromTrip.
    if ((await this.tripOwner(tripId)) !== (await this.userId())) throw new Error('Solo quien creó el viaje puede borrarlo.');
    // Las fotos de un viaje manual (y sus copias) se borran con él.
    const { data, error } = await this.db.from('photos').delete().eq('trip_id', tripId).select('*');
    if (error) throw error;
    const paths = filesOf(data ?? []);
    if (paths.length) await this.db.storage.from(BUCKET).remove(paths);
    const del = await this.db.from('trips').delete().eq('id', tripId);
    if (del.error) throw del.error;
  }

  async clear() {
    const uid = await this.userId();
    // Solo lo mío: los viajes que me han compartido no se tocan (solo dejo de verlos).
    const { data } = await this.db.from('photos').select('*').eq('user_id', uid).not('storage_path', 'is', null);
    const paths = filesOf(data ?? []);
    for (let i = 0; i < paths.length; i += 100) await this.db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    for (const table of ['photos', 'trips', 'wishes'] as const) {
      const { error } = await this.db.from(table).delete().eq('user_id', uid);
      if (error) throw error;
    }
    await this.db.from('trip_members').delete().eq('member_id', uid);
  }

  // ── Compartir viajes ──

  async tripPeople(tripId: string): Promise<TripPerson[]> {
    const [uid, owner] = await Promise.all([this.userId(), this.tripOwner(tripId)]);
    const { data, error } = await this.db.rpc('trip_people', { p_owner: owner, p_trip: tripId });
    if (error) throw error;
    return (data as { user_id: string | null; email: string; is_owner: boolean; pending?: boolean }[])
      .map((r) => ({ id: r.user_id, email: r.email, owner: r.is_owner, me: r.user_id === uid, pending: !!r.pending }))
      .sort((a, b) => Number(b.owner) - Number(a.owner) || Number(a.pending) - Number(b.pending) || a.email.localeCompare(b.email));
  }

  async shareTrip(tripId: string, email: string): Promise<ShareResult> {
    const { data, error } = await this.db.rpc('share_trip', { p_trip: tripId, p_email: email });
    if (error) throw error;
    return data as ShareResult;
  }

  async removeFromTrip(tripId: string, person: TripPerson) {
    const owner = await this.tripOwner(tripId);
    const { error } = person.pending
      ? await this.db.from('trip_invites').delete().eq('owner_id', owner).eq('trip_id', tripId).eq('email', person.email)
      : await this.db.from('trip_members').delete().eq('owner_id', owner).eq('trip_id', tripId).eq('member_id', person.id!);
    if (error) throw error;
  }

  async invites(): Promise<TripInvite[]> {
    const { data, error } = await this.db.rpc('my_invites');
    // Sin la migración de invitaciones todavía no hay ninguna.
    if (error) return [];
    return (data as { owner_id: string; trip_id: string; title: string; start_at: string; end_at: string; from_email: string }[]).map((r) => ({
      ownerId: r.owner_id,
      tripId: r.trip_id,
      title: r.title,
      startAt: Date.parse(r.start_at),
      endAt: Date.parse(r.end_at),
      from: r.from_email,
    }));
  }

  async acceptInvite(inv: TripInvite) {
    const { data, error } = await this.db.rpc('accept_invite', { p_owner: inv.ownerId, p_trip: inv.tripId });
    if (error) throw error;
    if (!data) throw new Error('Esta invitación ya no existe: puede que la hayan retirado.');
  }

  async declineInvite(inv: TripInvite) {
    const { error } = await this.db.rpc('decline_invite', { p_owner: inv.ownerId, p_trip: inv.tripId });
    if (error) throw error;
  }
}
