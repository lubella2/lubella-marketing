/**
 * Client Engagement Inbox — Send Reply
 *
 * POST /api/inbox/send
 * Body: { conversationId, content, aiAssisted }
 *
 * Sends a reply directly (no approval gate) via the appropriate platform connector.
 * The platform token is decrypted server-side from social_accounts — never sent to the browser.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { decrypt } from '@/lib/crypto';
import {
  getConversation,
  listIncomingMessages,
  sendReply,
} from '@/services/inbox';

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

const sendSchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().min(1).max(4000),
  aiAssisted: z.boolean().default(false),
});

export async function POST(request: Request) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  let body: z.infer<typeof sendSchema>;
  try {
    body = sendSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  // Load the conversation
  const conversation = await getConversation(body.conversationId);
  if (!conversation) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  // Load the most recent incoming message to get the external user id
  const messages = await listIncomingMessages(body.conversationId, 1);
  const latest = messages[0];
  if (!latest) {
    return NextResponse.json({ error: 'No incoming message to reply to' }, { status: 400 });
  }

  // Look up the connected social account for this platform
  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', conversation.platform)
    .eq('is_connected', true);

  if (!accounts || accounts.length === 0) {
    return NextResponse.json(
      { error: `No connected ${conversation.platform} account found` },
      { status: 400 },
    );
  }

  // Use the first connected account (in future, match by account_id)
  const acct = accounts[0];

  // Decrypt the token server-side
  let accessToken: string;
  try {
    accessToken = await decrypt(acct.access_token_enc);
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to decrypt platform token' }, { status: 500 });
  }

  try {
    const reply = await sendReply({
      conversationId: body.conversationId,
      platform: conversation.platform,
      content: body.content,
      sentBy: user.id,
      aiAssisted: body.aiAssisted,
      externalUserId: latest.sender_type === 'client' ? conversation.external_user_id : '',
      accessToken,
    });
    return NextResponse.json({ reply });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to send reply' }, { status: 500 });
  }
}
