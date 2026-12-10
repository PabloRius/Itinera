\set ON_ERROR_STOP on
insert into auth.users values ('33333333-3333-3333-3333-333333333333', 'ajeno@x');
set role authenticated;

-- Mamá (1111) crea un viaje a mano con una foto.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.trips (id, title, start_at, end_at, center_lat, center_lon, manual, edited)
  values ('mS', 'Lisboa', '2024-04-01', '2024-04-05', 38.7, -9.1, true, true);
insert into public.trips (id, title, start_at, end_at, center_lat, center_lon)
  values ('auto1', 'Automático', '2024-06-01', '2024-06-02', 40, -3);
insert into public.photos (source, source_key, taken_at, lat, lon, country, trip_id, storage_path)
  values ('file', 'lx1', '2024-04-01 10:00+00', 38.71, -9.14, 'PT', 'mS', '11111111-1111-1111-1111-111111111111/mS/a.webp');
insert into storage.objects (bucket_id, name) values ('photos', '11111111-1111-1111-1111-111111111111/mS/a.webp');

-- Antes de compartir, el otro no ve nada.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as viajes_visibles_antes from public.trips where id = 'mS';
select public.share_trip('mS', 'otro@x') as compartir_viaje_ajeno;

-- Mamá comparte.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.share_trip('mS', '  OTRO@x ') as compartir_ok,
       public.share_trip('mS', 'nadie@x') as sin_cuenta,
       public.share_trip('mS', 'mama@x') as a_mi_misma,
       public.share_trip('auto1', 'otro@x') as viaje_automatico;

-- El invitado (2222) lo ve, lo edita y añade fotos.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as viajes_visibles_despues from public.trips where id = 'mS';
update public.trips set title = 'Lisboa y Sintra' where id = 'mS';
insert into public.photos (user_id, source, source_key, taken_at, lat, lon, country, trip_id, storage_path)
  values ('11111111-1111-1111-1111-111111111111', 'file', 'lx2', '2024-04-02 10:00+00', 38.79, -9.39, 'PT', 'mS',
          '11111111-1111-1111-1111-111111111111/mS/b.webp');
insert into storage.objects (bucket_id, name) values ('photos', '11111111-1111-1111-1111-111111111111/mS/b.webp');
select count(*) as fotos_del_viaje, count(*) filter (where added_by = '22222222-2222-2222-2222-222222222222') as anadidas_por_invitado
  from public.photos where trip_id = 'mS';
select count(*) as archivos_visibles from storage.objects where name like '11111111-1111-1111-1111-111111111111/%';
select public.heat_in_box(-10, 38, -8, 40) as calor_compartido;
select array_agg(country) as paises_invitado from public.visited_countries();
select count(*) as personas, count(*) filter (where is_owner) as duenos from public.trip_people('11111111-1111-1111-1111-111111111111', 'mS');
delete from public.trips where id = 'mS';
select count(*) as viaje_sigue_tras_intentar_borrar from public.trips where id = 'mS';
select count(*) as viajes_no_compartidos_visibles from public.trips where id = 'auto1';

\set ON_ERROR_STOP off
\echo '--- Invitado marca el viaje como automático (debe fallar):'
update public.trips set manual = false where id = 'mS';
\echo '--- Invitado se añade a otro viaje por su cuenta (debe fallar):'
insert into public.trip_members (owner_id, trip_id, member_id) values ('11111111-1111-1111-1111-111111111111', 'auto1', '22222222-2222-2222-2222-222222222222');
\echo '--- Invitado sube un archivo a otra carpeta del dueño (debe fallar):'
insert into storage.objects (bucket_id, name) values ('photos', '11111111-1111-1111-1111-111111111111/auto1/x.webp');
\set ON_ERROR_STOP on

-- Un tercero no ve nada.
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as viajes_tercero from public.trips;
select count(*) as fotos_tercero from public.photos;
select count(*) as archivos_tercero from storage.objects;
select count(*) as personas_tercero from public.trip_people('11111111-1111-1111-1111-111111111111', 'mS');
\set ON_ERROR_STOP off
\echo '--- Tercero añade una foto al viaje (debe fallar):'
insert into public.photos (user_id, source, source_key, taken_at, trip_id)
  values ('11111111-1111-1111-1111-111111111111', 'file', 'lx9', '2024-04-02', 'mS');
\set ON_ERROR_STOP on

-- El invitado se sale y deja de verlo; las fotos que subió siguen en el viaje.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.trip_members where trip_id = 'mS';
select count(*) as viajes_tras_salirse from public.trips where id = 'mS';
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select count(*) as fotos_para_la_duena from public.photos where trip_id = 'mS';

-- Al borrar el viaje se borran también las invitaciones.
select public.share_trip('mS', 'otro@x') as compartir_otra_vez;
delete from public.photos where trip_id = 'mS';
delete from public.trips where id = 'mS';
reset role;
select count(*) as invitaciones_huerfanas from public.trip_members where trip_id = 'mS';
