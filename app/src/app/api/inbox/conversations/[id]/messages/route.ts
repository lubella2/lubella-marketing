/**
 * Client Engagement Inbox — Conversation Messages
 *
 * GET    /api/inbox/conversations/[id]/messages  — list messages in a conversation
 * POST   /api/inbox/conversations/[id]/messages/read  — mark messages as read
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listIncomingMessages, markMessagesRead, getConversation } from '@/services/inbox';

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

export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const conversation = await getConversation(params.id);
  if (!conversation) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const limit = z.coerce.number().min(1).max(100).parse(searchParams.get('limit') || '50');

  try {
    const messages = await listIncomingMessages(params.id, limit);
    return NextResponse.json({ messages });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to load messages' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const conversation = await getConversation(params.id);
  if (!conversation) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  try {
    await markMessagesRead(params.id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to mark messages as read' }, { status: 500 });
  }
}
