-- Moderación del ranking: reportes de la comunidad y ocultado.
-- * Cada participante tiene un identificador público (public_ref) que no revela su cuenta.
-- * Con 3 reportes de personas distintas, el participante se oculta solo.
-- * El dueño del proyecto oculta o muestra a mano con la columna hidden (Table Editor).
-- * Una persona oculta se sigue viendo a sí misma: no se entera ni lo esquiva cambiando el nombre.

alter table public.leaderboard_participants
  add column hidden boolean not null default false,
  add column public_ref uuid not null default gen_random_uuid();
alter table public.leaderboard_participants
  add constraint leaderboard_participants_public_ref_key unique (public_ref);

create table public.leaderboard_reports (
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_ref uuid not null references public.leaderboard_participants(public_ref) on delete cascade,
  reason text not null check (reason in ('name', 'mark')),
  created_at timestamptz not null default now(),
  primary key (reporter_id, target_ref)
);
create index leaderboard_reports_target_idx on public.leaderboard_reports (target_ref);
alter table public.leaderboard_reports enable row level security;
revoke all on public.leaderboard_reports from public, anon, authenticated;
-- Sin políticas: solo se escribe a través de report_leaderboard_entry y solo lo lee el dueño del proyecto.

create function public.report_leaderboard_entry(p_ref uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_owner uuid;
  reporters integer;
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated'; end if;
  if p_reason not in ('name', 'mark') then raise exception 'Invalid reason'; end if;
  select owner_id into target_owner from public.leaderboard_participants where public_ref = p_ref;
  if not found then raise exception 'Unknown participant'; end if;
  if target_owner = (select auth.uid()) then raise exception 'Cannot report yourself'; end if;
  insert into public.leaderboard_reports (reporter_id, target_ref, reason)
  values ((select auth.uid()), p_ref, p_reason)
  on conflict (reporter_id, target_ref) do nothing;
  select count(*) into reporters from public.leaderboard_reports where target_ref = p_ref;
  if reporters >= 3 then
    update public.leaderboard_participants set hidden = true where public_ref = p_ref;
  end if;
end; $$;
revoke all on function public.report_leaderboard_entry(uuid, text) from public, anon;
grant execute on function public.report_leaderboard_entry(uuid, text) to authenticated;

-- El ranking deja afuera a los ocultos (salvo para ellos mismos) y devuelve el identificador público.
drop function public.get_leaderboard(text, text, integer);
create function public.get_leaderboard(p_exercise text, p_sex text, p_limit integer default 50)
returns table(rank_position bigint, display_name text, load_kg numeric, repetitions integer, estimated_1rm numeric, recorded_at timestamptz, is_me boolean, public_ref uuid)
language sql stable security definer set search_path = '' as $$
  select rank() over (order by m.estimated_1rm desc, m.recorded_at asc),
         p.display_name, m.load_kg, m.repetitions, m.estimated_1rm, m.recorded_at,
         coalesce(m.owner_id = (select auth.uid()), false),
         p.public_ref
  from public.leaderboard_marks m
  join public.leaderboard_participants p on p.owner_id = m.owner_id and p.enabled
  where m.exercise = p_exercise and p.sex = p_sex
    and (not p.hidden or m.owner_id = (select auth.uid()))
  order by m.estimated_1rm desc, m.recorded_at asc
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;
revoke all on function public.get_leaderboard(text, text, integer) from public;
grant execute on function public.get_leaderboard(text, text, integer) to anon, authenticated;
