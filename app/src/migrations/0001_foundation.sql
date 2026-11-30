-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0001 — Foundation
-- ============================================================================
-- Enums, profiles, brand settings, audit log.
-- Target: PostgreSQL 15+ (Supabase runs 17).
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- Roles
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.marketing_role as enum ('OWNER','STAFF');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- Profiles — mirrors Supabase Auth users 1:1
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid        primary key,      -- = auth.users.id
  email        text        unique not null,
  full_name    text        not null,
  role         public.marketing_role not null,
  active       boolean     not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role) where active;

-- ----------------------------------------------------------------------------
-- Brand settings — one row, the shop's public identity
-- ----------------------------------------------------------------------------
create table if not exists public.brand_settings (
  id             uuid        primary key default gen_random_uuid(),
  business_name  text        not null default 'LuBella Cosmetics & Accessories',
  tagline        text,
  primary_color  text        not null default '#8B1C62',
  secondary_color text       not null default '#3B82F6',
  logo_url       text,
  whatsapp_number text,
  telegram_username text,
  address        text,
  working_hours  text,
  updated_at     timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Audit log — append-only, immutable
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid,
  actor_email  text,
  action       text        not null,
  entity_type  text        not null,
  entity_id    uuid,
  old_value    jsonb,
  new_value    jsonb,
  note         text,
  created_at   timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index if not exists audit_logs_action_idx on public.audit_logs (action);

-- ----------------------------------------------------------------------------
-- updated_at trigger
-- ----------------------------------------------------------------------------
create or replace function public.fn_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.fn_touch_updated_at();

drop trigger if exists trg_brand_settings_touch on public.brand_settings;
create trigger trg_brand_settings_touch before update on public.brand_settings
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Audit helper
-- ----------------------------------------------------------------------------
create or replace function public.fn_audit(
  p_action      text,
  p_entity_type text,
  p_entity_id   uuid default null,
  p_old         jsonb default null,
  p_new         jsonb default null,
  p_note        text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
begin
  select email into v_email from public.profiles where id = v_actor;
  insert into public.audit_logs (user_id, actor_email, action, entity_type, entity_id, old_value, new_value, note)
  values (v_actor, v_email, p_action, p_entity_type, p_entity_id, p_old, p_new, p_note);
end $$;

-- ----------------------------------------------------------------------------
-- Generic row audit trigger (attached to tables that need change history)
-- ----------------------------------------------------------------------------
create or replace function public.fn_audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_entity_id uuid;
begin
  select email into v_email from public.profiles where id = v_actor;

  if (tg_op = 'DELETE') then
    v_entity_id := (to_jsonb(old) ->> 'id')::uuid;
    insert into public.audit_logs (user_id, actor_email, action, entity_type, entity_id, old_value)
    values (v_actor, v_email, tg_table_name || '_DELETE', tg_table_name, v_entity_id, to_jsonb(old));
    return old;
  elsif (tg_op = 'UPDATE') then
    v_entity_id := (to_jsonb(new) ->> 'id')::uuid;
    insert into public.audit_logs (user_id, actor_email, action, entity_type, entity_id, old_value, new_value)
    values (v_actor, v_email, tg_table_name || '_UPDATE', tg_table_name, v_entity_id, to_jsonb(old), to_jsonb(new));
    return new;
  else
    v_entity_id := (to_jsonb(new) ->> 'id')::uuid;
    insert into public.audit_logs (user_id, actor_email, action, entity_type, entity_id, new_value)
    values (v_actor, v_email, tg_table_name || '_INSERT', tg_table_name, v_entity_id, to_jsonb(new));
    return new;
  end if;
end $$;
