-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0003 — RLS + privileges
-- ============================================================================
-- DEFAULT DENY. Owner can do everything. Staff can read everything but cannot
-- approve, publish, create campaigns, or write settings.
-- ============================================================================

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;

-- Enable RLS on every table
do $$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', r.relname);
  end loop;
end $$;

-- Strip all default grants
do $$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','v','m','f')
  loop
    execute format('revoke all on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

revoke all on all functions in schema public from public, anon, authenticated;

-- Grant read to authenticated on all marketing tables
grant select on public.profiles to authenticated;
grant select on public.brand_settings to authenticated;
grant select on public.campaigns to authenticated;
grant select on public.content_posts to authenticated;
grant select on public.content_assets to authenticated;
grant select on public.post_targets to authenticated;
grant select on public.approvals to authenticated;
grant select on public.publishing_jobs to authenticated;
grant select on public.post_metrics to authenticated;
grant select on public.campaign_metrics to authenticated;
grant select on public.product_cache to authenticated;
grant select on public.sync_runs to authenticated;
grant select on public.ai_generations to authenticated;
grant select on public.audit_logs to authenticated;

-- RLS policies

-- profiles: owner sees all; staff see only themselves
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (public.fn_is_owner() or id = auth.uid());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (public.fn_is_owner());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.fn_is_owner() or id = auth.uid())
  with check (public.fn_is_owner() or id = auth.uid());

-- brand_settings: owner writes; everyone reads
drop policy if exists brand_settings_select on public.brand_settings;
create policy brand_settings_select on public.brand_settings
  for select to authenticated using (true);

drop policy if exists brand_settings_insert on public.brand_settings;
create policy brand_settings_insert on public.brand_settings
  for insert to authenticated using (public.fn_is_owner());

drop policy if exists brand_settings_update on public.brand_settings;
create policy brand_settings_update on public.brand_settings
  for update to authenticated using (public.fn_is_owner());

-- campaigns: owner full; staff read only
drop policy if exists campaigns_select on public.campaigns;
create policy campaigns_select on public.campaigns
  for select to authenticated using (public.fn_is_internal());

drop policy if exists campaigns_insert on public.campaigns;
create policy campaigns_insert on public.campaigns
  for insert to authenticated using (public.fn_is_owner());

drop policy if exists campaigns_update on public.campaigns;
create policy campaigns_update on public.campaigns
  for update to authenticated using (public.fn_is_owner());

drop policy if exists campaigns_delete on public.campaigns;
create policy campaigns_delete on public.campaigns
  for delete to authenticated using (public.fn_is_owner());

-- content_posts: owner full; staff read + create (own drafts)
drop policy if exists content_posts_select on public.content_posts;
create policy content_posts_select on public.content_posts
  for select to authenticated using (public.fn_is_internal());

drop policy if exists content_posts_insert on public.content_posts;
create policy content_posts_insert on public.content_posts
  for insert to authenticated
  with check (public.fn_is_internal() and created_by = auth.uid());

drop policy if exists content_posts_update on public.content_posts;
create policy content_posts_update on public.content_posts
  for update to authenticated
  using (public.fn_is_owner() or (created_by = auth.uid() and status in ('Draft','Rejected')));

drop policy if exists content_posts_delete on public.content_posts;
create policy content_posts_delete on public.content_posts
  for delete to authenticated
  using (public.fn_is_owner() or (created_by = auth.uid() and status = 'Draft'));

-- content_assets: owner full; staff read + create for own posts
drop policy if exists content_assets_select on public.content_assets;
create policy content_assets_select on public.content_assets
  for select to authenticated using (public.fn_is_internal());

drop policy if exists content_assets_insert on public.content_assets;
create policy content_assets_insert on public.content_assets
  for insert to authenticated
  with check (public.fn_is_internal());

drop policy if exists content_assets_delete on public.content_assets;
create policy content_assets_delete on public.content_assets
  for delete to authenticated using (public.fn_is_owner());

-- post_targets, approvals, publishing_jobs: owner full; staff read only
drop policy if exists post_targets_select on public.post_targets;
create policy post_targets_select on public.post_targets
  for select to authenticated using (public.fn_is_internal());

drop policy if exists post_targets_insert on public.post_targets;
create policy post_targets_insert on public.post_targets
  for insert to authenticated using (public.fn_is_owner());

drop policy if exists post_targets_update on public.post_targets;
create policy post_targets_update on public.post_targets
  for update to authenticated using (public.fn_is_owner());

drop policy if exists approvals_select on public.approvals;
create policy approvals_select on public.approvals
  for select to authenticated using (public.fn_is_internal());

drop policy if exists approvals_insert on public.approvals;
create policy approvals_insert on public.approvals
  for insert to authenticated using (public.fn_is_owner());

drop policy if exists approvals_update on public.approvals;
create policy approvals_update on public.approvals
  for update to authenticated using (public.fn_is_owner());

drop policy if exists publishing_jobs_select on public.publishing_jobs;
create policy publishing_jobs_select on public.publishing_jobs
  for select to authenticated using (public.fn_is_internal());

drop policy if exists publishing_jobs_insert on public.publishing_jobs;
create policy publishing_jobs_insert on public.publishing_jobs
  for insert to authenticated using (public.fn_is_owner());

drop policy if exists publishing_jobs_update on public.publishing_jobs;
create policy publishing_jobs_update on public.publishing_jobs
  for update to authenticated using (public.fn_is_owner());

-- post_metrics, campaign_metrics, product_cache, sync_runs, ai_generations, audit_logs:
-- owner full; staff read only
do $$
declare
  r record;
begin
  for r in
    select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname in (
        'post_metrics','campaign_metrics','product_cache','sync_runs',
        'ai_generations','audit_logs'
      )
  loop
    execute format($$
      drop policy if exists %1I_select on public.%1I;
      create policy %1I_select on public.%1I
        for select to authenticated using (public.fn_is_internal());

      drop policy if exists %1I_insert on public.%1I;
      create policy %1I_insert on public.%1I
        for insert to authenticated using (public.fn_is_owner());

      drop policy if exists %1I_update on public.%1I;
      create policy %1I_update on public.%1I
        for update to authenticated using (public.fn_is_owner());
    $$, r.relname);
  end loop;
end $$;

-- service_role gets everything (server-side jobs)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

-- ----------------------------------------------------------------------------
-- Security helper functions
-- ----------------------------------------------------------------------------
create or replace function public.fn_is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'OWNER' and p.active
  );
$$;

create or replace function public.fn_is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'STAFF' and p.active
  );
$$;

create or replace function public.fn_is_internal()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('OWNER','STAFF') and p.active
  );
$$;
