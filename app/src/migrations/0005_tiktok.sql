-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0005 — TikTok Integration
-- ============================================================================
-- Add TikTok platform support to social_accounts and publishing_logs.
-- TikTok Content Posting API requires app review before publishing is fully
-- operational. Until review is approved, the connector works in "sandbox"
-- mode with limited test users.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Add 'tiktok' to the platform check constraint
-- ----------------------------------------------------------------------------
-- Drop the old constraint and recreate with 'tiktok' included.
alter table public.social_accounts
  drop constraint if exists social_accounts_status;

alter table public.social_accounts
  add constraint social_accounts_platform_check
  check (platform in ('telegram','facebook','instagram','tiktok'));

alter table public.social_accounts
  add constraint social_accounts_status
  check (connection_status in ('connected','disconnected','error'));

-- ----------------------------------------------------------------------------
-- TikTok-specific token fields
-- ----------------------------------------------------------------------------
-- TikTok uses short-lived access tokens (~60 days for Content Posting API)
-- plus a refresh token for token rotation. We store both encrypted.
alter table public.social_accounts
  add column if not exists tiktok_refresh_token_enc text;

alter table public.social_accounts
  add column if not exists tiktok_token_expires_at timestamptz;

-- ----------------------------------------------------------------------------
-- Index for TikTok accounts
-- ----------------------------------------------------------------------------
create index if not exists social_accounts_tiktok_idx
  on public.social_accounts (platform, is_connected)
  where platform = 'tiktok';

-- ----------------------------------------------------------------------------
-- Comment documenting the review requirement
-- ----------------------------------------------------------------------------
comment on table public.social_accounts is
  'Connected social media accounts. TikTok accounts require an approved TikTok
  Developer application and Content Posting API review before publishing to
  public users is fully operational. Until then, sandbox mode limits publishing
  to test users only.';
