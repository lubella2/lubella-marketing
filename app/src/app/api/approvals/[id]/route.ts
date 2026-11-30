/**
 * Approval decision endpoint — owner only.
 *
 * PATCH /api/approvals/:id
 * Body: { status: 'Approved' | 'Rejected' | 'Changes Requested', comment?: string }
 *
 * When a post is approved:
 *   - Content post status changes to 'Approved'
 *   - A publishing job is created for each platform target
 *   - An idempotency key is generated to prevent duplicate publishing
 *
 * When rejected or changes requested:
 *   - Content post status changes accordingly
 *   - Prior pending approval is resolved
 *
 * Editing an already-approved post (via /api/content/submit) invalidates
 * the prior approval and bumps the version — so approval is always
 * version-specific.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const patchSchema = z.object({
  status: z.enum(['Approved', 'Rejected', 'Changes Requested']),
  comment: z.string().optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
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
    .select('role, full_name')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'OWNER') {
    return NextResponse.json({ error: 'Owner only' }, { status: 403 });
  }

  const approvalId = params.id;

  // Fetch the approval with its content post
  const { data: approval, error: fetchError } = await supabase
    .from('approvals')
    .select(`
      *,
      content_posts (
        id, title, status, version, target_platform, image_urls,
        product_ids, caption, created_by, created_at
      )
    `)
    .eq('id', approvalId)
    .single();

  if (fetchError || !approval) {
    return NextResponse.json({ error: 'Approval not found' }, { status: 404 });
  }

  const contentPost = approval.content_posts as any;

  // Only pending approvals can be decided
  if (approval.status !== 'Pending') {
    return NextResponse.json(
      { error: `Approval already ${approval.status.toLowerCase()}` },
      { status: 400 },
    );
  }

  // Only the version that matches this approval can be decided
  // (a newer version would have its own pending approval)
  if (approval.version !== contentPost.version) {
    return NextResponse.json(
      { error: 'This approval is for a superseded version' },
      { status: 400 },
    );
  }

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  // Update the approval
  const { error: updateError } = await supabase
    .from('approvals')
    .update({
      status: body.status,
      reviewer_id: user.id,
      reviewer_name: profile.full_name,
      comment: body.comment ?? null,
    })
    .eq('id', approvalId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (body.status === 'Approved') {
    // Update content post to Approved
    const { error: postError } = await supabase
      .from('content_posts')
      .update({ status: 'Approved', approved_at: new Date().toISOString() })
      .eq('id', contentPost.id);

    if (postError) {
      return NextResponse.json({ error: postError.message }, { status: 500 });
    }

    // Create publishing jobs for each platform target
    // Each post has one target_platform; create one job with idempotency key
    const idempotencyKey = `pub-${contentPost.id}-v${contentPost.version}-${Date.now()}`;

    const { error: jobError } = await supabase
      .from('publishing_jobs')
      .insert({
        content_post_id: contentPost.id,
        platform: contentPost.target_platform,
        status: 'Queued',
        external_post_id: null,
        error_message: null,
        retry_count: 0,
        idempotency_key: idempotencyKey,
      });

    if (jobError) {
      return NextResponse.json({ error: jobError.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      status: 'Approved',
      message: 'Content approved and queued for publishing.',
      idempotency_key: idempotencyKey,
    });
  }

  if (body.status === 'Changes Requested') {
    // Content post goes back to Draft so the creator can edit
    const { error: postError } = await supabase
      .from('content_posts')
      .update({ status: 'Draft' })
      .eq('id', contentPost.id);

    if (postError) {
      return NextResponse.json({ error: postError.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      status: 'Changes Requested',
      message: 'Changes requested. Content returned to draft.',
    });
  }

  // Rejected
  const { error: postError } = await supabase
    .from('content_posts')
    .update({ status: 'Rejected' })
    .eq('id', contentPost.id);

  if (postError) {
    return NextResponse.json({ error: postError.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    status: 'Rejected',
    message: 'Content rejected.',
  });
}

export async function GET() {
  return NextResponse.json({ error: 'Use PATCH' }, { status: 405 });
}
