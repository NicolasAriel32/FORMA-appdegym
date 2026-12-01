-- FORMA · cupo diario del análisis de comida por foto (prueba).
-- Una fila por foto analizada. No guarda la foto ni el resultado.
-- Límites: 10 fotos por persona por día (UTC) y 100 en total por día, para no pasar
-- el cupo gratuito de Workers AI (10.000 neuronas diarias, unas 60 por foto).
begin;

create table public.nutrition_photo_usage (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  day_utc date not null default ((now() at time zone 'utc')::date),
  created_at timestamptz not null default now()
);
create index nutrition_photo_usage_day_user_idx on public.nutrition_photo_usage (day_utc, auth_user_id);

alter table public.nutrition_photo_usage enable row level security;
revoke all on public.nutrition_photo_usage from public, anon, authenticated;
grant select on public.nutrition_photo_usage to authenticated;
create policy nutrition_photo_usage_read_own on public.nutrition_photo_usage
  for select to authenticated using (auth_user_id = (select auth.uid()));

-- La llama el Worker con el token de la persona. Descuenta una foto o falla si no queda cupo.
-- Devuelve cuántas fotos le quedan hoy a esa persona.
create function public.reserve_food_photo()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'utc')::date;
  v_user integer;
  v_total integer;
  c_user_limit constant integer := 10;
  c_total_limit constant integer := 100;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended('forma-food-photo:' || v_day::text, 0));
  select count(*) into v_user from public.nutrition_photo_usage where auth_user_id = v_uid and day_utc = v_day;
  if v_user >= c_user_limit then raise exception 'user_quota_exhausted'; end if;
  select count(*) into v_total from public.nutrition_photo_usage where day_utc = v_day;
  if v_total >= c_total_limit then raise exception 'global_quota_exhausted'; end if;
  insert into public.nutrition_photo_usage (auth_user_id, day_utc) values (v_uid, v_day);
  return c_user_limit - v_user - 1;
end
$$;

revoke all on function public.reserve_food_photo() from public, anon;
grant execute on function public.reserve_food_photo() to authenticated;

commit;
