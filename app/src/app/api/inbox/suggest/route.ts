/**
 * Client Engagement Inbox — AI-Suggested Reply
 *
 * POST /api/inbox/suggest
 * Body: { conversationId, platform, customerMessage, language, createdBy }
 *
 * Uses the Customer Engagement Agent to draft a reply suggestion.
 * Does NOT send — just returns the suggestion for the agent to use/edit.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { suggestReply } from '@/services/inbox';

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

const suggestSchema = z.object({
  conversationId: z.string().uuid(),
  platform: z.enum(['telegram', 'facebook', 'instagram']),
  customerMessage: z.string().min(1).max(2000),
  language: z.enum(['en', 'am', 'bilingual']).default('en'),
  createdBy: z.string().uuid(),
});

export async function POST(request: Request) {
  const supabase = await getSupabase();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  let body: z.infer<typeof suggestSchema>;
  try {
    body = suggestSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  try {
    const { suggestion, generationId } = await suggestReply({
      conversationId: body.conversationId,
      platform: body.platform,
      customerMessage: body.customerMessage,
      language: body.language,
      createdBy: body.createdBy,
    });
    return NextResponse.json({ suggestion, generationId });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate suggestion' }, { status: 500 });
  }
}
