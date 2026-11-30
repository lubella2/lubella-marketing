-- ============================================================================
-- LuBella AI Marketing Manager  |  Migration 0006 — Client Engagement Inbox
-- ============================================================================
-- conversations, incoming_messages, outgoing_replies.
-- Incoming client messages from Telegram + Meta (FB Pages, Instagram DM).
-- Replies send directly (no approval gate) per product decision.
-- RLS: owner full access, staff read + assign + reply.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Conversations — one per platform+external user (chat / page+scoped IG user)
-- ----------------------------------------------------------------------------
create table if not exists public.conversations (
  id                  uuid        primary key default gen_random_uuid(),
  platform            text        not null check (platform in ('telegram','facebook','instagram')),
  external_user_id    text        not null,        -- chat_id / fb psid / ig ig_id
  external_user_name  text,                        -- display name / username
  external_user_handle text,                       -- @handle if available
  status              text        not null default 'active',  -- active | archived | blocked
  assigned_to         uuid        references public.profiles(id),  -- staff member
  unread_count        integer     not null default 0,
  last_message_at     timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint conversations_status check (status in ('active','archived','blocked')),
  unique (platform, external_user_id)
);

create index if not exists conversations_platform_idx on public.conversations (platform);
create index if not exists conversations_assigned_idx on public.conversations (assigned_to);
create index if not exists conversations_last_msg_idx on public.conversations (last_message_at desc);
create index if not exists conversations_unread_idx on public.conversations (unread_count) where unread_count > 0;

drop trigger if exists trg_conversations_touch on public.conversations;
create trigger trg_conversations_touch before update on public.conversations
  for each row execute function public.fn_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Incoming messages — messages clients sent TO us
-- ----------------------------------------------------------------------------
create table if not exists public.incoming_messages (
  id                 uuid        primary key default gen_random_uuid(),
  conversation_id    uuid        not null references public.conversations(id) on delete cascade,
  platform           text        not null check (platform in ('telegram','facebook','instagram')),
  external_message_id text,                        -- platform message id (telegram message_id, ig mid, etc.)
  sender_type        text        not null default 'client',  -- client | system
  message_type       text        not null default 'text',    -- text | image | video | file
  content            text,                        -- message text (for text messages)
  media_url          text,                        -- URL to attached media
  received_at        timestamptz not null default now(),
  is_read            boolean     not null default false,
  ai_suggested_reply text,                        -- AI draft for the agent to use
  ai_suggested_at    timestamptz,
  constraint incoming_messages_sender check (sender_type in ('client','system')),
  constraint incoming_messages_type check (message_type in ('text','image','video','file'))
);

create index if not exists incoming_messages_conv_idx on public.incoming_messages (conversation_id, received_at desc);
create index if not exists incoming_messages_unread_idx on public.incoming_messages (is_read, received_at desc) where is_read = false;
create index if not exists incoming_messages_platform_idx on public.incoming_messages (platform, received_at desc);

-- ----------------------------------------------------------------------------
-- Outgoing replies — messages we send TO clients
-- ----------------------------------------------------------------------------
create table if not exists public.outgoing_replies (
  id                uuid        primary key default gen_random_uuid(),
  conversation_id   uuid        not null references public.conversations(id) on delete cascade,
  platform          text        not null check (platform in ('telegram','facebook','instagram')),
  external_message_id text,                        -- platform message id after send
  content           text        not null,
  message_type      text        not null default 'text',
  ai_assisted       boolean     not null default false,  -- was reply AI-suggested?
  sent_by           uuid        not null references public.profiles(id),
  sent_at           timestamptz not null default now(),
  status            text        not null default 'sent',  -- sent | failed | rate_limited
  error_message     text,
  constraint outgoing_replies_type check (message_type in ('text','image','video','file')),
  constraint outgoing_replies_status check (status in ('sent','failed','rate_limited'))
);

create index if not exists outgoing_replies_conv_idx on public.outgoing_replies (conversation_id, sent_at desc);
create index if not exists outgoing_replies_platform_idx on public.outgoing_replies (platform, sent_at desc);

-- ----------------------------------------------------------------------------
-- RLS policies
-- ----------------------------------------------------------------------------
alter table public.conversations enable row level security;
alter table public.incoming_messages enable row level security;
alter table public.outgoing_replies enable row level security;

-- Conversations: owner full, staff read + update assignment
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists conversations_insert on public.conversations;
create policy conversations_insert on public.conversations
  for insert to authenticated
  using (public.fn_is_owner());

drop policy if exists conversations_update on public.conversations;
create policy conversations_update on public.conversations
  for update to authenticated
  using (public.fn_is_internal());

drop policy if exists conversations_delete on public.conversations;
create policy conversations_delete on public.conversations
  for delete to authenticated
  using (public.fn_is_owner());

-- Incoming messages: owner + staff read; system inserts
drop policy if exists incoming_messages_select on public.incoming_messages;
create policy incoming_messages_select on public.incoming_messages
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists incoming_messages_insert on public.incoming_messages;
create policy incoming_messages_insert on public.incoming_messages
  for insert to authenticated
  using (public.fn_is_owner());

drop policy if exists incoming_messages_update on public.incoming_messages;
create policy incoming_messages_update on public.incoming_messages
  for update to authenticated
  using (public.fn_is_internal());

-- Outgoing replies: owner + staff read + insert; owner delete
drop policy if exists outgoing_replies_select on public.outgoing_replies;
create policy outgoing_replies_select on public.outgoing_replies
  for select to authenticated
  using (public.fn_is_internal());

drop policy if exists outgoing_replies_insert on public.outgoing_replies;
create policy outgoing_replies_insert on public.outgoing_replies
  for insert to authenticated
  using (public.fn_is_internal());

drop policy if exists outgoing_replies_delete on public.outgoing_replies;
create policy outgoing_replies_delete on public.outgoing_replies
  for delete to authenticated
  using (public.fn_is_owner());

-- Grants
grant select on public.conversations to authenticated;
grant insert on public.conversations to authenticated;
grant update on public.conversations to authenticated;
grant delete on public.conversations to authenticated;

grant select on public.incoming_messages to authenticated;
grant insert on public.incoming_messages to authenticated;
grant update on public.incoming_messages to authenticated;

grant select on public.outgoing_replies to authenticated;
grant insert on public.outgoing_replies to authenticated;
grant delete on public.outgoing_replies to authenticated;
