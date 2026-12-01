-- DRAFT ONLY: do not apply to hosted FORMA until local/staging tests and approval.
begin;
create table public.foods (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name text not null check (length(name) between 1 and 150),
  state text not null check (state in ('crudo','cocido','conserva','seco','listo')),
  category text not null,
  kcal numeric(10,4) check (kcal between 0 and 1000),
  protein numeric(10,4) check (protein between 0 and 100),
  carbs numeric(10,4) check (carbs between 0 and 100),
  fat numeric(10,4) check (fat between 0 and 100),
  fiber numeric(10,4) check (fiber between 0 and 100),
  measures jsonb not null default '[]' check (jsonb_typeof(measures) = 'array'),
  source jsonb not null check (jsonb_typeof(source) = 'object'),
  review jsonb not null default '{}' check (jsonb_typeof(review) = 'object'),
  version integer not null default 1 check (version > 0),
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not published or (kcal is not null and protein is not null and carbs is not null and fat is not null and fiber is not null))
);
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.app_users(id) on delete restrict,
  request_id uuid not null,
  meal_date date not null,
  meal_type text not null check (meal_type in ('breakfast','lunch','snack','dinner','other')),
  source text not null check (source in ('manual','photo','legacy')),
  request_payload jsonb not null check (jsonb_typeof(request_payload) = 'array'),
  created_at timestamptz not null default now(),
  unique (owner_id, request_id)
);
create index meals_owner_day_idx on public.meals(owner_id, meal_date);
create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals(id) on delete cascade,
  food_id text not null references public.foods(id) on delete restrict,
  food_version integer not null check (food_version > 0),
  food_name text not null,
  grams numeric(10,3) not null check (grams between 1 and 1500),
  kcal_per100g numeric(10,4) not null check (kcal_per100g between 0 and 1000),
  protein_per100g numeric(10,4) not null check (protein_per100g between 0 and 100),
  carbs_per100g numeric(10,4) not null check (carbs_per100g between 0 and 100),
  fat_per100g numeric(10,4) not null check (fat_per100g between 0 and 100),
  fiber_per100g numeric(10,4) not null check (fiber_per100g between 0 and 100),
  unique(meal_id, food_id)
);
create index meal_items_food_idx on public.meal_items(food_id);
create table public.nutrition_profiles (
  owner_id uuid primary key references public.app_users(id) on delete restrict,
  age integer not null check (age between 18 and 90),
  weight_kg numeric(6,2) not null check (weight_kg between 35 and 250),
  height_cm numeric(6,2) not null check (height_cm between 130 and 230),
  sex text not null check (sex in ('male','female')),
  activity text not null check (activity in ('sedentary','light','moderate','high','very_high')),
  goal text not null check (goal in ('lose','maintain','gain')),
  goals jsonb not null default '{}' check (jsonb_typeof(goals) = 'object'),
  updated_at timestamptz not null default now()
);
create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.app_users(id) on delete restrict,
  request_id uuid not null,
  attempt smallint not null check (attempt in (1,2)),
  day_utc date not null,
  model text not null check (length(model) between 1 and 200),
  prompt_version text not null check (length(prompt_version) between 1 and 50),
  status text not null check (status in ('reserved','success','invalid_response','provider_error','quota_exhausted','unknown')),
  reserved_neurons numeric(12,4) not null check (reserved_neurons between 1 and 1000),
  actual_neurons numeric(12,4) check (actual_neurons between 0 and 1000000),
  elapsed_ms integer check (elapsed_ms >= 0),
  created_at timestamptz not null default now(),
  unique(owner_id, request_id, attempt)
);
create index ai_usage_day_owner_idx on public.ai_usage_logs(day_utc, owner_id);
alter table public.foods enable row level security;
alter table public.meals enable row level security;
alter table public.meal_items enable row level security;
alter table public.nutrition_profiles enable row level security;
alter table public.ai_usage_logs enable row level security;
revoke all on public.foods,public.meals,public.meal_items,public.nutrition_profiles,public.ai_usage_logs from public,anon,authenticated;
grant select on public.foods,public.meals,public.meal_items,public.nutrition_profiles,public.ai_usage_logs to authenticated;
grant select,insert,update,delete on public.foods,public.meals,public.meal_items,public.nutrition_profiles,public.ai_usage_logs to service_role;
create policy foods_read_published on public.foods for select to authenticated
using (published and (select auth.uid()) is not null);
create policy meals_read_own on public.meals for select to authenticated using (
  exists(select 1 from public.app_users u where u.id=meals.owner_id and u.auth_user_id=(select auth.uid()))
);
create policy meal_items_read_own on public.meal_items for select to authenticated using (
  exists(select 1 from public.meals m join public.app_users u on u.id=m.owner_id
  where m.id=meal_items.meal_id and u.auth_user_id=(select auth.uid()))
);
create policy nutrition_profiles_read_own on public.nutrition_profiles for select to authenticated using (
  exists(select 1 from public.app_users u where u.id=nutrition_profiles.owner_id and u.auth_user_id=(select auth.uid()))
);
create policy ai_usage_read_own on public.ai_usage_logs for select to authenticated using (
  exists(select 1 from public.app_users u where u.id=ai_usage_logs.owner_id and u.auth_user_id=(select auth.uid()))
);
-- Server only. The API must validate Supabase JWT and resolve app_users.id before invoking.
-- Clients cannot supply snapshots or write individual meal rows via Data API.
create function public.save_nutrition_meal(p_owner uuid,p_request uuid,p_date date,p_type text,p_source text,p_items jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid; v_count integer; v_old public.meals%rowtype;
begin
  if p_owner is null or p_request is null or p_date is null or p_type is null or p_source is null
     or p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'invalid_request'; end if;
  if jsonb_array_length(p_items) not between 1 and 30 then raise exception 'invalid_items'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) e(value)
    where jsonb_typeof(e.value) <> 'object' or not (e.value ? 'food_id' and e.value ? 'grams')
      or jsonb_typeof(e.value->'food_id') <> 'string' or jsonb_typeof(e.value->'grams') <> 'number'
      or e.value - 'food_id' - 'grams' <> '{}'::jsonb) then raise exception 'invalid_item'; end if;
  if exists(select 1 from jsonb_array_elements(p_items) e(value)
    where (e.value->>'grams')::numeric not between 1 and 1500
       or (e.value->>'grams')::numeric <> round((e.value->>'grams')::numeric,3)) then raise exception 'invalid_grams'; end if;
  insert into public.meals(owner_id,request_id,meal_date,meal_type,source,request_payload)
    values(p_owner,p_request,p_date,p_type,p_source,p_items)
    on conflict(owner_id,request_id) do nothing returning id into v_id;
  if v_id is null then
    select * into strict v_old from public.meals where owner_id=p_owner and request_id=p_request;
    if v_old.meal_date is distinct from p_date or v_old.meal_type is distinct from p_type
       or v_old.source is distinct from p_source or v_old.request_payload is distinct from p_items
    then raise exception 'idempotency_conflict'; end if;
    return v_old.id;
  end if;
  insert into public.meal_items(meal_id,food_id,food_version,food_name,grams,kcal_per100g,protein_per100g,carbs_per100g,fat_per100g,fiber_per100g)
  select v_id,f.id,f.version,f.name,(e.value->>'grams')::numeric,f.kcal,f.protein,f.carbs,f.fat,f.fiber
  from jsonb_array_elements(p_items) e(value)
  join public.foods f on f.id=e.value->>'food_id' and f.published;
  get diagnostics v_count=row_count;
  if v_count <> jsonb_array_length(p_items) then raise exception 'unknown_or_unpublished_food'; end if;
  return v_id;
