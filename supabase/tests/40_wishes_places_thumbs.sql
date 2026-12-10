\set ON_ERROR_STOP on
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.wishes (title, note, lat, lon) values ('Encanyissada', 'Ir al atardecer', 40.64, 0.74);
insert into public.photos (source, source_key, taken_at, lat, lon, country, label)
  values ('place', 'lugar1', '1985-08-01 12:00+00', 41.38, 2.17, 'ES', 'Barcelona');
insert into public.photos (source, source_key, taken_at, thumb_path)
  values ('file', 'conmini', '2023-05-01', '11111111-1111-1111-1111-111111111111/m1/a-mini.webp');
select public.heat_in_box(0, 40, 3, 42, 0.0005, '1980-01-01', '1989-12-31') as calor_80s;
select public.heat_in_box(0, 40, 3, 42, 0.0005, '2000-01-01', '2009-12-31') as calor_2000s;

\set ON_ERROR_STOP off
\echo '--- Miniatura en carpeta ajena (debe fallar):'
insert into public.photos (source, source_key, taken_at, thumb_path)
  values ('file', 'x3', '2023-05-01', '22222222-2222-2222-2222-222222222222/x.webp');
\echo '--- Origen no permitido (debe fallar):'
insert into public.photos (source, source_key, taken_at) values ('otro', 'x4', '2023-05-01');
\set ON_ERROR_STOP on

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select count(*) as deseos_ajenos_visibles from public.wishes;
\echo '--- Otro usuario intenta crear un deseo a nombre ajeno (debe fallar):'
\set ON_ERROR_STOP off
insert into public.wishes (user_id, title, lat, lon) values ('11111111-1111-1111-1111-111111111111', 'x', 0, 0);
\set ON_ERROR_STOP on
reset role;
set role anon;
\echo '--- Anónimo leyendo deseos (debe fallar):'
\set ON_ERROR_STOP off
select count(*) from public.wishes;
