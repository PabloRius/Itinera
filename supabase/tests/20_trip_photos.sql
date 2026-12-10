\set ON_ERROR_STOP on
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.trips (id, title, start_at, end_at, center_lat, center_lon, manual, edited)
  values ('m1', 'Delta del Ebro', '2023-05-01', '2023-05-03', 40.7, 0.8, true, true);
insert into public.photos (source, source_key, taken_at, lat, lon, country, trip_id, storage_path, location_source)
  values ('file', 'delta1', '2023-05-01 10:00+00', 40.72, 0.86, 'ES', 'm1', '11111111-1111-1111-1111-111111111111/m1/a.webp', 'exif');
insert into storage.objects (bucket_id, name) values ('photos', '11111111-1111-1111-1111-111111111111/m1/a.webp');
select public.heat_in_box(0.5, 40.5, 1.0, 41.0) as zona_delta;

\set ON_ERROR_STOP off
\echo '--- Ruta de archivo en carpeta ajena (debe fallar):'
insert into public.photos (source, source_key, taken_at, storage_path)
  values ('file', 'x2', '2023-05-01', '22222222-2222-2222-2222-222222222222/robada.webp');
\echo '--- Subir archivo a carpeta ajena (debe fallar):'
insert into storage.objects (bucket_id, name) values ('photos', '22222222-2222-2222-2222-222222222222/x.webp');
\set ON_ERROR_STOP on

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as archivos_ajenos_visibles from storage.objects;
select public.heat_in_box(0.5, 40.5, 1.0, 41.0) as zona_delta_otro;
\echo '--- Viaje ajeno: asociar mi foto a su viaje (debe fallar por la clave compuesta):'
\set ON_ERROR_STOP off
insert into public.photos (source, source_key, taken_at, trip_id) values ('file', 'y', '2023-05-01', 'm1');
\set ON_ERROR_STOP on

reset role;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from public.trips where id = 'm1';
select trip_id is null as foto_conservada_sin_viaje from public.photos where source_key = 'delta1';