end $$;
revoke all on function public.save_nutrition_meal(uuid,uuid,date,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_nutrition_meal(uuid,uuid,date,text,text,jsonb) to service_role;
-- Server-only quota reservation. This protects FORMA, NOT the total shared Cloudflare account.
-- 8000 is an initial conservative internal ceiling; actual available quota must be checked externally.
-- Keep worker disabled until reservation estimate and provider-side free plan are confirmed.
create function public.reserve_nutrition_ai(p_owner uuid,p_request uuid,p_attempt smallint,p_model text,p_version text,p_reserve numeric)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_day date; v_id uuid; v_used numeric; v_photos integer;
begin
  if p_owner is null or p_request is null or p_attempt is null or p_attempt not in (1,2)
    or p_model is null or p_version is null or p_reserve is null or p_reserve not between 1 and 1000 then
    raise exception 'invalid_reservation'; end if;
  v_day=(clock_timestamp() at time zone 'UTC')::date;
  perform pg_advisory_xact_lock(hashtextextended('forma-nutrition-ai:'||v_day::text,0));
  if exists(select 1 from public.ai_usage_logs where owner_id=p_owner and request_id=p_request and attempt=p_attempt) then
    raise exception 'duplicate_attempt'; end if;
  if p_attempt=2 and not exists(select 1 from public.ai_usage_logs where owner_id=p_owner and request_id=p_request and attempt=1 and day_utc=v_day and status='invalid_response') then
    raise exception 'retry_not_allowed'; end if;
  select count(distinct request_id) into v_photos from public.ai_usage_logs where owner_id=p_owner and day_utc=v_day;
  if p_attempt=1 and v_photos>=3 then raise exception 'user_quota_exhausted'; end if;
  select coalesce(sum(greatest(reserved_neurons,coalesce(actual_neurons,0))),0) into v_used from public.ai_usage_logs where day_utc=v_day;
  if v_used+p_reserve>8000 then raise exception 'global_quota_exhausted'; end if;
  insert into public.ai_usage_logs(owner_id,request_id,attempt,day_utc,model,prompt_version,status,reserved_neurons)
    values(p_owner,p_request,p_attempt,v_day,p_model,p_version,'reserved',p_reserve) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reserve_nutrition_ai(uuid,uuid,smallint,text,text,numeric) from public,anon,authenticated;
grant execute on function public.reserve_nutrition_ai(uuid,uuid,smallint,text,text,numeric) to service_role;
commit;
