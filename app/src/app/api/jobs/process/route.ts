/**
 * Job Processing Endpoint — Milestone 10
 *
 * POST /api/jobs/process
 *
 * Processes all 'Queued' publishing jobs through the appropriate platform
 * connector (Telegram, Meta, TikTok). Enforces idempotency keys, records
 * attempts, and updates job status.
 *
 * Security: accepts either a CRON_SECRET header (for scheduled triggers) or
 * an authenticated OWNER session. Never exposed to the browser.
 *
 * Add to .env:
 *   CRON_SECRET=a-long-random-string
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { processPublishingJobs } from '@/services/job-processor';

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

export async function POST(request: Request) {
  const supabase = await getSupabase();

  // Support both cron secret and authenticated owner access
  const secret = request.headers.get('x-cron-secret');
  const isCronRequest = !!(secret && secret === process.env.CRON_SECRET);

  if (!isCronRequest) {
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
  }

  try {
    const result = await processPublishingJobs();

    return NextResponse.json({
      status: 'completed',
      processed: result.processed,
      published: result.published,
      failed: result.failed,
      errors: result.errors.length > 0 ? result.errors : undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Job processing failed' },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
