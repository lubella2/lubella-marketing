/**
 * AI Generation endpoint — server-side only.
 *
 * The frontend sends { agent, prompt, context } and gets back structured JSON
 * output plus a generation ID. The GEMINI_API_KEY never leaves the server.
 *
 * Body:
 *   agent:        'content_creator' | 'campaign_manager' | 'product_analyst' | 'customer_engagement' | 'marketing_analyst'
 *   prompt:       string — what the admin wants
 *   context:      object — real product/post data (never invented)
 *   createdBy:    string — the admin's user ID
 *
 * Response:
 *   { output: {...}, generationId: string }
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { runAgent } from '@/services/ai-agents';

export async function POST(request: Request) {
  const cookieStore = cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.set({ name, value: '', ...options });
        },
      } as CookieOptions,
    },
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.role !== 'OWNER' && profile.role !== 'STAFF')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let body: { agent: string; prompt: string; context?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const validAgents = [
    'content_creator',
    'campaign_manager',
    'product_analyst',
    'customer_engagement',
    'marketing_analyst',
  ] as const;

  if (!validAgents.includes(body.agent as any)) {
    return NextResponse.json(
      { error: `Invalid agent. Must be one of: ${validAgents.join(', ')}` },
      { status: 400 },
    );
  }

  if (!body.prompt || typeof body.prompt !== 'string') {
    return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
  }

  try {
    const { output, generationId } = await runAgent({
      agent: body.agent as any,
      prompt: body.prompt,
      context: body.context ?? {},
      createdBy: user.id,
    });

    return NextResponse.json({
      success: true,
      output,
      generationId,
      agent: body.agent,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'AI generation failed' },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
