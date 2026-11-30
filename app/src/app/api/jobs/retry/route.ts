/**
 * Job Retry Endpoint — Milestone 10
 *
 * POST /api/jobs/retry
 *
 * Resets 'Failed' publishing jobs back to 'Queued' (up to MAX_RETRY_ATTEMPTS)
 * and processes them. Requires authentication (owner only).
 *
 * Also protected by CRON_SECRET for scheduled retries.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { retryFailedJobs } from '@/services/job-processor';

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

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    // Allow cron-triggered retries via secret
    const secret = request.headers.get('x-cron-secret');
    if (!secret || secret !== process.env.CRON_SECRET) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }
  } else {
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
    const result = await retryFailedJobs();

    return NextResponse.json({
      status: 'completed',
      retried: result.retried,
      errors: result.errors.length > 0 ? result.errors : undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Job retry failed' },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
