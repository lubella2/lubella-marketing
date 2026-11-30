/**
 * Publishing queue endpoints — owner only.
 *
 * GET    /api/publishing       — list publishing jobs with status
 * POST   /api/publishing/:id/retry  — retry a failed job
 *
 * Publishing jobs are created when an approval is 'Approved'.
 * They start as 'Queued', then a scheduler/worker picks them up,
 * sets them to 'Publishing', and either 'Published' or 'Failed'.
 *
 * Real platform connectors (Telegram, Meta, TikTok) are Milestones 6-7.
 * For now, jobs sit in 'Queued' until a connector is configured.
 *
 * Idempotency: each job has an idempotency_key. A connector must check
 * this key before publishing to prevent duplicates.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

async function getSupabase() {
  const cookieStore = cookies();
  return createServerClient(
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
}

export async function GET() {
  const supabase = await getSupabase();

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

  if (!profile || profile.role !== 'OWNER') {
    return NextResponse.json({ error: 'Owner only' }, { status: 403 });
  }

  const { data: jobs, error } = await supabase
    .from('publishing_jobs')
    .select(`
      *,
      content_posts (
        id, title, target_platform, status, version, created_at
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ jobs: jobs || [] });
}

export async function POST() {
  return NextResponse.json({ error: 'Use GET' }, { status: 405 });
}

export async function PATCH() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
}

export async function DELETE() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
}
