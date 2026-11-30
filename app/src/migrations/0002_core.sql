-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0002 — Core tables
-- ============================================================================
-- campaigns, content_posts, content_assets, post_targets, approvals,
-- publishing_jobs, post_metrics, campaign_metrics, product_cache, sync_runs,
-- ai_generations.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Campaigns
-- ----------------------------------------------------------------------------
create table if not exists public.campaigns (
  id                    uuid        primary key default gen_random_uuid(),
  name                  text        not null,
  objective             text        not null,
  product_ids           uuid[]      not null default '{}',
  target_audience       text,
  platforms             text[]      not null default '{}',
  start_date            date        not null,
  end_date              date,
  status                text        not null default 'DRAFT',
  budget                numeric(14,2),
  performance_indicators jsonb,
  created_by            uuid        references public.profiles(id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint campaigns_status check (status in ('DRAFT','ACTIVE','PAUSED','COMPLETED','CANCELLED')),
  constraint campaigns_dates check (end_date is null or end_date >= start_date)
);

create index if not exists campaigns_status_idx on public.campaigns (status);
create index if not exists campaigns_created_idx on public.campaigns (created_at desc);

drop trigger if exists trg_campaigns_touch on public.campaigns;
create trigger trg_campaigns_touch before update on public.campaigns
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Content posts — approval-gated publishing
-- ----------------------------------------------------------------------------
create table if not exists public.content_posts (
  id                 uuid        primary key default gen_random_uuid(),
  campaign_id        uuid        references public.campaigns(id) on delete set null,
  title              text        not null,
  caption            text        not null,
  hashtags           text[]      not null default '{}',
  product_ids        uuid[]      not null default '{}',
  image_urls         text[]      not null default '{}',
  target_platform    text        not null,
  suggested_time     timestamptz,
  campaign_objective text,
  ai_metadata        jsonb,
  status             text        not null default 'Draft',
  version            int         not null default 1,
  approved_by        uuid        references public.profiles(id),
  approved_at        timestamptz,
  created_by         uuid        not null references public.profiles(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint content_posts_status check (status in (
    'Draft','Generating','Pending Approval','Changes Requested','Rejected',
    'Approved','Scheduled','Publishing','Published','Failed'
  ))
);

create index if not exists content_posts_status_idx on public.content_posts (status);
create index if not exists content_posts_campaign_idx on public.content_posts (campaign_id);
create index if not exists content_posts_created_idx on public.content_posts (created_at desc);

drop trigger if exists trg_content_posts_touch on public.content_posts;
create trigger trg_content_posts_touch before update on public.content_posts
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Content assets (images/video attached to a post)
-- ----------------------------------------------------------------------------
create table if not exists public.content_assets (
  id             uuid        primary key default gen_random_uuid(),
  content_post_id uuid       not null references public.content_posts(id) on delete cascade,
  asset_type     text        not null check (asset_type in ('image','video')),
  url            text        not null,
  storage_path   text        not null,
  file_size      int,
  created_at     timestamptz not null default now()
);

create index if not exists content_assets_post_idx on public.content_assets (content_post_id);

-- ----------------------------------------------------------------------------
-- Post targets — one per platform target, with idempotency key
-- ----------------------------------------------------------------------------
create table if not exists public.post_targets (
  id             uuid        primary key default gen_random_uuid(),
  content_post_id uuid       not null references public.content_posts(id) on delete cascade,
  platform       text        not null,
  external_post_id text,
  status         text        not null default 'Queued',
  published_at   timestamptz,
  error_message  text,
  retry_count    int         not null default 0,
  idempotency_key text       not null unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint post_targets_status check (status in ('Queued','Publishing','Published','Failed'))
);

create index if not exists post_targets_post_idx on public.post_targets (content_post_id);
create index if not exists post_targets_platform_idx on public.post_targets (platform, status);

drop trigger if exists trg_post_targets_touch on public.post_targets;
create trigger trg_post_targets_touch before update on public.post_targets
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Approvals — version-specific; editing approved content invalidates prior approval
-- ----------------------------------------------------------------------------
create table if not exists public.approvals (
  id          uuid        primary key default gen_random_uuid(),
  content_post_id uuid    not null references public.content_posts(id) on delete cascade,
  version     int         not null,
  status      text        not null default 'Pending',
  reviewer_id uuid        references public.profiles(id),
  reviewer_name text,
  comment     text,
  created_at  timestamptz not null default now(),
  constraint approvals_status check (status in ('Pending','Approved','Rejected','Changes Requested')),
  unique (content_post_id, version)
);

create index if not exists approvals_post_idx on public.approvals (content_post_id);
create index if not exists approvals_status_idx on public.approvals (status);

-- ----------------------------------------------------------------------------
-- Publishing jobs — retryable queue
-- ----------------------------------------------------------------------------
create table if not exists public.publishing_jobs (
  id             uuid        primary key default gen_random_uuid(),
  content_post_id uuid       not null references public.content_posts(id) on delete cascade,
  platform       text        not null,
  status         text        not null default 'Queued',
  external_post_id text,
  error_message  text,
  scheduled_at   timestamptz,
  published_at   timestamptz,
  retry_count    int         not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint publishing_jobs_status check (status in ('Queued','Publishing','Published','Failed'))
);

create index if not exists publishing_jobs_status_idx on public.publishing_jobs (status);
create index if not exists publishing_jobs_post_idx on public.publishing_jobs (content_post_id);

drop trigger if exists trg_publishing_jobs_touch on public.publishing_jobs;
create trigger trg_publishing_jobs_touch before update on public.publishing_jobs
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Post metrics — per-post platform metrics
-- ----------------------------------------------------------------------------
create table if not exists public.post_metrics (
  id             uuid        primary key default gen_random_uuid(),
  content_post_id uuid       not null references public.content_posts(id) on delete cascade,
  platform       text        not null,
  post_date      date        not null,
  reach          int         not null default 0,
  impressions    int         not null default 0,
  likes          int         not null default 0,
  comments       int         not null default 0,
  shares         int         not null default 0,
  clicks         int         not null default 0,
  engagement_rate numeric(6,4),
  collected_at   timestamptz not null default now()
);

create index if not exists post_metrics_post_idx on public.post_metrics (content_post_id);
create index if not exists post_metrics_date_idx on public.post_metrics (post_date desc);

-- ----------------------------------------------------------------------------
-- Campaign metrics — per-day rollups
-- ----------------------------------------------------------------------------
create table if not exists public.campaign_metrics (
  id                 uuid        primary key default gen_random_uuid(),
  campaign_id        uuid        not null references public.campaigns(id) on delete cascade,
  date               date        not null,
  posts_published    int         not null default 0,
  total_reach        int         not null default 0,
  total_impressions  int         not null default 0,
  total_likes        int         not null default 0,
  total_comments     int         not null default 0,
  total_shares       int         not null default 0,
  total_clicks       int         not null default 0,
  attributed_orders  int,
  attributed_revenue numeric(14,2),
  collected_at       timestamptz not null default now(),
  unique (campaign_id, date)
);

create index if not exists campaign_metrics_campaign_idx on public.campaign_metrics (campaign_id);
create index if not exists campaign_metrics_date_idx on public.campaign_metrics (date desc);

-- ----------------------------------------------------------------------------
-- Product cache — read-only mirror from the management app
-- ----------------------------------------------------------------------------
create table if not exists public.product_cache (
  id                 uuid        primary key default gen_random_uuid(),
  product_id         uuid        not null,   -- id in the management app
  product_code       text        not null,
  name               text        not null,
  category           text,
  selling_price      numeric(14,2) not null,
  image_url          text,
  description        text,
  available_inventory int,
  status             text        not null check (status in ('AVAILABLE','LOW','OUT')),
  synced_at          timestamptz not null default now()
);

create index if not exists product_cache_code_idx on public.product_cache (product_code);
create index if not exists product_cache_synced_idx on public.product_cache (synced_at desc);

-- ----------------------------------------------------------------------------
-- Sync runs — log of connector syncs
-- ----------------------------------------------------------------------------
create table if not exists public.sync_runs (
  id            uuid        primary key default gen_random_uuid(),
  source        text        not null default 'manual',
  status        text        not null default 'RUNNING',
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  table_count   int,
  row_count     bigint,
  error_message text,
  constraint sync_runs_status check (status in ('RUNNING','SUCCESS','FAILED'))
);

create index if not exists sync_runs_started_idx on public.sync_runs (started_at desc);

-- ----------------------------------------------------------------------------
-- AI generations — log of AI agent outputs
-- ----------------------------------------------------------------------------
create table if not exists public.ai_generations (
  id          uuid        primary key default gen_random_uuid(),
  agent       text        not null,
  prompt      text        not null,
  output      jsonb       not null,
  status      text        not null default 'PENDING',
  created_by  uuid        references public.profiles(id),
  created_at  timestamptz not null default now(),
  constraint ai_generations_status check (status in ('PENDING','COMPLETED','FAILED'))
);

create index if not exists ai_generations_agent_idx on public.ai_generations (agent);
create index if not exists ai_generations_created_idx on public.ai_generations (created_at desc);
