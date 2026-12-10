-- Cuarta iteración: sitios pendientes, viajes sin fotos digitales, miniaturas y calor por fechas.

-- ── Sitios pendientes («queremos ir») ───────────────────────────────────────
create table public.wishes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  note        text check (char_length(note) <= 2000),
  lat         double precision not null check (lat between -90 and 90),
  lon         double precision not null check (lon between -180 and 180),
  created_at  timestamptz not null default now()
);
create index wishes_user_idx on public.wishes (user_id);
alter table public.wishes enable row level security;
create policy "own wishes" on public.wishes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.wishes from anon;

-- ── Sitios de un viaje sin foto (viajes de antes de las cámaras digitales) ──
-- Son filas de photos con source = 'place', sin imagen y con un nombre: así cuentan
-- en el calor, en los puntos del mapa y en los países como cualquier foto.
alter table public.photos drop constraint photos_source_check;
alter table public.photos add constraint photos_source_check check (source in ('file', 'ios', 'android', 'place'));
alter table public.photos add column label text check (char_length(label) <= 120);

-- ── Miniatura (~400 px) junto a la copia reducida ───────────────────────────
alter table public.photos add column thumb_path text;
alter table public.photos add constraint photos_thumb_owner
  check (thumb_path is null or thumb_path like user_id::text || '/%');

-- ── Calor de una zona, opcionalmente entre dos fechas (filtro por años) ─────
drop function public.heat_in_box(double precision, double precision, double precision, double precision, double precision);
create function public.heat_in_box(
  west double precision, south double precision, east double precision, north double precision,
  cell double precision default 0.0005,
  from_ts timestamptz default '-infinity', to_ts timestamptz default 'infinity'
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
      and p.taken_at between from_ts and to_ts
    group by 1, 2
    limit 20000
  ) x;
$$;
revoke execute on function public.heat_in_box from anon, public;
grant execute on function public.heat_in_box to authenticated;
