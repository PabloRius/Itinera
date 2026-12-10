-- Visita diaria (GitHub Actions) para que el proyecto gratuito de Supabase no se pause por
-- inactividad. No lee ninguna tabla ni devuelve datos de nadie: solo «ok».
create or replace function public.ping()
returns text
language sql
stable
security invoker
set search_path = ''
as $$ select 'ok'::text $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
