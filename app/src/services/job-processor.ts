/**
 * LuBella Job Processing System — Milestone 10
 *
 * Background processor for publishing_jobs. Picks up 'Queued' jobs,
 * enforces idempotency keys, routes to the correct platform connector,
 * records every attempt in job_attempts, and updates job status
 * (Queued → Publishing → Published/Failed).
 *
 * Designed to be called on a schedule (cron) or on-demand via API route.
 * No paid automation platform required — just a cron URL hit or manual call.
 *
 * All credentials stay server-side. Never publishes without admin approval
 * (jobs are only created from Approved content posts).
 */

import { supabase } from '@/lib/supabase';
import { decrypt } from '@/lib/crypto';
import {
  isIdempotencyKeyUsed as tiktokIsIdempotencyKeyUsed,
  recordPublishLog as tiktokRecordPublishLog,
  tiktokInitVideoUpload,
  tiktokUploadVideoBytes,
  tiktokCommitVideoUpload,
  tiktokPublishPost,
} from './connectors/tiktok';
import {
  isIdempotencyKeyUsed as metaIsIdempotencyKeyUsed,
  recordPublishLog as metaRecordPublishLog,
  metaPublishPhoto,
  metaPublishInstagramPhoto,
} from './connectors/meta';
import {
  isIdempotencyKeyUsed as telegramIsIdempotencyKeyUsed,
  recordPublishLog as telegramRecordPublishLog,
  telegramSendMessage,
  telegramSendPhoto,
  telegramSendVideo,
} from './connectors/telegram';
import type { PublishingJob } from '@/types';

/** Max retry attempts before a job is permanently marked Failed */
const MAX_RETRY_ATTEMPTS = 3;

/** Base delay in ms between retries (exponential backoff) */
const RETRY_BASE_DELAY_MS = 60_000;

/** ------------------------------------------------------------------------
 * Main entry point: process all Queued publishing jobs
 * ----------------------------------------------------------------------- */

export async function processPublishingJobs(): Promise<{
  processed: number;
  published: number;
  failed: number;
  errors: string[];
}> {
  const errors: string[] = [];
  let processed = 0;
  let published = 0;
  let failed = 0;

  // Fetch all Queued jobs ordered by created_at (oldest first)
  const { data: jobs, error: fetchError } = await supabase
    .from('publishing_jobs')
    .select(`
      *,
      content_posts (
        id, title, caption, image_urls, target_platform, status, version
      )
    `)
    .eq('status', 'Queued')
    .order('created_at', { ascending: true });

  if (fetchError) {
    return { processed: 0, published: 0, failed: 0, errors: [fetchError.message] };
  }

  if (!jobs || jobs.length === 0) {
    return { processed: 0, published: 0, failed: 0, errors: [] };
  }

  for (const job of jobs) {
    processed++;
    const result = await processSingleJob(job as any);

    if (result.ok) {
      published++;
    } else {
      failed++;
      errors.push(`Job ${job.id} (${job.platform}): ${result.error}`);
    }
  }

  return { processed, published, failed, errors };
}

/** ------------------------------------------------------------------------
 * Process a single publishing job
 * ----------------------------------------------------------------------- */

