\set ON_ERROR_STOP on
-- Correos realistas para estas pruebas (los de 10_rls.sql no llevan dominio completo).
update auth.users set email = 'Mama@Correo.es' where id = '11111111-1111-1111-1111-111111111111';
update auth.users set email = 'otro@correo.es' where id = '22222222-2222-2222-2222-222222222222';
update auth.users set email = 'ajeno@correo.es' where id = '33333333-3333-3333-3333-333333333333';
set role authenticated;

-- Mamá crea un viaje e invita a otro@x... y por error a ajeno@x.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.trips (id, title, start_at, end_at, center_lat, center_lon, manual, edited)
  values ('mI', 'Oporto', '2024-09-01', '2024-09-04', 41.15, -8.61, true, true);
insert into public.photos (source, source_key, taken_at, lat, lon, country, trip_id)
  values ('file', 'op1', '2024-09-01 10:00+00', 41.14, -8.61, 'PT', 'mI');
select public.share_trip('mI', ' Otro@Correo.ES ') as invitar,
       public.share_trip('mI', 'ajeno@correo.es') as invitar_por_error,
       public.share_trip('mI', 'sincuenta@correo.es') as invitar_sin_cuenta,
       public.share_trip('mI', 'mal escrito') as correo_mal,
       public.share_trip('mI', 'mama@correo.es') as a_mi_misma;
select email, pending from public.trip_people('11111111-1111-1111-1111-111111111111', 'mI') order by email;

-- Con la invitación pendiente, el invitado NO ve el viaje, pero sí la invitación.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as viaje_visible_sin_aceptar from public.trips where id = 'mI';
select count(*) as fotos_visibles_sin_aceptar from public.photos where trip_id = 'mI';
select title, from_email from public.my_invites();
select count(*) as invitaciones_ajenas_visibles from public.trip_invites;

-- La dueña retira la invitación equivocada antes de que la acepten.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from public.trip_invites where trip_id = 'mI' and email = 'ajeno@correo.es';
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select count(*) as invitaciones_del_retirado from public.my_invites();
select public.accept_invite('11111111-1111-1111-1111-111111111111', 'mI') as aceptar_retirada;
select count(*) as viaje_visible_retirado from public.trips where id = 'mI';

-- otro@x acepta y ya lo ve.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.accept_invite('11111111-1111-1111-1111-111111111111', 'mI') as aceptar;
select count(*) as viaje_visible_tras_aceptar from public.trips where id = 'mI';
select count(*) as invitaciones_tras_aceptar from public.my_invites();

-- Volver a invitar a quien ya está: no crea otra invitación.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.share_trip('mI', 'otro@correo.es') as invitar_otra_vez;
-- Y la dueña le quita aunque ya hubiera aceptado.
delete from public.trip_members where trip_id = 'mI' and member_id = '22222222-2222-2222-2222-222222222222';
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as viaje_visible_tras_quitarle from public.trips where id = 'mI';

-- Rechazar una invitación.
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.share_trip('mI', 'otro@correo.es') as reinvitar;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.decline_invite('11111111-1111-1111-1111-111111111111', 'mI') as rechazar;
select count(*) as invitaciones_tras_rechazar from public.my_invites();
select count(*) as viaje_visible_tras_rechazar from public.trips where id = 'mI';

\set ON_ERROR_STOP off
\echo '--- Invitarse a uno mismo insertando a mano (debe fallar):'
insert into public.trip_invites (owner_id, trip_id, email) values ('11111111-1111-1111-1111-111111111111', 'mI', 'otro@correo.es');
\echo '--- Aceptar a nombre de otro correo cambiando la invitación (debe fallar):'
update public.trip_invites set email = 'otro@correo.es' where trip_id = 'mI';
\set ON_ERROR_STOP on
select count(*) as filas_cambiadas_por_invitado from public.trip_invites;
reset role;
