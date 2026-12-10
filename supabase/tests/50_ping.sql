\set ON_ERROR_STOP on
set role anon;
select public.ping() as ping_anonimo;
reset role;
