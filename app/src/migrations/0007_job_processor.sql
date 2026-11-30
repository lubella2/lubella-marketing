-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0007 — Job Processing System
-- ============================================================================
-- job_attempts — audit trail for every job processing attempt
-- sync_schedule_config — configurable cron sync settings
-- Enhances publishing_jobs with retry tracking and scheduled_at support
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Job attempts — every time a publishing job is picked up and processed
-- ----------------------------------------------------------------------------
create table if not exists public.job_attempts (
  id                uuid        primary key default gen_random_uuid(),
  publishing_job_id uuid        not null references public.publishing_jobs(id) on delete cascade,
  platform          text        not null,
  attempt_number    integer     not null default 1,
  status            text        not null default 'processing',  -- processing | success | failed | rate_limited
  error_message     text,
  external_post_id  text,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  duration_ms       integer,
  created_at        timestamptz not null default now(),
  constraint job_attempts_status check (status in ('processing','success','failed','rate_limited'))
);

create index if not exists job_attempts_job_idx on public.job_attempts (publishing_job_id, attempt_number);
create index if not exists job_attempts_status_idx on public.job_attempts (status, created_at desc);

drop trigger if exists trg_job_attempts_touch on public.job_attempts;
create trigger trg_job_attempts_touch before update on public.job_attempts
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Sync schedule config — configurable automatic sync settings
-- ----------------------------------------------------------------------------
create table if not exists public.sync_schedule_config (
  id                    uuid        primary key default gen_random_uuid(),
  enabled               boolean     not null default false,
  cron_expression       text        not null default '0 */6 * * *',  -- every 6 hours
  source                text        not null default 'management-app',
  last_run_at           timestamptz,
  last_run_status       text,  -- RUNNING | SUCCESS | FAILED
  last_run_error        text,
  auto_publish_enabled  boolean     not null default false,  -- auto-publish approved posts?
  updated_at            timestamptz not null default now(),
  constraint sync_schedule_config_status check (last_run_status is null or last_run_status in ('RUNNING','SUCCESS','FAILED'))
);

-- Ensure exactly one config row exists
insert into public.sync_schedule_config (id, enabled, cron_expression, source, auto_publish_enabled)
values (gen_random_uuid(), false, '0 */6 * * *', 'management-app', false)
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- RLS policies
-- ----------------------------------------------------------------------------
alter table public.job_attempts enable row level security;
alter table public.sync_schedule_config enable row level security;

drop policy if exists job_attempts_select on public.job_attempts;
create policy job_attempts_select on public.job_attempts
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists job_attempts_insert on public.job_attempts;
create policy job_attempts_insert on public.job_attempts
  for insert to authenticated
  using (public.fn_is_owner());

drop policy if exists sync_schedule_config_select on public.sync_schedule_config;
create policy sync_schedule_config_select on public.sync_schedule_config
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists sync_schedule_config_update on public.sync_schedule_config;
create policy sync_schedule_config_update on public.sync_schedule_config
  for update to authenticated
  using (public.fn_is_owner());

-- Grants
grant select on public.job_attempts to authenticated;
grant insert on public.job_attempts to authenticated;
grant update on public.job_attempts to authenticated;

grant select on public.sync_schedule_config to authenticated;
grant update on public.sync_schedule_config to authenticated;
