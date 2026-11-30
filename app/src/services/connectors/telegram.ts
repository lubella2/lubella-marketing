/**
 * Telegram Bot API connector — server-side only.
 *
 * Uses the Telegram Bot API (https://core.telegram.org/bots/api).
 * The bot token is stored encrypted in social_accounts.access_token_enc
 * and never reaches the browser.
 *
 * Supported operations:
 *   - sendMessage (text)
 *   - sendPhoto (image)
 *   - sendVideo (video)
 *   - getMe (bot identity)
 *   - getChat (channel info)
 *
 * Rate limits: Telegram allows ~30 messages/second. We track the last
 * send time and enforce a minimum gap between sends.
 *
 * Idempotency: each publish uses an idempotency_key. We check publishing_logs
 * before sending to prevent duplicates.
 */
import type { PublishingLog } from '@/types';

const TELEGRAM_API_BASE = 'https://api.telegram.org/bot';

/**
 * Minimum gap between Telegram sends (ms) — ~20/s safety margin under the 30/s limit.
 */
const MIN_SEND_GAP_MS = 200;
let lastSendTime = 0;

/**
 * Rate-limit guard: enforces a minimum gap between API calls.
 */
async function rateLimitGuard() {
  const now = Date.now();
  const gap = now - lastSendTime;
  if (gap < MIN_SEND_GAP_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_SEND_GAP_MS - gap));
  }
  lastSendTime = Date.now();
}

/**
 * Build the full API URL for a bot token.
 */
function apiUrl(token: string, method: string): string {
  return `${TELEGRAM_API_BASE}${token}/${method}`;
}

/**
 * Send a text message to a Telegram chat.
 */
export async function telegramSendMessage({
  token,
  chatId,
  text,
  idempotencyKey,
  parseMode = 'HTML',
}: {
  token: string;
  chatId: string | number;
  text: string;
  idempotencyKey: string;
  parseMode?: 'HTML' | 'MarkdownV2' | null;
}): Promise<{ ok: boolean; result?: any; error?: string }> {
  await rateLimitGuard();

  const res = await fetch(apiUrl(token, 'sendMessage'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: false,
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, result: data.result };
}

/**
 * Send a photo to a Telegram chat.
 */
export async function telegramSendPhoto({
  token,
  chatId,
  photo, // URL or file_id
  caption,
  idempotencyKey,
}: {
  token: string;
  chatId: string | number;
  photo: string;
  caption?: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; result?: any; error?: string }> {
  await rateLimitGuard();

  const res = await fetch(apiUrl(token, 'sendPhoto'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      photo,
      caption: caption ?? undefined,
      parse_mode: 'HTML',
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, result: data.result };
}

/**
 * Send a video to a Telegram chat.
 */
export async function telegramSendVideo({
  token,
  chatId,
  video, // URL or file_id
  caption,
  idempotencyKey,
}: {
  token: string;
  chatId: string | number;
  video: string;
  caption?: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; result?: any; error?: string }> {
  await rateLimitGuard();

  const res = await fetch(apiUrl(token, 'sendVideo'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      video,
      caption: caption ?? undefined,
      parse_mode: 'HTML',
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, result: data.result };
}

/**
 * Get bot identity (verifies the token is valid).
 */
export async function telegramGetMe(token: string): Promise<{
  ok: boolean;
  result?: { id: number; is_bot: boolean; first_name: string; username: string };
  error?: string;
}> {
  await rateLimitGuard();

  const res = await fetch(apiUrl(token, 'getMe'), {
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, result: data.result };
}

/**
 * Get chat info (verifies the bot can post to the channel).
 */
export async function telegramGetChat({
  token,
  chatId,
}: {
  token: string;
  chatId: string | number;
}): Promise<{
  ok: boolean;
  result?: { id: number; type: string; title: string; username: string };
  error?: string;
}> {
  await rateLimitGuard();

  const res = await fetch(apiUrl(token, 'getChat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId }),
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, result: data.result };
}

/**
 * Check whether an idempotency key has already been used for a successful publish.
 * This is called by the publish API route before attempting to send.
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
 * Poll Telegram for incoming messages (getUpdates).
 * Returns new messages since the last processed update_id.
 * Call this on a schedule (cron) or on-demand to sync the inbox.
 */
export async function telegramGetUpdates({
  token,
  offset,
  limit = 100,
  timeout = 30,
}: {
  token: string;
  offset?: number;
  limit?: number;
  timeout?: number;
}): Promise<{
  ok: boolean;
  updates?: Array<{
    update_id: number;
    message?: {
      message_id: number;
      from: { id: number; is_bot: boolean; first_name: string; username: string };
      chat: { id: number; type: string; title?: string; username?: string };
      text?: string;
      date: number;
      photo?: any;
      video?: any;
    };
  }>;
  error?: string;
}> {
  await rateLimitGuard();

  const params = new URLSearchParams();
  if (offset) params.set('offset', String(offset));
  params.set('limit', String(limit));
  params.set('timeout', String(timeout));
  params.set('allowed_updates', '["message"]');

  const res = await fetch(apiUrl(token, 'getUpdates') + `?${params.toString()}`, {
    signal: AbortSignal.timeout((timeout + 5) * 1000),
  });

  const data = await res.json();

  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.description ?? `Telegram API error (${res.status})`,
    };
  }

  return { ok: true, updates: data.result ?? [] };
}

export { TELEGRAM_API_BASE };
export type { PublishingLog };
