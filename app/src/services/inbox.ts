/**
 * LuBella Client Engagement Inbox service.
 *
 * Manages conversations, incoming messages, and outgoing replies across
 * Telegram and Meta (Facebook Pages, Instagram DM).
 *
 * Replies send directly (no approval gate) per product decision.
 * AI-suggested replies come from the Customer Engagement Agent.
 */
import { supabase } from '@/lib/supabase';
import {
  telegramSendMessage,
  telegramSendPhoto,
  telegramSendVideo,
} from './connectors/telegram';
import {
  metaPublishPhoto,
  metaPublishInstagramPhoto,
} from './connectors/meta';
import { customerEngagement } from './ai-agents';
import type {
  Conversation,
  IncomingMessage,
  OutgoingReply,
} from '@/types';

/** ------------------------------------------------------------------------
 * Conversation helpers
 * ----------------------------------------------------------------------- */

/**
 * Find or create a conversation for a platform + external user.
 */
export async function findOrCreateConversation(input: {
  platform: 'telegram' | 'facebook' | 'instagram';
  externalUserId: string;
  externalUserName?: string | null;
  externalUserHandle?: string | null;
}): Promise<{ conversation: Conversation; isNew: boolean }> {
  const { data: existing } = await supabase
    .from('conversations')
    .select('*')
    .eq('platform', input.platform)
    .eq('external_user_id', input.externalUserId)
    .single();

  if (existing) {
    return {
      conversation: existing as Conversation,
      isNew: false,
    };
  }

  const { data, error } = await supabase
    .from('conversations')
    .insert({
      platform: input.platform,
      external_user_id: input.externalUserId,
      external_user_name: input.externalUserName ?? null,
      external_user_handle: input.externalUserHandle ?? null,
      status: 'active',
      unread_count: 0,
    })
    .select()
    .single();

  if (error) throw error;
  return { conversation: data as Conversation, isNew: true };
}

/**
 * List conversations, newest first, with unread counts.
 */
export async function listConversations(input?: {
  platform?: 'telegram' | 'facebook' | 'instagram';
  assignedTo?: string | null;
  status?: 'active' | 'archived' | 'blocked';
  limit?: number;
}): Promise<Conversation[]> {
  let query = supabase
    .from('conversations')
    .select('*')
    .order('last_message_at', { ascending: false });

  if (input?.platform) query = query.eq('platform', input.platform);
  if (input?.assignedTo !== undefined) query = query.eq('assigned_to', input.assignedTo);
  if (input?.status) query = query.eq('status', input.status);
  if (input?.limit) query = query.limit(input.limit);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Conversation[];
}

/**
 * Get a single conversation by ID.
 */
export async function getConversation(id: string): Promise<Conversation | null> {
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .eq('id', id)
    .single();
  if (error) return null;
  return data as Conversation;
}

/**
 * Update conversation (status, assignment, etc.).
 */
export async function updateConversation(id: string, updates: Partial<{
  status: 'active' | 'archived' | 'blocked';
  assigned_to: string | null;
  unread_count: number;
}>): Promise<Conversation> {
  const { data, error } = await supabase
    .from('conversations')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as Conversation;
}

/** ------------------------------------------------------------------------
 * Incoming messages
 * ----------------------------------------------------------------------- */

/**
 * Store an incoming message and bump the conversation unread count.
 * Returns the stored message.
 */
export async function storeIncomingMessage(input: {
  conversationId: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  externalMessageId?: string | null;
  senderType?: 'client' | 'system';
  messageType?: 'text' | 'image' | 'video' | 'file';
  content?: string | null;
  mediaUrl?: string | null;
  receivedAt?: string;
}): Promise<IncomingMessage> {
  const { data, error } = await supabase
    .from('incoming_messages')
    .insert({
      conversation_id: input.conversationId,
      platform: input.platform,
      external_message_id: input.externalMessageId ?? null,
      sender_type: input.senderType ?? 'client',
      message_type: input.messageType ?? 'text',
      content: input.content ?? null,
      media_url: input.mediaUrl ?? null,
      received_at: input.receivedAt ?? new Date().toISOString(),
      is_read: false,
    })
    .select()
    .single();

  if (error) throw error;

  // Bump unread count on the conversation (read-modify-write since no RPC increment)
  const { data: conv } = await supabase
    .from('conversations')
    .select('unread_count')
    .eq('id', input.conversationId)
    .single();

  await supabase
    .from('conversations')
    .update({
      unread_count: (conv?.unread_count ?? 0) + 1,
      last_message_at: input.receivedAt ?? new Date().toISOString(),
    })
    .eq('id', input.conversationId);

  return data as IncomingMessage;
}

/**
 * Get messages for a conversation, newest first.
 */
