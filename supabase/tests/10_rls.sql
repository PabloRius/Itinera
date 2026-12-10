\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','mama@x'), ('22222222-2222-2222-2222-222222222222','otro@x');
select count(*) as perfiles_creados_por_trigger from public.profiles;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.photos (source, source_key, taken_at, lat, lon, country) values
 ('file','a','2019-03-22 10:00+00',38.72,-9.14,'PT'), ('file','b','2019-03-22 11:00+00',38.72,-9.14,'PT'), ('file','c','2019-03-23 11:00+00',null,null,null);
insert into public.photos (source, source_key, taken_at, lat, lon) values ('file','a','2020-01-01',1,1) on conflict (user_id, source_key) do nothing;
select public.heat_points() as heat;
select public.photo_points() as todas, public.photo_points('2019-03-22 10:00+00', 1, 1) as pagina_tras_id1;
select * from public.photo_stats();
select * from public.visited_countries();

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as fotos_que_ve_otro_usuario from public.photos;
select public.heat_points() as heat_otro;
update public.photos set lat = 0 returning id;
\set ON_ERROR_STOP off
\echo '--- Insertar a nombre de otro usuario (debe fallar):'
insert into public.photos (user_id, source, source_key, taken_at) values ('11111111-1111-1111-1111-111111111111','file','x','2020-01-01');
reset role;
set role anon;
\echo '--- Rol anónimo leyendo fotos (debe fallar):'
select count(*) from public.photos;
\echo '--- Rol anónimo llamando a funciones (debe fallar):'
select public.heat_points();
