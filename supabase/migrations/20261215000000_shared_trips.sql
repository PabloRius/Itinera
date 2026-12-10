-- Viajes compartidos: el dueño de un viaje hecho a mano lo comparte por correo con otra
-- persona que ya tiene cuenta. Esa persona lo ve, lo edita y añade o quita fotos.
-- Solo el dueño puede borrarlo o quitar a gente; el invitado puede salirse.
--
-- Todo lo del viaje sigue siendo del dueño: sus filas (trips, photos) llevan su user_id y los
-- archivos van en su carpeta (photos/<dueño>/<viaje>/...). El invitado accede por pertenecer
-- a trip_members. added_by guarda quién subió cada foto.

-- ── Miembros ────────────────────────────────────────────────────────────────
create table public.trip_members (
  owner_id   uuid not null,
  trip_id    text not null,
  member_id  uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, trip_id, member_id),
  foreign key (owner_id, trip_id) references public.trips (user_id, id) on delete cascade on update cascade,
  check (owner_id <> member_id)
);
create index trip_members_member_idx on public.trip_members (member_id);
alter table public.trip_members enable row level security;

-- Ver: el dueño ve a quién lo ha compartido; el invitado ve sus propias invitaciones.
create policy "see own shares" on public.trip_members for select to authenticated
  using (owner_id = (select auth.uid()) or member_id = (select auth.uid()));
-- Quitar: el dueño quita a cualquiera; el invitado solo a sí mismo (salirse).
create policy "remove shares" on public.trip_members for delete to authenticated
  using (owner_id = (select auth.uid()) or member_id = (select auth.uid()));
-- Añadir solo con share_trip(), que comprueba el dueño y busca el correo.
revoke all on public.trip_members from anon;
revoke insert, update on public.trip_members from authenticated;

-- ── Viajes: el invitado los ve y los edita ──────────────────────────────────
create policy "shared trips read" on public.trips for select to authenticated
  using (exists (
    select 1 from public.trip_members m
    where m.owner_id = trips.user_id and m.trip_id = trips.id and m.member_id = (select auth.uid())
  ));
create policy "shared trips update" on public.trips for update to authenticated
  using (exists (
    select 1 from public.trip_members m
    where m.owner_id = trips.user_id and m.trip_id = trips.id and m.member_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.trip_members m
    where m.owner_id = trips.user_id and m.trip_id = trips.id and m.member_id = (select auth.uid())
  ));

-- El invitado no puede cambiar de quién es, su id ni marcarlo como automático (lo borraría
-- el recálculo de viajes del dueño).
create function public.trips_member_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.user_id is distinct from (select auth.uid()) and (select auth.uid()) is not null then
    if new.user_id is distinct from old.user_id or new.id is distinct from old.id
       or new.manual is distinct from old.manual or new.edited is distinct from old.edited then
      raise exception 'Solo quien creó el viaje puede cambiar eso';
    end if;
  end if;
  return new;
end;
$$;
create trigger trips_member_guard before update on public.trips
  for each row execute function public.trips_member_guard();

-- ── Fotos de un viaje compartido ────────────────────────────────────────────
alter table public.photos add column added_by uuid default auth.uid() references auth.users (id) on delete set null;

create policy "shared trip photos" on public.photos for all to authenticated
  using (trip_id is not null and exists (
    select 1 from public.trip_members m
    where m.owner_id = photos.user_id and m.trip_id = photos.trip_id and m.member_id = (select auth.uid())
  ))
  with check (trip_id is not null and exists (
    select 1 from public.trip_members m
    where m.owner_id = photos.user_id and m.trip_id = photos.trip_id and m.member_id = (select auth.uid())
  ));

-- ── Archivos: carpeta del viaje compartido (photos/<dueño>/<viaje>/...) ──────
create policy "shared trip files read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (
    select 1 from public.trip_members m
    where m.owner_id::text = split_part(name, '/', 1) and m.trip_id = split_part(name, '/', 2)
      and m.member_id = (select auth.uid())
  ));
create policy "shared trip files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and exists (
    select 1 from public.trip_members m
    where m.owner_id::text = split_part(name, '/', 1) and m.trip_id = split_part(name, '/', 2)
      and m.member_id = (select auth.uid())
  ));
