/**
 * Client Engagement Inbox — Telegram Sync
 *
 * POST /api/inbox/sync/telegram
 * Body: { offset?, limit? }
 *
 * Polls Telegram getUpdates for all connected bots and stores new messages
 * in the inbox. Call on a schedule (cron) or on-demand.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import { telegramGetUpdates } from '@/services/connectors/telegram';
import { findOrCreateConversation, storeIncomingMessage } from '@/services/inbox';

async function getSupabase() {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) { return cookieStore.get(name)?.value; },
        set(name: string, value: string, options: CookieOptions) { cookieStore.set({ name, value, ...options }); },
        remove(name: string, options: CookieOptions) { cookieStore.set({ name, value: '', ...options }); },
      } as CookieOptions,
    },
  );
}

const syncSchema = z.object({
  offset: z.coerce.number().optional(),
  limit: z.coerce.number().min(1).max(100).default(100).optional(),
});

export async function POST(request: Request) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  if (!profile || profile.role !== 'OWNER') {
    return NextResponse.json({ error: 'Owner only' }, { status: 403 });
  }

  let body: z.infer<typeof syncSchema>;
  try {
    body = syncSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  // Get connected Telegram accounts
  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', 'telegram')
    .eq('is_connected', true);

  if (!accounts || accounts.length === 0) {
    return NextResponse.json({ synced: 0, message: 'No Telegram accounts connected' });
  }

  let totalSynced = 0;
  let nextOffset = body.offset ?? 0;
  const errors: string[] = [];

  for (const acct of accounts) {
    // Decrypt the bot token server-side
    let botToken: string;
    try {
      botToken = await decrypt(acct.access_token_enc);
    } catch (err: any) {
      errors.push(`${acct.account_name}: token decryption failed`);
      continue;
    }

    // Poll getUpdates
    const result = await telegramGetUpdates({
      token: botToken,
      offset: nextOffset,
      limit: body.limit,
    });

    if (!result.ok) {
      errors.push(`${acct.account_name}: ${result.error}`);
      continue;
    }

    const updates = result.updates ?? [];
    for (const update of updates) {
      nextOffset = Math.max(nextOffset, update.update_id + 1);
      const msg = update.message;
      if (!msg) continue;

      const chatId = String(msg.chat.id);
      const userName = msg.from?.first_name ?? msg.from?.username ?? null;
      const userHandle = msg.from?.username ?? null;

      // Find or create conversation
      const { conversation } = await findOrCreateConversation({
        platform: 'telegram',
        externalUserId: chatId,
        externalUserName: userName,
        externalUserHandle: userHandle,
      });

      // Determine message type
      let messageType: 'text' | 'image' | 'video' | 'file' = 'text';
      let content: string | null = msg.text ?? null;
      let mediaUrl: string | null = null;
      if (msg.photo) { messageType = 'image'; }
      else if (msg.video) { messageType = 'video'; }

      await storeIncomingMessage({
        conversationId: conversation.id,
        platform: 'telegram',
        externalMessageId: String(msg.message_id),
        senderType: 'client',
        messageType,
        content,
        mediaUrl,
        receivedAt: new Date(msg.date * 1000).toISOString(),
      });
      totalSynced++;
    }
  }

  return NextResponse.json({
    synced: totalSynced,
    nextOffset,
    errors: errors.length > 0 ? errors : undefined,
  });
}
