/**
 * Content submission endpoint — creates or updates a content post with
 * version tracking and optional submission for approval.
 *
 * All writes go through this RPC-shaped API route. The browser never
 * writes directly to content_posts or approvals.
 *
 * Body:
 *   id:                 string | null — existing post ID for updates (creates new version)
 *   title:              string
 *   caption:            string
 *   hashtags:           string[]
 *   product_ids:        string[]
 *   image_urls:         string[]
 *   target_platform:    string
 *   suggested_time:     string | null
 *   campaign_objective: string | null
 *   campaign_id:        string | null
 *   ai_metadata:        object | null
 *   submit_for_approval: boolean — if true, create an approval record with status 'Pending'
 *
 * Response: { content_post, approval, version }
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const submitSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  title: z.string().min(1),
  caption: z.string().min(1),
  hashtags: z.array(z.string()).default([]),
  product_ids: z.array(z.string().uuid()).default([]),
  image_urls: z.array(z.string().url()).default([]),
  target_platform: z.string().min(1),
  suggested_time: z.string().datetime().optional().nullable(),
  campaign_objective: z.string().optional().nullable(),
  campaign_id: z.string().uuid().optional().nullable(),
  ai_metadata: z.record(z.unknown()).optional().nullable(),
  submit_for_approval: z.boolean().default(false),
});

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

  let body: z.infer<typeof submitSchema>;
  try {
    body = submitSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  // If updating an existing post, check ownership / edit permissions
  let existingPost: any = null;
  let newVersion = 1;

  if (body.id) {
    const { data: post, error: fetchError } = await supabase
      .from('content_posts')
      .select('*')
      .eq('id', body.id)
      .single();

    if (fetchError || !post) {
      return NextResponse.json({ error: 'Content post not found' }, { status: 404 });
    }
    existingPost = post;

    // Staff can only edit their own drafts/rejected; owner can edit anything
    if (profile.role !== 'OWNER') {
      if (post.created_by !== user.id) {
        return NextResponse.json({ error: 'Not your content' }, { status: 403 });
      }
      if (!['Draft', 'Rejected'].includes(post.status)) {
        return NextResponse.json(
          { error: 'Cannot edit content that is already approved or published' },
          { status: 403 },
        );
      }
    }

    // Editing an approved post invalidates the prior approval (version bump)
    newVersion = post.version + 1;

    // If the post was approved, editing it resets status to Draft
    let nextStatus = 'Draft';
    if (post.status === 'Approved' || post.status === 'Scheduled') {
      nextStatus = 'Draft';
    }

    const { data: updated, error: updateError } = await supabase
      .from('content_posts')
      .update({
        title: body.title,
        caption: body.caption,
        hashtags: body.hashtags,
        product_ids: body.product_ids,
        image_urls: body.image_urls,
        target_platform: body.target_platform,
        suggested_time: body.suggested_time,
        campaign_objective: body.campaign_objective,
        campaign_id: body.campaign_id,
        ai_metadata: body.ai_metadata,
        status: nextStatus,
        version: newVersion,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.id)
      .select()
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    // Invalidate prior approvals for this version chain when editing an approved post
    if (post.status === 'Approved' || post.status === 'Scheduled') {
      await supabase
        .from('approvals')
        .update({ status: 'Rejected', comment: 'Superseded by new version' })
        .eq('content_post_id', body.id)
        .eq('version', post.version)
        .eq('status', 'Pending');
    }

    // Handle approval submission
    let approval = null;
    if (body.submit_for_approval && profile.role === 'STAFF') {
      const { data: ap, error: apError } = await supabase
        .from('approvals')
        .insert({
          content_post_id: body.id,
          version: newVersion,
          status: 'Pending',
          reviewer_id: null,
          reviewer_name: null,
          comment: null,
        })
        .select()
        .single();
      if (!apError) approval = ap;
    }

    // Update content status to Pending Approval if submitted
    if (body.submit_for_approval && profile.role === 'STAFF' && approval) {
      await supabase
        .from('content_posts')
        .update({ status: 'Pending Approval' })
        .eq('id', body.id);
    }

    return NextResponse.json({
      content_post: updated,
      approval,
      version: newVersion,
      message: body.submit_for_approval
        ? 'Content submitted for approval.'
        : 'Content saved as draft.',
    });
  }

  // Create new content post
  const { data: created, error: createError } = await supabase
    .from('content_posts')
    .insert({
      title: body.title,
      caption: body.caption,
      hashtags: body.hashtags,
      product_ids: body.product_ids,
      image_urls: body.image_urls,
      target_platform: body.target_platform,
      suggested_time: body.suggested_time,
      campaign_objective: body.campaign_objective,
      campaign_id: body.campaign_id,
      ai_metadata: body.ai_metadata,
      status: body.submit_for_approval ? 'Pending Approval' : 'Draft',
      version: 1,
      created_by: user.id,
    })
    .select()
    .single();

  if (createError) {
    return NextResponse.json({ error: createError.message }, { status: 500 });
  }

  let approval = null;
  if (body.submit_for_approval && profile.role === 'STAFF') {
    const { data: ap, error: apError } = await supabase
      .from('approvals')
      .insert({
        content_post_id: created.id,
        version: 1,
        status: 'Pending',
        reviewer_id: null,
        reviewer_name: null,
        comment: null,
      })
      .select()
      .single();
    if (!apError) approval = ap;
  }

  return NextResponse.json({
    content_post: created,
    approval,
    version: 1,
    message: body.submit_for_approval
      ? 'Content submitted for approval.'
      : 'Content saved as draft.',
  });
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
