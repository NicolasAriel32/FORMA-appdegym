-- Aplicada en Supabase el 2026-12-05 (leaderboard_relative_strength).
-- Fuerza relativa (material de educación física): 1RM estimado dividido el peso corporal.
-- Sirve para comparar a personas de distinto peso en un mismo ejercicio.
-- * El peso corporal es opcional y solo lo lee su dueño (la política participants_read_own ya lo limita).
-- * La tabla pública devuelve el cociente, nunca el peso.

alter table public.leaderboard_participants
  add column body_weight_kg numeric(5,1) check (body_weight_kg is null or body_weight_kg between 30 and 300);

-- Guardar o borrar (null) tu peso corporal. Hace falta estar sumado al ranking.
create function public.set_leaderboard_body_weight(p_kg numeric) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_kg is not null and (p_kg < 30 or p_kg > 300) then raise exception 'Invalid body weight'; end if;
  update public.leaderboard_participants set body_weight_kg = round(p_kg, 1) where owner_id = (select auth.uid());
  if not found then raise exception 'Join the leaderboard first'; end if;
end; $$;
revoke all on function public.set_leaderboard_body_weight(numeric) from public, anon;
grant execute on function public.set_leaderboard_body_weight(numeric) to authenticated;

-- Tabla de fuerza relativa: solo quienes cargaron su peso. Mismas reglas de ocultado que get_leaderboard.
create function public.get_leaderboard_relative(p_exercise text, p_sex text, p_limit integer default 50)
returns table(rank_position bigint, display_name text, relative_strength numeric, estimated_1rm numeric, recorded_at timestamptz, is_me boolean, public_ref uuid)
language sql stable security definer set search_path = '' as $$
  select rank() over (order by round(m.estimated_1rm / p.body_weight_kg, 2) desc, m.recorded_at asc),
         p.display_name, round(m.estimated_1rm / p.body_weight_kg, 2), m.estimated_1rm, m.recorded_at,
         coalesce(m.owner_id = (select auth.uid()), false),
         p.public_ref
  from public.leaderboard_marks m
  join public.leaderboard_participants p on p.owner_id = m.owner_id and p.enabled
  where m.exercise = p_exercise and p.sex = p_sex and p.body_weight_kg is not null
    and (not p.hidden or m.owner_id = (select auth.uid()))
  order by round(m.estimated_1rm / p.body_weight_kg, 2) desc, m.recorded_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;
revoke all on function public.get_leaderboard_relative(text, text, integer) from public;
grant execute on function public.get_leaderboard_relative(text, text, integer) to anon, authenticated;