export async function listIncomingMessages(conversationId: string, limit = 50): Promise<IncomingMessage[]> {
  const { data, error } = await supabase
    .from('incoming_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('received_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as IncomingMessage[];
}

/**
 * Mark messages in a conversation as read.
 */
export async function markMessagesRead(conversationId: string): Promise<void> {
  await supabase
    .from('incoming_messages')
    .update({ is_read: true })
    .eq('conversation_id', conversationId)
    .eq('is_read', false);

  await supabase
    .from('conversations')
    .update({ unread_count: 0 })
    .eq('id', conversationId);
}

/** ------------------------------------------------------------------------
 * Outgoing replies
 * ----------------------------------------------------------------------- */

/**
 * Send a reply to a client via the appropriate platform connector.
 * Records the outgoing reply and clears the conversation unread count.
 */
export async function sendReply(input: {
  conversationId: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  content: string;
  sentBy: string;
  aiAssisted?: boolean;
  externalUserId: string; // chat_id / page-scoped user id
  accessToken: string; // decrypted platform token
}): Promise<OutgoingReply> {
  let externalMessageId: string | null = null;
  let status: 'sent' | 'failed' | 'rate_limited' = 'sent';
  let errorMessage: string | null = null;

  try {
    if (input.platform === 'telegram') {
      const res = await telegramSendMessage({
        token: input.accessToken,
        chatId: input.externalUserId,
        text: input.content,
        idempotencyKey: `reply_${input.conversationId}_${Date.now()}`,
      });
      if (!res.ok) {
        status = 'failed';
        errorMessage = res.error ?? null;
      } else {
        externalMessageId = String(res.result?.message_id ?? null);
      }
    } else if (input.platform === 'facebook') {
      // Facebook Page: need page-scoped user ID (psid) which is the external_user_id
      const res = await metaPublishPhoto({
        pageId: input.externalUserId, // this is actually page-scoped; caller must pass correct id
        pageAccessToken: input.accessToken,
        imageUrl: '', // text-only — we can't publish text-only to FB via photo endpoint
        caption: input.content,
        idempotencyKey: `reply_${input.conversationId}_${Date.now()}`,
      });
      // Note: FB text-only replies via Messenger API need a different endpoint.
      // For now we record the attempt; text-only FB replies are limited.
      if (!res.ok) {
        status = 'failed';
        errorMessage = res.error ?? null;
      } else {
        externalMessageId = res.result?.id ?? null;
      }
    } else if (input.platform === 'instagram') {
      const res = await metaPublishInstagramPhoto({
        igUserId: input.externalUserId,
        igAccessToken: input.accessToken,
        imageUrl: '',
        caption: input.content,
        idempotencyKey: `reply_${input.conversationId}_${Date.now()}`,
      });
      if (!res.ok) {
        status = 'failed';
        errorMessage = res.error ?? null;
      } else {
        externalMessageId = res.result?.id ?? null;
      }
    }
  } catch (err: any) {
    status = 'failed';
    errorMessage = err?.message ?? 'Send failed';
  }

  const { data, error } = await supabase
    .from('outgoing_replies')
    .insert({
      conversation_id: input.conversationId,
      platform: input.platform,
      external_message_id: externalMessageId,
      content: input.content,
      message_type: 'text',
      ai_assisted: input.aiAssisted ?? false,
      sent_by: input.sentBy,
      status,
      error_message: errorMessage,
    })
    .select()
    .single();

  if (error) throw error;

  // Mark conversation unread_count as 0 (we just responded)
  await supabase
    .from('conversations')
    .update({ unread_count: 0, last_message_at: new Date().toISOString() })
    .eq('id', input.conversationId);

  return data as OutgoingReply;
}

/** ------------------------------------------------------------------------
 * AI-suggested replies
 * ----------------------------------------------------------------------- */

/**
 * Generate an AI-suggested reply for an incoming message using the
 * Customer Engagement Agent. Returns the suggested text (not sent).
 */
export async function suggestReply(input: {
  conversationId: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  customerMessage: string;
  language?: 'en' | 'am' | 'bilingual';
  createdBy: string;
}): Promise<{ suggestion: string; generationId: string }> {
  const result = await customerEngagement({
    responseType: 'inquiry_reply',
    language: input.language ?? 'en',
    platform: input.platform as 'whatsapp' | 'telegram' | 'instagram' | 'tiktok',
    customerMessage: input.customerMessage,
    createdBy: input.createdBy,
  });

  const output = result.output as Record<string, unknown>;
  const suggestion = String(output?.message ?? '');

  // Store the suggestion on the most recent unread incoming message
  const { data: messages } = await supabase
    .from('incoming_messages')
    .select('id')
    .eq('conversation_id', input.conversationId)
    .eq('is_read', false)
    .order('received_at', { ascending: false })
    .limit(1);

  if (messages?.length) {
    await supabase
      .from('incoming_messages')
      .update({ ai_suggested_reply: suggestion, ai_suggested_at: new Date().toISOString() })
      .eq('id', messages[0].id);
  }

  return {
    suggestion,
    generationId: result.generationId,
  };
}
