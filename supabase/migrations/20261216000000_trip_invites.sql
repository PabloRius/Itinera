-- Invitaciones a viajes compartidos: compartir ya no da acceso al momento. Se crea una
-- invitación por correo que la otra persona acepta (o rechaza) desde su app; hasta entonces
-- no ve nada. Quien creó el viaje puede retirar invitaciones pendientes y quitar a quien ya
-- aceptó (p. ej. si se equivocó de correo).
--
-- La invitación se guarda por correo, tenga o no cuenta esa dirección: así tampoco se puede
-- averiguar qué correos están dados de alta.

create table public.trip_invites (
  owner_id   uuid not null,
  trip_id    text not null,
  email      text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  created_at timestamptz not null default now(),
  primary key (owner_id, trip_id, email),
  foreign key (owner_id, trip_id) references public.trips (user_id, id) on delete cascade on update cascade
);
create index trip_invites_email_idx on public.trip_invites (email);
alter table public.trip_invites enable row level security;

-- Quien creó el viaje ve y retira sus invitaciones. Crear, aceptar y rechazar va por funciones.
create policy "owner sees invites" on public.trip_invites for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner removes invites" on public.trip_invites for delete to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.trip_invites from anon;
revoke insert, update on public.trip_invites from authenticated;

-- Correo de quien llama (el de su cuenta, no uno que pueda inventarse).
create function public.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = (select auth.uid());
$$;
revoke execute on function public.my_email from anon, public;

-- Invitar. Devuelve 'ok', 'already' (ya lo ve), 'self', 'invalid' (correo mal escrito) o 'not_owner'.
create or replace function public.share_trip(p_trip text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  e text := lower(trim(p_email));
begin
  if me is null or not exists (select 1 from public.trips t where t.user_id = me and t.id = p_trip and t.manual) then
    return 'not_owner';
  end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 254 then return 'invalid'; end if;
  if e = public.my_email() then return 'self'; end if;
  if exists (select 1 from public.trip_members m join auth.users u on u.id = m.member_id
             where m.owner_id = me and m.trip_id = p_trip and lower(u.email) = e) then
    return 'already';
  end if;
  insert into public.trip_invites (owner_id, trip_id, email) values (me, p_trip, e) on conflict do nothing;
  return 'ok';
end;
$$;

-- Mis invitaciones pendientes, con lo justo para decidir: viaje, fechas y quién invita.
create function public.my_invites()
returns table (owner_id uuid, trip_id text, title text, start_at timestamptz, end_at timestamptz, from_email text)
language sql stable security definer set search_path = '' as $$
  select i.owner_id, i.trip_id, t.title, t.start_at, t.end_at, u.email::text
  from public.trip_invites i
  join public.trips t on t.user_id = i.owner_id and t.id = i.trip_id
  join auth.users u on u.id = i.owner_id
  where i.email = public.my_email()
  order by i.created_at desc;
$$;

create function public.accept_invite(p_owner uuid, p_trip text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  delete from public.trip_invites i
    where i.owner_id = p_owner and i.trip_id = p_trip and i.email = public.my_email();
  if not found or me is null or me = p_owner then return false; end if;
  insert into public.trip_members (owner_id, trip_id, member_id) values (p_owner, p_trip, me) on conflict do nothing;
  return true;
end;
$$;

create function public.decline_invite(p_owner uuid, p_trip text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.trip_invites i
    where i.owner_id = p_owner and i.trip_id = p_trip and i.email = public.my_email();
  return found;
end;
$$;

revoke execute on function public.my_invites, public.accept_invite, public.decline_invite from anon, public;
grant execute on function public.my_invites, public.accept_invite, public.decline_invite to authenticated;

-- Personas del viaje, ahora con las invitaciones pendientes (user_id null).
drop function public.trip_people(uuid, text);
create function public.trip_people(p_owner uuid, p_trip text)
returns table (user_id uuid, email text, is_owner boolean, pending boolean)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select 1 where (select auth.uid()) = p_owner
       or exists (select 1 from public.trip_members m
                  where m.owner_id = p_owner and m.trip_id = p_trip and m.member_id = (select auth.uid()))
  )
  select u.id, u.email::text, true, false from auth.users u, allowed
    where u.id = p_owner and exists (select 1 from public.trips t where t.user_id = p_owner and t.id = p_trip)
  union all
  select u.id, u.email::text, false, false from public.trip_members m join auth.users u on u.id = m.member_id, allowed
    where m.owner_id = p_owner and m.trip_id = p_trip
  union all
  select null, i.email, false, true from public.trip_invites i, allowed
    where i.owner_id = p_owner and i.trip_id = p_trip;
$$;
revoke execute on function public.trip_people from anon, public;
grant execute on function public.trip_people to authenticated;
