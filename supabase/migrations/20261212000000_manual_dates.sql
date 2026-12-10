-- Fechas de un viaje puestas a mano: si manual_dates, las fechas no se recalculan a partir
-- de las fotos. La tabla ya tiene RLS («own trips»), no hace falta política nueva.
alter table public.trips add column if not exists manual_dates boolean not null default false;
