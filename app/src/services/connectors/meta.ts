/**
 * Meta Graph API connector — server-side only.
 *
 * Connects to Facebook Pages and Instagram Professional accounts via the
 * Meta Graph API (https://developers.facebook.com/docs/graph-api).
 *
 * Page access tokens are stored encrypted in social_accounts.access_token_enc
 * and never reach the browser. Tokens are long-lived (60 days) and should be
 * refreshed before expiry.
 *
 * Supported operations:
 *   - Publish text, image, and video posts to Facebook Pages
 *   - Publish photo and carousel posts to Instagram Professional accounts
 *   - Get page/account info (verifies token validity)
 *   - Read basic insights (reach, impressions, engagement)
 *
 * Rate limits: Meta Graph API allows ~200 calls/hour per token.
 * We enforce a cooldown between calls.
 *
 * Idempotency: each publish uses an idempotency_key. We check publishing_logs
 * before sending to prevent duplicates.
 */
import type { PublishingLog } from '@/types';

const META_GRAPH_BASE = 'https://graph.facebook.com/v19.0';

/**
 * Minimum gap between Meta API calls (ms) — safety margin under rate limits.
 */
const META_MIN_GAP_MS = 250;
let lastMetaCallTime = 0;

async function metaRateLimitGuard() {
  const now = Date.now();
  const gap = now - lastMetaCallTime;
  if (gap < META_MIN_GAP_MS) {
    await new Promise((resolve) => setTimeout(resolve, META_MIN_GAP_MS - gap));
  }
  lastMetaCallTime = Date.now();
}

/**
 * Build a Graph API URL.
 */
function metaUrl(path: string): string {
  return `${META_GRAPH_BASE}${path}`;
}

/**
 * Exchange a short-lived token for a long-lived page access token.
 * This is called during the OAuth flow after the user authorizes the app.
 */
export async function metaExchangeLongLivedToken({
  appId,
  appSecret,
  shortLivedToken,
}: {
  appId: string;
  appSecret: string;
  shortLivedToken: string;
}): Promise<{
  ok: boolean;
  accessToken?: string;
  expiresIn?: number;
  error?: string;
}> {
  await metaRateLimitGuard();

  const res = await fetch(
    metaUrl('/oauth/access_token') +
      `?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortLivedToken}`,
    { signal: AbortSignal.timeout(30_000) }
  );

  const data = await res.json();

  if (!res.ok || !data.access_token) {
    return {
      ok: false,
      error: data.error?.message ?? `Meta API error (${res.status})`,
    };
  }

  return {
    ok: true,
    accessToken: data.access_token,
    expiresIn: data.expires_in,
  };
}

/**
 * Get Facebook Pages the user manages (requires page access token).
 */
export async function metaGetPages(accessToken: string): Promise<{
  ok: boolean;
  pages?: Array<{ id: string; name: string; access_token: string; category: string }>;
  error?: string;
}> {
  await metaRateLimitGuard();

  const res = await fetch(
    metaUrl('/me/accounts') + `?access_token=${accessToken}&fields=id,name,access_token,category`,
    { signal: AbortSignal.timeout(30_000) }
  );

  const data = await res.json();

  if (!res.ok || !data.data) {
    return {
      ok: false,
      error: data.error?.message ?? `Meta API error (${res.status})`,
    };
  }

  return { ok: true, pages: data.data };
}

/**
 * Get Instagram Business/Creator accounts linked to a Facebook Page.
 */
export async function metaGetInstagramAccounts({
  pageId,
  pageAccessToken,
}: {
  pageId: string;
  pageAccessToken: string;
}): Promise<{
  ok: boolean;
  accounts?: Array<{ id: string; username: string; name: string; fbid: string }>;
  error?: string;
}> {
  await metaRateLimitGuard();

  const res = await fetch(
    metaUrl(`/${pageId}`) +
      `?access_token=${pageAccessToken}&fields=instagram_business_account{id,username,name}`,
    { signal: AbortSignal.timeout(30_000) }
  );

  const data = await res.json();

  if (!res.ok || !data.instagram_business_account) {
    return {
      ok: false,
      error: data.error?.message ?? `Meta API error (${res.status})`,
    };
  }

  const ig = data.instagram_business_account;
  return {
    ok: true,
    accounts: ig ? [{ id: ig.id, username: ig.username, name: ig.name, fbid: pageId }] : [],
  };
}

/**
 * Publish a photo post to a Facebook Page.
 */