create policy "shared trip files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and exists (
    select 1 from public.trip_members m
    where m.owner_id::text = split_part(name, '/', 1) and m.trip_id = split_part(name, '/', 2)
      and m.member_id = (select auth.uid())
  ));

-- ── Compartir y ver con quién ───────────────────────────────────────────────
-- Devuelve 'ok', 'not_found' (no hay cuenta con ese correo), 'self' o 'not_owner'.
create function public.share_trip(p_trip text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  target uuid;
begin
  if me is null then return 'not_owner'; end if;
  if not exists (select 1 from public.trips t where t.user_id = me and t.id = p_trip and t.manual) then
    return 'not_owner';
  end if;
  select u.id into target from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1;
  if target is null then return 'not_found'; end if;
  if target = me then return 'self'; end if;
  insert into public.trip_members (owner_id, trip_id, member_id) values (me, p_trip, target)
    on conflict do nothing;
  return 'ok';
end;
$$;
revoke execute on function public.share_trip from anon, public;
grant execute on function public.share_trip to authenticated;

-- Personas de un viaje (dueño e invitados) con su correo, solo para quien ya está dentro.
create function public.trip_people(p_owner uuid, p_trip text)
returns table (user_id uuid, email text, is_owner boolean)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select 1 where (select auth.uid()) = p_owner
       or exists (select 1 from public.trip_members m
                  where m.owner_id = p_owner and m.trip_id = p_trip and m.member_id = (select auth.uid()))
  )
  select u.id, u.email::text, true from auth.users u, allowed
    where u.id = p_owner and exists (select 1 from public.trips t where t.user_id = p_owner and t.id = p_trip)
  union all
  select u.id, u.email::text, false from public.trip_members m join auth.users u on u.id = m.member_id, allowed
    where m.owner_id = p_owner and m.trip_id = p_trip;
$$;
revoke execute on function public.trip_people from anon, public;
grant execute on function public.trip_people to authenticated;

-- ── Mapa, países y estadísticas incluyen los viajes compartidos ─────────────
create or replace function public.heat_points(
  cell double precision default 0.01, from_ts timestamptz default '-infinity', to_ts timestamptz default 'infinity'
)
returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_array(x.lon, x.lat, x.n)), '[]'::json)
  from (
    select round(p.lon / cell) * cell as lon, round(p.lat / cell) * cell as lat, count(*) as n
    from public.photos p
    where p.lat is not null and p.taken_at between from_ts and to_ts
      and (p.user_id = (select auth.uid()) or (p.trip_id is not null and exists (
        select 1 from public.trip_members m
        where m.owner_id = p.user_id and m.trip_id = p.trip_id and m.member_id = (select auth.uid()))))
    group by 1, 2
  ) x;
$$;

create or replace function public.heat_in_box(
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
    where p.lat between south and north
      and p.lon between west and east
      and p.taken_at between from_ts and to_ts
      and (p.user_id = (select auth.uid()) or (p.trip_id is not null and exists (
        select 1 from public.trip_members m
        where m.owner_id = p.user_id and m.trip_id = p.trip_id and m.member_id = (select auth.uid()))))
    group by 1, 2
    limit 20000
  ) x;
$$;

create or replace function public.photo_stats()
returns table (total bigint, geo bigint, first_at timestamptz, last_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select count(*), count(p.lat), min(p.taken_at), max(p.taken_at)
  from public.photos p
  where p.user_id = (select auth.uid()) or (p.trip_id is not null and exists (
    select 1 from public.trip_members m
    where m.owner_id = p.user_id and m.trip_id = p.trip_id and m.member_id = (select auth.uid())));
$$;

create or replace function public.visited_countries()
returns table (country char(2), n bigint, first_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select p.country, count(*), min(p.taken_at)
  from public.photos p
  where p.country is not null
    and (p.user_id = (select auth.uid()) or (p.trip_id is not null and exists (
      select 1 from public.trip_members m
      where m.owner_id = p.user_id and m.trip_id = p.trip_id and m.member_id = (select auth.uid()))))
  group by p.country;
$$;
