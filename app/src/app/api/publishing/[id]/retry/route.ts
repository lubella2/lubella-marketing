/**
 * Retry a failed publishing job — owner only.
 *
 * POST /api/publishing/:id/retry
 *
 * Resets a 'Failed' job back to 'Queued' and increments retry_count.
 * A connector will pick it up on the next scheduled run.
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

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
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

  const jobId = params.id;

  // Fetch the job
  const { data: job, error: fetchError } = await supabase
    .from('publishing_jobs')
    .select('*')
    .eq('id', jobId)
    .single();

  if (fetchError || !job) {
    return NextResponse.json({ error: 'Publishing job not found' }, { status: 404 });
  }

  // Only failed jobs can be retried
  if (job.status !== 'Failed') {
    return NextResponse.json(
      { error: `Only failed jobs can be retried (current: ${job.status})` },
      { status: 400 },
    );
  }

  // Retry limit: max 5 attempts
  if (job.retry_count >= 5) {
    return NextResponse.json(
      { error: 'Maximum retry attempts (5) reached for this job.' },
      { status: 400 },
    );
  }

  const { error: updateError } = await supabase
    .from('publishing_jobs')
    .update({
      status: 'Queued',
      error_message: null,
      retry_count: job.retry_count + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    message: `Job queued for retry (attempt ${job.retry_count + 1}/5).`,
    retry_count: job.retry_count + 1,
  });
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
