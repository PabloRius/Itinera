-- Itinera 0002: viajes creados a mano con unas pocas fotos guardadas (versión reducida).
-- El original sigue en el disco de la usuaria; aquí va una copia de ~1400 px en WebP/JPEG.

-- ── Viajes manuales ──────────────────────────────────────────────────────────
alter table public.trips
  add column manual boolean not null default false,
  add column cover_photo_id bigint;

-- ── Fotos de un viaje ────────────────────────────────────────────────────────
alter table public.photos
  add column trip_id text,
  add column storage_path text check (char_length(storage_path) <= 200),
  add column location_source text check (location_source in ('exif', 'manual')),
  add column width integer,
  add column height integer,
  -- Al borrar el viaje, sus fotos se quedan sin viaje (no se borran).
  add constraint photos_trip_fk foreign key (user_id, trip_id)
    references public.trips (user_id, id) on delete set null (trip_id),
  -- La ruta del archivo siempre empieza por la carpeta del propio usuario.
  add constraint photos_storage_owner check (storage_path is null or storage_path like user_id::text || '/%');

create index photos_user_trip_idx on public.photos (user_id, trip_id) where trip_id is not null;
create index photos_user_geo_idx on public.photos (user_id, lat, lon) where lat is not null;

-- ── Puntos finos de una zona del mapa ───────────────────────────────────────
-- Para ver con detalle una zona concreta (p. ej. un delta): celdas de ~50 m.
create function public.heat_in_box(
  west double precision, south double precision, east double precision, north double precision,
  cell double precision default 0.0005
)
returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_array(x.lon, x.lat, x.n)), '[]'::json)
  from (
    select round(p.lon / cell) * cell as lon, round(p.lat / cell) * cell as lat, count(*) as n
    from public.photos p
    where p.user_id = (select auth.uid())
      and p.lat between south and north
      and p.lon between west and east
    group by 1, 2
    limit 20000
  ) x;
$$;
revoke execute on function public.heat_in_box from anon, public;
grant execute on function public.heat_in_box to authenticated;

-- ── Almacenamiento privado de fotos ─────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/webp', 'image/jpeg']);

-- Cada usuario solo lee y escribe dentro de su carpeta: photos/<su id>/...
create policy "own photo files read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photo files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photo files update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own photo files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Las fotos de viajes manuales no entran en la agrupación automática (si no, el viaje
-- aparecería dos veces). Misma firma y formato que en 0001.
create or replace function public.photo_points(
  after_ts timestamptz default '-infinity', after_id bigint default 0, max_rows integer default 20000
)
returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_array(x.id, x.t, x.lat, x.lon, x.country) order by x.taken_at, x.id), '[]'::json)
  from (
    select p.id, p.taken_at, extract(epoch from p.taken_at) * 1000 as t, p.lat, p.lon, p.country
    from public.photos p
    where p.user_id = (select auth.uid()) and p.trip_id is null and (p.taken_at, p.id) > (after_ts, after_id)
    order by p.taken_at, p.id
    limit least(max_rows, 50000)
  ) x;
$$;
