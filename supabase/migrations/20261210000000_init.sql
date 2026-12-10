-- Itinera: esquema inicial.
-- Principio: aquí solo hay METADATOS (fecha, coordenadas, país). Las fotos nunca se suben.
-- Seguridad: RLS en todas las tablas; cada usuario solo ve y toca sus propias filas.

-- ── Perfil ───────────────────────────────────────────────────────────────────
create table public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  -- Casa fijada a mano; si es null se detecta sola a partir de las fotos.
  home_lat    double precision check (home_lat between -90 and 90),
  home_lon    double precision check (home_lon between -180 and 180),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Fotos (solo metadatos) ───────────────────────────────────────────────────
create table public.photos (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source      text not null check (source in ('file', 'ios', 'android')),
  -- Clave para no duplicar al reimportar. Es un hash: no contiene el nombre del archivo.
  source_key  text not null check (char_length(source_key) <= 128),
  taken_at    timestamptz not null,
  lat         double precision check (lat between -90 and 90),
  lon         double precision check (lon between -180 and 180),
  country     char(2),
  created_at  timestamptz not null default now(),
  unique (user_id, source_key),
  check ((lat is null) = (lon is null))
);
create index photos_user_taken_idx on public.photos (user_id, taken_at, id);

-- ── Viajes (calculados en el cliente; editables más adelante) ────────────────
create table public.trips (
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id              text not null check (char_length(id) <= 32),
  title           text not null check (char_length(title) <= 120),
  start_at        timestamptz not null,
  end_at          timestamptz not null,
  photo_count     integer not null default 0,
  geo_photo_count integer not null default 0,
  center_lat      double precision not null,
  center_lon      double precision not null,
  countries       text[] not null default '{}',
  -- Para cuando la usuaria renombre o fusione viajes: no se pisan al recalcular.
  edited          boolean not null default false,
  updated_at      timestamptz not null default now(),
  primary key (user_id, id)
);

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.photos   enable row level security;
alter table public.trips    enable row level security;

-- (select auth.uid()) se evalúa una vez por consulta en vez de por fila.
create policy "own profile" on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own photos" on public.photos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own trips" on public.trips for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Defensa en profundidad: el rol anónimo no toca nada aunque una política fallara.
revoke all on public.profiles, public.photos, public.trips from anon;

-- ── Perfil automático al crear usuario ───────────────────────────────────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Lecturas agregadas (security invoker: respetan RLS) ──────────────────────
-- Devuelven un único JSON: la API corta las listas a 1.000 filas por defecto y aquí
-- hablamos de cientos de miles de fotos.

-- Mapa de calor: celdas de ~1 km con su número de fotos, como [[lon, lat, n], …].
-- Con from_ts/to_ts sirve también para el mapa de un viaje concreto.
create function public.heat_points(
  cell double precision default 0.01, from_ts timestamptz default '-infinity', to_ts timestamptz default 'infinity'
)
returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_array(x.lon, x.lat, x.n)), '[]'::json)
  from (
    select round(p.lon / cell) * cell as lon, round(p.lat / cell) * cell as lat, count(*) as n
    from public.photos p
    where p.lat is not null and p.user_id = (select auth.uid()) and p.taken_at between from_ts and to_ts
    group by 1, 2
  ) x;
$$;

-- Puntos compactos para recalcular viajes, paginados por (fecha, id): las ráfagas tienen
-- la misma fecha al segundo y no se pueden perder entre páginas.
-- Formato: [[id, epoch_ms, lat, lon, país], …]
create function public.photo_points(
  after_ts timestamptz default '-infinity', after_id bigint default 0, max_rows integer default 20000
)
returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_array(x.id, x.t, x.lat, x.lon, x.country) order by x.taken_at, x.id), '[]'::json)
  from (
    select p.id, p.taken_at, extract(epoch from p.taken_at) * 1000 as t, p.lat, p.lon, p.country
    from public.photos p
    where p.user_id = (select auth.uid()) and (p.taken_at, p.id) > (after_ts, after_id)
    order by p.taken_at, p.id
    limit least(max_rows, 50000)
  ) x;
$$;

create function public.photo_stats()
returns table (total bigint, geo bigint, first_at timestamptz, last_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select count(*), count(p.lat), min(p.taken_at), max(p.taken_at)
  from public.photos p where p.user_id = (select auth.uid());
$$;

revoke execute on function public.heat_points, public.photo_points, public.photo_stats from anon, public;
grant execute on function public.heat_points, public.photo_points, public.photo_stats to authenticated;

-- Países visitados, con número de fotos y primera visita.
create function public.visited_countries()
returns table (country char(2), n bigint, first_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select p.country, count(*), min(p.taken_at)
  from public.photos p
  where p.user_id = (select auth.uid()) and p.country is not null
  group by p.country;
$$;
revoke execute on function public.visited_countries from anon, public;
grant execute on function public.visited_countries to authenticated;
