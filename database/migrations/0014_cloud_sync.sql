-- Aplicada en Supabase el 2026-12-08 (cloud_sync).
-- Guardado en la nube de lo que FORMA guarda en el teléfono.
-- Hasta ahora el historial, las rutinas, el gimnasio, los descansos, el perfil y la nutrición
-- vivían solo en el navegador: se perdían al borrar datos, cambiar de teléfono o, en iPhone,
-- tras 7 días sin abrir la web. Con estas dos tablas quedan en la cuenta de cada persona.
--
-- * Cada fila pertenece a auth.uid(): nadie lee ni escribe datos de otra cuenta (RLS).
-- * Los entrenamientos son una fila por sesión, identificada por el id que genera el teléfono.
--   content_hash permite saber qué sesiones cambiaron sin descargar todas.
-- * Los demás datos son documentos chicos con revisión: put_sync_doc solo escribe si la
--   revisión no cambió desde la última lectura (control optimista), así un teléfono viejo no
--   pisa lo que guardó otro.
-- * No hay borrado desde la app: si se elimina la cuenta, se borra todo en cascada.

create table public.user_training_sessions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 1 and 120),
  finished_at timestamptz not null,
  content_hash text not null check (char_length(content_hash) between 1 and 64),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 262144),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

create table public.user_sync_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doc_key text not null check (doc_key in ('profile', 'plans', 'gym', 'rest', 'hidden_templates', 'nutrition')),
  value jsonb not null check (octet_length(value::text) <= 524288),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, doc_key)
);

alter table public.user_training_sessions enable row level security;
alter table public.user_sync_docs enable row level security;

revoke all on table public.user_training_sessions from anon, public;
revoke all on table public.user_sync_docs from anon, public;
grant select, insert, update on table public.user_training_sessions to authenticated;
grant select, insert, update on table public.user_sync_docs to authenticated;

create policy training_sessions_select_own on public.user_training_sessions
  for select to authenticated using (user_id = (select auth.uid()));
create policy training_sessions_insert_own on public.user_training_sessions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy training_sessions_update_own on public.user_training_sessions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy sync_docs_select_own on public.user_sync_docs
  for select to authenticated using (user_id = (select auth.uid()));
create policy sync_docs_insert_own on public.user_sync_docs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy sync_docs_update_own on public.user_sync_docs
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- updated_at lo pone la base, no el teléfono (los relojes de los celulares pueden estar mal).
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end; $$;

create trigger user_training_sessions_touch before update on public.user_training_sessions
  for each row execute function public.touch_updated_at();

-- Escritura con control de revisión.
-- p_base_revision null = "todavía no existe en la nube": inserta solo si nadie lo creó antes.
-- Devuelve applied = false y el valor actual si otro dispositivo escribió en el medio.
create function public.put_sync_doc(p_key text, p_value jsonb, p_base_revision bigint)
returns table(applied boolean, revision bigint, value jsonb)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_revision bigint;
  v_value jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_base_revision is null then
    insert into public.user_sync_docs as d (user_id, doc_key, value)
    values (v_uid, p_key, p_value)
    on conflict (user_id, doc_key) do nothing
    returning d.revision, d.value into v_revision, v_value;
  else
    update public.user_sync_docs as d
       set value = p_value, revision = d.revision + 1, updated_at = now()
     where d.user_id = v_uid and d.doc_key = p_key and d.revision = p_base_revision
    returning d.revision, d.value into v_revision, v_value;
  end if;
  if v_revision is not null then
    return query select true, v_revision, v_value;
    return;
  end if;
  return query
    select false, d.revision, d.value from public.user_sync_docs as d
     where d.user_id = v_uid and d.doc_key = p_key;
end; $$;

revoke all on function public.put_sync_doc(text, jsonb, bigint) from public, anon;
grant execute on function public.put_sync_doc(text, jsonb, bigint) to authenticated;
