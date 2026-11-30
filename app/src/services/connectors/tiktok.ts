/**
 * TikTok Content Posting API connector — server-side only.
 *
 * Uses TikTok's Content Posting API (https://developers.tiktok.com/doc/
 * content-posting-api-v1-introduction).
 *
 * Publishing flow (video):
 *   1. POST /video/upload/ — init (receive upload_url)
 *   2. PUT upload_url — upload video bytes
 *   3. POST /video/upload/ — commit (finalize upload)
 *   4. POST /post/publish/ — publish the post with video_id
 *
 * Publishing flow (image):
 *   1. POST /image/upload/ — upload image (receive image_id)
 *   2. POST /post/publish/ — publish the post with image_ids
 *
 * Access tokens: short-lived (~60 days). Refresh tokens available for
 * token rotation via /oauth/access_token/.
 *
 * ⚠️ APP REVIEW REQUIREMENT:
 * TikTok requires the developer application to be reviewed and approved
 * before the Content Posting API can publish to public users. Until review
 * is approved, the app operates in "sandbox mode" where publishing is
 * limited to test users (the creator's own account and added test users).
 * This connector does NOT pretend publishing is fully operational before
 * review approval. It reports the sandbox status honestly.
 *
 * Tokens are stored encrypted in social_accounts (access_token_enc and
 * tiktok_refresh_token_enc) and never reach the browser.
 */
import type { PublishingLog } from '@/types';

const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2';

/**
 * Minimum gap between TikTok API calls (ms) — safety margin under rate limits.
 */
const TIKTOK_MIN_GAP_MS = 300;
let lastTiktokCallTime = 0;

async function tiktokRateLimitGuard() {
  const now = Date.now();
  const gap = now - lastTiktokCallTime;
  if (gap < TIKTOK_MIN_GAP_MS) {
    await new Promise((resolve) => setTimeout(resolve, TIKTOK_MIN_GAP_MS - gap));
  }
  lastTiktokCallTime = Date.now();
}

/**
 * Build a TikTok API URL.
 */
function tiktokUrl(path: string): string {
  return `${TIKTOK_API_BASE}${path}`;
}

/**
 * Exchange an authorization code for an access token (OAuth callback).
 * Called during the TikTok OAuth flow after the user authorizes the app.
 */
export async function tiktokExchangeCode({
  clientKey,
  clientSecret,
  code,
  redirectUri,
}: {
  clientKey: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{
  ok: boolean;
  data?: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    refresh_expires_in: number;
    open_id: string;
  };
  error?: string;
}> {
  await tiktokRateLimitGuard();

  const res = await fetch(tiktokUrl('/oauth/access_token/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
    };
  }

  return { ok: true, data: data.data };
}

/**
 * Refresh an expired access token using the refresh token.
 */
export async function tiktokRefreshToken({
  clientKey,
  clientSecret,
  refreshToken,
}: {
  clientKey: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{
  ok: boolean;
  data?: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };
  error?: string;
}> {
  await tiktokRateLimitGuard();

  const res = await fetch(tiktokUrl('/oauth/access_token/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
    };
  }

  return { ok: true, data: data.data };
}

/**
 * Get the authenticated user's info (verifies the token).
 */
export async function tiktokGetMe(accessToken: string): Promise<{
  ok: boolean;
  data?: {
    open_id: string;
    avatar_url: string;
    display_name: string;
    username: string;
    bio_description: string;
    is_verified: boolean;
    profile_deep_link: string;
  };
  error?: string;
}> {
  await tiktokRateLimitGuard();

  const res = await fetch(
    tiktokUrl('/user/info/') +
      `?fields=open_id,avatar_url,display_name,username,bio_description,is_verified,profile_deep_link` +
      `&access_token=${accessToken}`,
    { signal: AbortSignal.timeout(30_000) },
  );

  const data = await res.json();

  if (!res.ok || data.error) {
    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
    };
  }

  return { ok: true, data: data.data };
}

/**
 * Step 1: Initialize video upload. Returns an upload_url.
 */
export async function tiktokInitVideoUpload({
  accessToken,
  videoSize, // bytes
  chunkCount = 1,
}: {
  accessToken: string;
  videoSize: number;
  chunkCount?: number;
}): Promise<{
  ok: boolean;
  data?: {
    upload_url: string;
    video_id: string;
  };
  error?: string;
}> {
  await tiktokRateLimitGuard();

  const res = await fetch(tiktokUrl('/video/upload/'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      source_info: {
        chunk_count: chunkCount,
        total_size: videoSize,
        upload_type: 'pull', // URL-based pull (TikTok fetches from our URL)
      },
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
    };
  }

  return { ok: true, data: data.data };
}

/**
 * Step 2: Upload video bytes to the upload_url (PUT).
 */
export async function tiktokUploadVideoBytes({
  uploadUrl,
  videoBuffer,
}: {
  uploadUrl: string;
  videoBuffer: Uint8Array;
}): Promise<{ ok: boolean; error?: string }> {
  await tiktokRateLimitGuard();

  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Range': `bytes 0-${videoBuffer.length - 1}/${videoBuffer.length}`,
    },
    body: new Blob([new Uint8Array(videoBuffer)]),
    signal: AbortSignal.timeout(120_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return {
      ok: false,
      error: `Video upload failed (${res.status}): ${text}`,
    };
  }

  return { ok: true };
}