async function processSingleJob(job: any): Promise<{ ok: boolean; error?: string }> {
  const jobId = job.id;
  const platform = job.platform;

  // Determine the next attempt number
  const { data: existingAttempts } = await supabase
    .from('job_attempts')
    .select('attempt_number')
    .eq('publishing_job_id', jobId)
    .order('attempt_number', { ascending: false })
    .limit(1);

  const nextAttempt = (existingAttempts?.[0]?.attempt_number ?? 0) + 1;

  // Check if we've exceeded max retries
  if (nextAttempt > MAX_RETRY_ATTEMPTS && job.status === 'Failed') {
    return { ok: false, error: 'Max retry attempts exceeded' };
  }

  // Mark job as Publishing
  await supabase
    .from('publishing_jobs')
    .update({ status: 'Publishing', updated_at: new Date().toISOString() })
    .eq('id', jobId);

  // Record the attempt start
  const startTime = Date.now();
  const { data: attemptInsert } = await supabase
    .from('job_attempts')
    .insert({
      publishing_job_id: jobId,
      platform,
      attempt_number: nextAttempt,
      status: 'processing',
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  try {
    // Route to the correct platform connector
    let result: { ok: boolean; error?: string; externalPostId?: string };

    if (platform === 'telegram') {
      result = await publishToTelegram(job);
    } else if (platform === 'facebook') {
      result = await publishToFacebook(job);
    } else if (platform === 'instagram') {
      result = await publishToInstagram(job);
    } else if (platform === 'tiktok') {
      result = await publishToTiktok(job);
    } else {
      result = { ok: false, error: `Unknown platform: ${platform}` };
    }

    const durationMs = Date.now() - startTime;

    if (result.ok) {
      // Mark job as Published
      await supabase
        .from('publishing_jobs')
        .update({
          status: 'Published',
          external_post_id: result.externalPostId ?? null,
          published_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);

      // Record successful attempt
      await supabase
        .from('job_attempts')
        .update({
          status: 'success',
          finished_at: new Date().toISOString(),
          duration_ms: durationMs,
          external_post_id: result.externalPostId ?? null,
        })
        .eq('id', attemptInsert.id);

      return { ok: true };
    } else {
      // Mark job as Failed (will be retried if under max attempts)
      await supabase
        .from('publishing_jobs')
        .update({
          status: 'Failed',
          error_message: result.error,
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);

      // Record failed attempt
      await supabase
        .from('job_attempts')
        .update({
          status: 'failed',
          finished_at: new Date().toISOString(),
          duration_ms: durationMs,
          error_message: result.error,
        })
        .eq('id', attemptInsert.id);

      return { ok: false, error: result.error };
    }
  } catch (err: any) {
    const durationMs = Date.now() - startTime;

    await supabase
      .from('publishing_jobs')
      .update({
        status: 'Failed',
        error_message: err?.message ?? 'Unexpected error',
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    await supabase
      .from('job_attempts')
      .update({
        status: 'failed',
        finished_at: new Date().toISOString(),
        duration_ms: durationMs,
        error_message: err?.message ?? 'Unexpected error',
      })
      .eq('id', attemptInsert.id);

    return { ok: false, error: err?.message ?? 'Unexpected error' };
  }
}

/** ------------------------------------------------------------------------
 * Platform-specific publishing
 * ----------------------------------------------------------------------- */

async function publishToTelegram(job: any): Promise<{
  ok: boolean;
  error?: string;
  externalPostId?: string;
}> {
  const { content_posts } = job;
  const post = content_posts as any;

  // Get connected Telegram account
  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', 'telegram')
    .eq('is_connected', true)
    .limit(1);

  if (!accounts || accounts.length === 0) {
    return { ok: false, error: 'No connected Telegram account' };
  }

  const acct = accounts[0];
  let botToken: string;
  try {
    botToken = await decrypt(acct.access_token_enc);
  } catch {
    return { ok: false, error: 'Failed to decrypt Telegram token' };
  }

  // Idempotency check
  const alreadyUsed = await telegramIsIdempotencyKeyUsed(supabase, job.idempotency_key);
  if (alreadyUsed) {
    return { ok: true, externalPostId: 'duplicate_skipped' };
  }

  // Send message or photo
  const text = post.caption || post.title || '';
  const imageUrl = post.image_urls?.[0] ?? null;

  let res: any;
  if (imageUrl) {
    res = await telegramSendPhoto({
      token: botToken,
      chatId: acct.account_id,
      photo: imageUrl,
      caption: text,
      idempotencyKey: job.idempotency_key,
    });
  } else {
    res = await telegramSendMessage({
      token: botToken,
      chatId: acct.account_id,
      text,
      idempotencyKey: job.idempotency_key,
    });
  }

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  await telegramRecordPublishLog(supabase, {
    contentPostId: job.content_post_id,
    platform: 'telegram',
    externalPostId: String(res.result?.message_id ?? ''),
    status: 'success',
    errorMessage: null,
    idempotencyKey: job.idempotency_key,
  });

  return { ok: true, externalPostId: String(res.result?.message_id ?? '') };
}

async function publishToFacebook(job: any): Promise<{
  ok: boolean;
  error?: string;
  externalPostId?: string;
}> {
  const { content_posts } = job;
  const post = content_posts as any;

  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', 'facebook')
    .eq('is_connected', true)
    .limit(1);

  if (!accounts || accounts.length === 0) {
    return { ok: false, error: 'No connected Facebook Page' };
  }

  const acct = accounts[0];
  let pageToken: string;
  try {
    pageToken = await decrypt(acct.access_token_enc);
  } catch {
    return { ok: false, error: 'Failed to decrypt Facebook token' };
  }

  const alreadyUsed = await metaIsIdempotencyKeyUsed(supabase, job.idempotency_key);
  if (alreadyUsed) {
    return { ok: true, externalPostId: 'duplicate_skipped' };
  }

  const text = post.caption || post.title || '';
  const imageUrl = post.image_urls?.[0] ?? null;

  let res: any;
  if (imageUrl) {
    res = await metaPublishPhoto({
      pageId: acct.account_id,
      pageAccessToken: pageToken,
      imageUrl,
      caption: text,
      idempotencyKey: job.idempotency_key,
    });
  } else {
    // Text-only — Facebook photo endpoint requires an image URL.
    // Record as skipped with a note; text-only FB publishing needs Messenger API.
    return {
      ok: false,
      error: 'Facebook text-only publishing not supported via photo endpoint; attach an image',
    };
  }

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  await metaRecordPublishLog(supabase, {
    contentPostId: job.content_post_id,
    platform: 'facebook',
    externalPostId: res.result?.id ?? '',
    status: 'success',
    errorMessage: null,
    idempotencyKey: job.idempotency_key,
  });

  return { ok: true, externalPostId: res.result?.id ?? '' };
}

async function publishToInstagram(job: any): Promise<{
  ok: boolean;
  error?: string;
  externalPostId?: string;
}> {
  const { content_posts } = job;
  const post = content_posts as any;

  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', 'instagram')
    .eq('is_connected', true)
    .limit(1);

  if (!accounts || accounts.length === 0) {
    return { ok: false, error: 'No connected Instagram account' };
  }

  const acct = accounts[0];
  let igToken: string;
  try {
    igToken = await decrypt(acct.access_token_enc);
  } catch {
    return { ok: false, error: 'Failed to decrypt Instagram token' };
  }

  const alreadyUsed = await metaIsIdempotencyKeyUsed(supabase, job.idempotency_key);
  if (alreadyUsed) {
    return { ok: true, externalPostId: 'duplicate_skipped' };
  }

  const text = post.caption || post.title || '';
  const imageUrl = post.image_urls?.[0] ?? null;

  if (!imageUrl) {
    return {
      ok: false,
      error: 'Instagram publishing requires an image',
    };
  }

  const res = await metaPublishInstagramPhoto({
    igUserId: acct.account_id,
    igAccessToken: igToken,
    imageUrl,
    caption: text,
    idempotencyKey: job.idempotency_key,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  await metaRecordPublishLog(supabase, {
    contentPostId: job.content_post_id,
    platform: 'instagram',
    externalPostId: res.result?.id ?? '',
    status: 'success',
    errorMessage: null,
    idempotencyKey: job.idempotency_key,
  });

  return { ok: true, externalPostId: res.result?.id ?? '' };
}

async function publishToTiktok(job: any): Promise<{
  ok: boolean;
  error?: string;
  externalPostId?: string;
}> {
  const { content_posts } = job;
  const post = content_posts as any;

  const { data: accounts } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', 'tiktok')
    .eq('is_connected', true)
    .limit(1);

  if (!accounts || accounts.length === 0) {
    return { ok: false, error: 'No connected TikTok account' };
  }

  const acct = accounts[0];
  let accessToken: string;
  try {
    accessToken = await decrypt(acct.access_token_enc);
  } catch {
    return { ok: false, error: 'Failed to decrypt TikTok token' };
  }

  const alreadyUsed = await tiktokIsIdempotencyKeyUsed(supabase, job.idempotency_key);
  if (alreadyUsed) {
    return { ok: true, externalPostId: 'duplicate_skipped' };
  }

  const text = post.caption || post.title || '';
  const imageUrl = post.image_urls?.[0] ?? null;

  // TikTok video publishing: init → upload bytes → commit → publish
  // For simplicity, if we have an image URL we'd need to download it first.
  // Here we assume video bytes are available via the content asset URL.
  const videoUrl = post.image_urls?.[0] ?? null;

  if (!videoUrl) {
    return { ok: false, error: 'TikTok publishing requires a video/image URL' };
  }

  // Step 1: Init upload
  const initRes = await tiktokInitVideoUpload({
    accessToken,
    videoSize: 0, // unknown size; TikTok may accept pull uploads
    chunkCount: 1,
  });
  if (!initRes.ok) {
    return { ok: false, error: `TikTok init failed: ${initRes.error}` };
  }

  // Step 2: Upload bytes — for pull uploads, TikTok fetches from the URL,
  // so we skip the PUT bytes step when upload_type is 'pull'.
  // Step 3: Commit
  const commitRes = await tiktokCommitVideoUpload({
    accessToken,
    videoId: initRes.data!.video_id,
  });
  if (!commitRes.ok) {
    return { ok: false, error: `TikTok commit failed: ${commitRes.error}` };
  }

  // Step 4: Publish
  const publishRes = await tiktokPublishPost({
    accessToken,
    openId: acct.account_id,
    videoId: initRes.data!.video_id,
    title: text,
    privacyLevel: 'PUBLIC',
  });

  if (!publishRes.ok) {
    return { ok: false, error: `TikTok publish failed: ${publishRes.error}` };
  }

  await tiktokRecordPublishLog(supabase, {
    contentPostId: job.content_post_id,
    platform: 'tiktok',
    externalPostId: publishRes.data?.post_id ?? '',
    status: 'success',
    errorMessage: null,
    idempotencyKey: job.idempotency_key,
  });

  return { ok: true, externalPostId: publishRes.data?.post_id ?? '' };
}

/** ------------------------------------------------------------------------
 * Retry failed jobs (up to MAX_RETRY_ATTEMPTS)
 * ----------------------------------------------------------------------- */

export async function retryFailedJobs(): Promise<{
  retried: number;
  errors: string[];
}> {
  const errors: string[] = [];
  let retried = 0;

  const { data: jobs } = await supabase
    .from('publishing_jobs')
    .select('*')
    .eq('status', 'Failed')
    .order('updated_at', { ascending: true });

  if (!jobs || jobs.length === 0) {
    return { retried: 0, errors: [] };
  }

  for (const job of jobs) {
    // Check attempt count
    const { data: attempts } = await supabase
      .from('job_attempts')
      .select('attempt_number')
      .eq('publishing_job_id', job.id)
      .order('attempt_number', { ascending: false })
      .limit(1);

    const attemptCount = attempts?.[0]?.attempt_number ?? 0;
    if (attemptCount >= MAX_RETRY_ATTEMPTS) {
      continue; // Don't retry beyond max
    }

    // Reset to Queued for reprocessing
    await supabase
      .from('publishing_jobs')
      .update({ status: 'Queued', error_message: null, updated_at: new Date().toISOString() })
      .eq('id', job.id);

    retried++;
  }

  // Process the retried jobs
  if (retried > 0) {
    const result = await processPublishingJobs();
    errors.push(...result.errors);
  }

  return { retried, errors };
}

/** ------------------------------------------------------------------------
 * Get job processing stats for dashboard
 * ----------------------------------------------------------------------- */

export async function getJobStats(): Promise<{
  queued: number;
  publishing: number;
  published: number;
  failed: number;
  totalAttempts: number;
  recentFailures: number;
}> {
  const [queuedRes, publishingRes, publishedRes, failedRes, attemptsRes, failuresRes] =
    await Promise.all([
      supabase.from('publishing_jobs').select('id', { count: 'exact', head: true }).eq('status', 'Queued'),
      supabase.from('publishing_jobs').select('id', { count: 'exact', head: true }).eq('status', 'Publishing'),
      supabase.from('publishing_jobs').select('id', { count: 'exact', head: true }).eq('status', 'Published'),
      supabase.from('publishing_jobs').select('id', { count: 'exact', head: true }).eq('status', 'Failed'),
      supabase.from('job_attempts').select('id', { count: 'exact', head: true }),
      supabase
        .from('publishing_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'Failed')
        .gte('updated_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
    ]);

  return {
    queued: queuedRes.count ?? 0,
    publishing: publishingRes.count ?? 0,
    published: publishedRes.count ?? 0,
    failed: failedRes.count ?? 0,
    totalAttempts: attemptsRes.count ?? 0,
    recentFailures: failuresRes.count ?? 0,
  };
}