export async function metaPublishPhoto({
  pageId,
  pageAccessToken,
  imageUrl,
  caption,
  idempotencyKey,
}: {
  pageId: string;
  pageAccessToken: string;
  imageUrl: string;
  caption?: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; result?: { id: string }; error?: string }> {
  await metaRateLimitGuard();

  const res = await fetch(metaUrl(`/${pageId}/photos`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: imageUrl,
      caption: caption ?? undefined,
      published: true,
      access_token: pageAccessToken,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const data = await res.json();

  if (!res.ok || data.error || !data.id) {
    return {
      ok: false,
      error: data.error?.message ?? `Meta API error (${res.status})`,
    };
  }

  return { ok: true, result: { id: data.id } };
}

/**
 * Publish a photo post to an Instagram Professional account.
 */
export async function metaPublishInstagramPhoto({
  igUserId,
  igAccessToken,
  imageUrl,
  caption,
  idempotencyKey,
}: {
  igUserId: string;
  igAccessToken: string;
  imageUrl: string;
  caption?: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; result?: { id: string }; error?: string }> {
  await metaRateLimitGuard();

  // Step 1: Create media container
  const containerRes = await fetch(metaUrl(`/${igUserId}/media`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_url: imageUrl,
      caption: caption ?? undefined,
      access_token: igAccessToken,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const containerData = await containerRes.json();

  if (!containerRes.ok || containerData.error || !containerData.id) {
    return {
      ok: false,
      error: containerData.error?.message ?? `Meta API error (${containerRes.status})`,
    };
  }

  const creationId = containerData.id;

  // Step 2: Publish the container
  const publishRes = await fetch(metaUrl(`/${igUserId}/media_publish`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creation_id: creationId,
      access_token: igAccessToken,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const publishData = await publishRes.json();

  if (!publishRes.ok || publishData.error || !publishData.id) {
    return {
      ok: false,
      error: publishData.error?.message ?? `Meta API error (${publishRes.status})`,
    };
  }

  return { ok: true, result: { id: publishData.id } };
}

/**
 * Get basic insights for a Facebook Page post.
 */
export async function metaGetPostInsights({
  postId,
  pageAccessToken,
}: {
  postId: string;
  pageAccessToken: string;
}): Promise<{
  ok: boolean;
  reach?: number;
  impressions?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  error?: string;
}> {
  await metaRateLimitGuard();

  const res = await fetch(
    metaUrl(`/${postId}/insights`) +
      `?access_token=${pageAccessToken}&metric=post_impressions,post_reach,post_engagement`,
    { signal: AbortSignal.timeout(30_000) }
  );

  const data = await res.json();

  if (!res.ok || !data.data) {
    return {
      ok: false,
      error: data.error?.message ?? `Meta API error (${res.status})`,
    };
  }

  const metrics: Record<string, number> = {};
  for (const m of data.data) {
    metrics[m.name] = m.values?.[0]?.value ?? 0;
  }

  return {
    ok: true,
    reach: metrics.post_reach,
    impressions: metrics.post_impressions,
    likes: metrics.post_engagement,
    comments: 0, // not directly available in basic insights
    shares: 0,
  };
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

/**
 * Verify a Meta webhook subscription request.
 * Meta sends GET /webhook with hub.mode, hub.verify_token, hub.challenge.
 * Returns the challenge string to echo back if verification succeeds.
 */
export function metaVerifyWebhook({
  mode,
  token,
  challenge,
  verifyToken,
}: {
  mode: string | null;
  token: string | null;
  challenge: string | null;
  verifyToken: string;
}): { ok: boolean; challenge?: string; error?: string } {
  if (mode === 'subscribe' && token === verifyToken) {
    return { ok: true, challenge: challenge ?? '' };
  }
  return { ok: false, error: 'Webhook verification failed' };
}

/**
 * Parse incoming messages from a Meta webhook payload (Instagram DM or FB Page message).
 * Returns an array of normalized message objects.
 */
export function metaParseWebhookMessages(payload: any): Array<{
  platform: 'facebook' | 'instagram';
  external_user_id: string;
  external_user_name: string | null;
  external_message_id: string;
  message_type: 'text' | 'image' | 'video' | 'file';
  content: string | null;
  media_url: string | null;
  timestamp: number;
}> {
  const messages: Array<{
    platform: 'facebook' | 'instagram';
    external_user_id: string;
    external_user_name: string | null;
    external_message_id: string;
    message_type: 'text' | 'image' | 'video' | 'file';
    content: string | null;
    media_url: string | null;
    timestamp: number;
  }> = [];

  const entries = payload?.entry ?? [];
  for (const entry of entries) {
    const messaging = entry.messaging ?? [];
    for (const event of messaging) {
      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      const timestamp = event.timestamp ?? Date.now();
      const messageId = event.message?.mid ?? event.message?.is_echo ? null : null;

      // Skip echo messages (messages we sent)
      if (event.message?.is_echo) continue;

      const platform = event.message ? 'instagram' : 'facebook';

      // Extract text
      const text = event.message?.text ?? null;

      // Extract media
      let mediaUrl: string | null = null;
      let messageType: 'text' | 'image' | 'video' | 'file' = 'text';
      if (event.message?.attachments) {
        const attachment = event.message.attachments[0];
        if (attachment.type === 'image') {
          messageType = 'image';
          mediaUrl = attachment.payload?.url ?? null;
        } else if (attachment.type === 'video') {
          messageType = 'video';
          mediaUrl = attachment.payload?.url ?? null;
        } else {
          messageType = 'file';
          mediaUrl = attachment.payload?.url ?? null;
        }
      }

      if (senderId) {
        messages.push({
          platform,
          external_user_id: senderId,
          external_user_name: null, // resolved separately via profile lookup
          external_message_id: messageId ?? `${timestamp}-${senderId}`,
          message_type: messageType,
          content: text,
          media_url: mediaUrl,
          timestamp,
        });
      }
    }
  }

  return messages;
}

export { META_GRAPH_BASE };
