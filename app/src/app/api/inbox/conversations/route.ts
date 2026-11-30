/**
 * Client Engagement Inbox — Conversations
 *
 * GET    /api/inbox/conversations  — list conversations (with filters)
 * POST   /api/inbox/conversations  — create a conversation manually
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listConversations, findOrCreateConversation } from '@/services/inbox';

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

const listSchema = z.object({
  platform: z.enum(['telegram', 'facebook', 'instagram']).optional(),
  assignedTo: z.string().optional(),
  status: z.enum(['active', 'archived', 'blocked']).optional(),
  limit: z.coerce.number().min(1).max(100).default(50).optional(),
});

const createSchema = z.object({
  platform: z.enum(['telegram', 'facebook', 'instagram']),
  externalUserId: z.string(),
  externalUserName: z.string().optional(),
  externalUserHandle: z.string().optional(),
});

export async function GET(request: Request) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = listSchema.parse({
    platform: searchParams.get('platform') || undefined,
    assignedTo: searchParams.get('assignedTo') || undefined,
    status: searchParams.get('status') || undefined,
    limit: searchParams.get('limit') || undefined,
  });

  try {
    const conversations = await listConversations({
      platform: parsed.platform,
      assignedTo: parsed.assignedTo ?? null,
      status: parsed.status,
      limit: parsed.limit,
    });
    return NextResponse.json({ conversations });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to list conversations' }, { status: 500 });
  }
}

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

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  try {
    const { conversation, isNew } = await findOrCreateConversation({
      platform: body.platform,
      externalUserId: body.externalUserId,
      externalUserName: body.externalUserName ?? null,
      externalUserHandle: body.externalUserHandle ?? null,
    });
    return NextResponse.json({ conversation, isNew });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to create conversation' }, { status: 500 });
  }
}