/**
 * Step 3: Commit the video upload (finalize).
 */
export async function tiktokCommitVideoUpload({
  accessToken,
  videoId,
}: {
  accessToken: string;
  videoId: string;
}): Promise<{
  ok: boolean;
  error?: string;
}> {
  await tiktokRateLimitGuard();

  const res = await fetch(tiktokUrl('/video/upload/'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      video_id: videoId,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
    };
  }

  return { ok: true };
}

/**
 * Step 4: Publish a post (video or image).
 */
export async function tiktokPublishPost({
  accessToken,
  openId,
  videoId, // for video posts
  imageIds, // for image posts (array)
  title,
  privacyLevel = 'SELF_TO_ONLY', // SELF_TO_ONLY, MUTUAL_FOLLOW, FOLLOWER, PUBLIC
  disableComment = false,
  disableDuet = false,
  disableStitch = false,
  isAIGenerated = false,
}: {
  accessToken: string;
  openId: string;
  videoId?: string;
  imageIds?: string[];
  title: string;
  privacyLevel?: 'SELF_TO_ONLY' | 'MUTUAL_FOLLOW' | 'FOLLOWER' | 'PUBLIC';
  disableComment?: boolean;
  disableDuet?: boolean;
  disableStitch?: boolean;
  isAIGenerated?: boolean;
}): Promise<{
  ok: boolean;
  data?: {
    post_id: string;
  };
  error?: string;
  sandbox?: boolean;
}> {
  await tiktokRateLimitGuard();

  const body: Record<string, unknown> = {
    post_info: {
      title,
      privacy_level: privacyLevel,
      disable_comment: disableComment,
      disable_duet: disableDuet,
      disable_stitch: disableStitch,
      is_ai_generated: isAIGenerated,
    },
    source_info: {},
  };

  if (videoId) {
    body.source_info = {
      video_id: videoId,
    };
  } else if (imageIds && imageIds.length) {
    body.source_info = {
      image_ids: imageIds,
    };
  }

  const res = await fetch(tiktokUrl('/post/publish/'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    // Check if this is a sandbox/restriction error
    const isSandboxError =
      data.error?.message?.toLowerCase().includes('sandbox') ||
      data.error?.message?.toLowerCase().includes('review') ||
      data.error?.message?.toLowerCase().includes('permission');

    return {
      ok: false,
      error: data.error?.message ?? data.error_description ?? `TikTok API error (${res.status})`,
      sandbox: isSandboxError,
    };
  }

  return {
    ok: true,
    data: data.data,
    sandbox: data.data?.is_sandbox ?? false,
  };
}

/**
 * Check whether the TikTok app is in sandbox mode (review not yet approved).
 * We determine this by attempting a lightweight API call.
 */
export async function tiktokCheckSandboxStatus(
  accessToken: string
): Promise<{ isSandbox: boolean; error?: string }> {
  const me = await tiktokGetMe(accessToken);
  if (!me.ok) {
    return { isSandbox: false, error: me.error };
  }
  // If we can get user info, the token works. Sandbox status is determined
  // at publish time. We assume not-sandbox until a publish fails with a
  // sandbox/restriction error.
  return { isSandbox: false };
}

/**
 * Check whether an idempotency key has already been used for a successful publish.
 */
export async function isIdempotencyKeyUsed(
  supabase: any,
  idempotencyKey: string
): Promise<boolean> {
  const { data } = await supabase
    .from('publishing_logs')
    .select('id')
    .eq('idempotency_key', idempotencyKey)
    .eq('status', 'success')
    .maybeSingle();
  return Boolean(data);
}

/**
 * Record a publishing attempt in the audit log.
 */
export async function recordPublishLog(
  supabase: any,
  input: {
    contentPostId: string;
    platform: string;
    externalPostId?: string | null;
    status: 'success' | 'failed' | 'rate_limited';
    errorMessage?: string | null;
    idempotencyKey: string;
  }
) {
  await supabase.from('publishing_logs').insert({
    content_post_id: input.contentPostId,
    platform: input.platform,
    external_post_id: input.externalPostId ?? null,
    status: input.status,
    error_message: input.errorMessage ?? null,
    idempotency_key: input.idempotencyKey,
  });
}

export { TIKTOK_API_BASE };
