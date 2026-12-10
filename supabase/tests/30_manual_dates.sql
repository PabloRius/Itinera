\set ON_ERROR_STOP on
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.trips (id, title, start_at, end_at, center_lat, center_lon, manual, edited)
  values ('m2', 'Roma', '2018-04-07', '2018-04-08', 41.9, 12.5, true, true);
select manual_dates as por_defecto_automaticas from public.trips where id = 'm2';
update public.trips set start_at = '2018-04-06', manual_dates = true where id = 'm2';
select manual_dates as ahora_a_mano, start_at::date as inicio from public.trips where id = 'm2';

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
\echo '--- Otro usuario intenta cambiar las fechas (debe afectar a 0 filas):'
update public.trips set start_at = '2000-01-01' where id = 'm2';

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select start_at::date as inicio_intacto from public.trips where id = 'm2';
