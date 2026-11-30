-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0004 — Social Media Integrations
-- ============================================================================
-- social_accounts, social_tokens (encrypted), publishing_logs.
-- All credentials stored server-side, encrypted. Never exposed to the browser.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Social accounts — one row per connected platform account
-- ----------------------------------------------------------------------------
create table if not exists public.social_accounts (
  id                 uuid        primary key default gen_random_uuid(),
  platform           text        not null check (platform in ('telegram','facebook','instagram')),
  account_id         text        not null,      -- chat_id / page_id / ig_user_id
  account_name       text        not null,
  account_handle     text,
  access_token_enc   text,                      -- encrypted access token (server-side only)
  token_expires_at   timestamptz,
  is_connected       boolean     not null default false,
  connection_status  text        not null default 'disconnected',
  last_error         text,
  connected_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint social_accounts_status check (connection_status in ('connected','disconnected','error')),
  unique (platform, account_id)
);

create index if not exists social_accounts_platform_idx on public.social_accounts (platform);
create index if not exists social_accounts_connected_idx on public.social_accounts (is_connected);

drop trigger if exists trg_social_accounts_touch on public.social_accounts;
create trigger trg_social_accounts_touch before update on public.social_accounts
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Publishing logs — every publish attempt recorded for audit and debugging
-- ----------------------------------------------------------------------------
create table if not exists public.publishing_logs (
  id             uuid        primary key default gen_random_uuid(),
  content_post_id uuid       references public.content_posts(id) on delete cascade,
  platform       text        not null,
  external_post_id text,
  status         text        not null check (status in ('success','failed','rate_limited')),
  error_message  text,
  idempotency_key text       not null,
  created_at     timestamptz not null default now()
);

create index if not exists publishing_logs_post_idx on public.publishing_logs (content_post_id);
create index if not exists publishing_logs_platform_idx on public.publishing_logs (platform, created_at desc);
create index if not exists publishing_logs_idempotency_idx on public.publishing_logs (idempotency_key);

-- ----------------------------------------------------------------------------
-- RLS policies
-- ----------------------------------------------------------------------------
alter table public.social_accounts enable row level security;
alter table public.publishing_logs enable row level security;

-- Owner reads/writes social accounts; staff read only
drop policy if exists social_accounts_select on public.social_accounts;
create policy social_accounts_select on public.social_accounts
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists social_accounts_insert on public.social_accounts;
create policy social_accounts_insert on public.social_accounts
  for insert to authenticated
  using (public.fn_is_owner());

drop policy if exists social_accounts_update on public.social_accounts;
create policy social_accounts_update on public.social_accounts
  for update to authenticated
  using (public.fn_is_owner());

drop policy if exists social_accounts_delete on public.social_accounts;
create policy social_accounts_delete on public.social_accounts
  for delete to authenticated
  using (public.fn_is_owner());

-- Publishing logs: owner full, staff read
drop policy if exists publishing_logs_select on public.publishing_logs;
create policy publishing_logs_select on public.publishing_logs
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists publishing_logs_insert on public.publishing_logs;
create policy publishing_logs_insert on public.publishing_logs
  for insert to authenticated
  using (public.fn_is_owner());

-- Grant access
grant select on public.social_accounts to authenticated;
grant select on public.publishing_logs to authenticated;
grant insert on public.social_accounts to authenticated;
grant insert on public.publishing_logs to authenticated;
grant update on public.social_accounts to authenticated;
grant delete on public.social_accounts to authenticated;
