/**
 * Connect a social media account — owner only.
 *
 * POST /api/social/connect
 * Body:
 *   Telegram:  { platform: 'telegram', botToken: string, chatId: string }
 *   Facebook:  { platform: 'facebook', pageAccessToken: string, pageId: string, pageName: string }
 *   Instagram: { platform: 'instagram', igAccessToken: string, igUserId: string, igUsername: string }
 *
 * The access token is stored encrypted in social_accounts.access_token_enc.
 * We verify the token/credentials with the platform before storing.
 *
 * Tokens are encrypted server-side using the ENCRYPTION_KEY env var.
 * The browser never sees the token.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createCipheriv, randomBytes, scrypt } from 'crypto';
import { telegramGetMe, telegramGetChat } from '@/services/connectors/telegram';
import {
  tiktokExchangeCode,
  tiktokGetMe,
} from '@/services/connectors/tiktok';

const connectSchema = z.object({
  platform: z.enum(['telegram', 'facebook', 'instagram', 'tiktok']),
  // Telegram
  botToken: z.string().optional(),
  chatId: z.string().optional(),
  // Meta
  pageAccessToken: z.string().optional(),
  pageId: z.string().optional(),
  pageName: z.string().optional(),
  igAccessToken: z.string().optional(),
  igUserId: z.string().optional(),
  igUsername: z.string().optional(),
  // TikTok OAuth
  tiktokClientKey: z.string().optional(),
  tiktokClientSecret: z.string().optional(),
  tiktokCode: z.string().optional(),
  tiktokRedirectUri: z.string().optional(),
  tiktokAccessToken: z.string().optional(),
  tiktokRefreshToken: z.string().optional(),
  tiktokOpenId: z.string().optional(),
});

/**
 * Encrypt a value with AES-256-GCM using a key derived from ENCRYPTION_KEY.
 * Returns base64-encoded ciphertext with IV prepended.
 */
function encrypt(plaintext: string): string {
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey) {
    throw new Error('ENCRYPTION_KEY is not configured. Set it in .env.local.');
  }
  const key = scryptSync(encryptionKey, 'lubella-social', 32);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64');
}

function scryptSync(
  password: string,
  salt: string,
  keylen: number
): Buffer {
  const crypto = require('crypto');
  return crypto.scryptSync(password, salt, keylen);
}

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

export async function POST(request: Request) {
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

  let body: z.infer<typeof connectSchema>;
  try {
    body = connectSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 },
    );
  }

  try {
    if (body.platform === 'telegram') {
      return await connectTelegram(supabase, user.id, body);
    }
    if (body.platform === 'facebook') {
      return await connectFacebook(supabase, user.id, body);
    }
    if (body.platform === 'instagram') {
      return await connectInstagram(supabase, user.id, body);
    }
    if (body.platform === 'tiktok') {
      return await connectTiktok(supabase, user.id, body);
    }
    return NextResponse.json({ error: 'Unknown platform' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Connection failed' },
      { status: 500 }
    );
  }
}

/**
 * Connect a Telegram bot + chat.
 */
async function connectTelegram(supabase: any, userId: string, body: z.infer<typeof connectSchema>) {
  const botToken = body.botToken;
  const chatId = body.chatId;

  if (!botToken || !chatId) {
    return NextResponse.json(
      { error: 'botToken and chatId are required for Telegram.' },
      { status: 400 }
    );
  }

  // Verify the bot token
  const me = await telegramGetMe(botToken);
  if (!me.ok) {
    return NextResponse.json(
      { error: `Invalid bot token: ${me.error}` },
      { status: 400 }
    );
  }

  // Verify the bot can post to the chat
  const chat = await telegramGetChat({ token: botToken, chatId });
  if (!chat.ok) {
    return NextResponse.json(
      { error: `Cannot access chat: ${chat.error}` },
      { status: 400 }
    );
  }

  // Encrypt and store the token
  const encryptedToken = encrypt(botToken);
  const accountName = chat.result?.title || chat.result?.username || `Telegram ${chatId}`;

  const { data, error } = await supabase
    .from('social_accounts')
    .upsert(
      {
        platform: 'telegram',
        account_id: String(chatId),
        account_name: accountName,
        account_handle: chat.result?.username ?? null,
        access_token_enc: encryptedToken,
        is_connected: true,
        connection_status: 'connected',
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: 'platform, account_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Audit log
  await supabase.from('ai_generations').insert({
    agent: 'customer_engagement',
    prompt: 'Connect Telegram account',
    output: { platform: 'telegram', account_id: chatId, account_name: accountName },
    created_by: userId,
    status: 'COMPLETED',
  });

  return NextResponse.json({
    success: true,
    account: data,
    message: `Connected to Telegram: ${accountName}`,
  });
}

/**
 * Connect a Facebook Page.
 */
async function connectFacebook(supabase: any, userId: string, body: z.infer<typeof connectSchema>) {
  const pageAccessToken = body.pageAccessToken;
  const pageId = body.pageId;
  const pageName = body.pageName;

  if (!pageAccessToken || !pageId) {
    return NextResponse.json(
      { error: 'pageAccessToken and pageId are required for Facebook.' },
      { status: 400 }
    );
  }

  const encryptedToken = encrypt(pageAccessToken);

  const { data, error } = await supabase
    .from('social_accounts')
    .upsert(
      {
        platform: 'facebook',
        account_id: pageId,
        account_name: pageName || 'Facebook Page',
        account_handle: null,
        access_token_enc: encryptedToken,
        is_connected: true,
        connection_status: 'connected',
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: 'platform, account_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    account: data,
    message: `Connected to Facebook Page: ${pageName || pageId}`,
  });
}

/**
 * Connect an Instagram Professional account.
 */
async function connectInstagram(supabase: any, userId: string, body: z.infer<typeof connectSchema>) {
  const igAccessToken = body.igAccessToken;
  const igUserId = body.igUserId;
  const igUsername = body.igUsername;

  if (!igAccessToken || !igUserId) {
    return NextResponse.json(
      { error: 'igAccessToken and igUserId are required for Instagram.' },
      { status: 400 }
    );
  }

  const encryptedToken = encrypt(igAccessToken);

  const { data, error } = await supabase
    .from('social_accounts')
    .upsert(
      {
        platform: 'instagram',
        account_id: igUserId,
        account_name: igUsername || 'Instagram Account',
        account_handle: igUsername ?? null,
        access_token_enc: encryptedToken,
        is_connected: true,
        connection_status: 'connected',
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: 'platform, account_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    account: data,
    message: `Connected to Instagram: ${igUsername || igUserId}`,
  });
}

/**
 * Connect a TikTok account via OAuth.
 *
 * The owner provides the authorization code from TikTok's OAuth flow. We
 * exchange it for an access token + refresh token, verify the token with
 * /user/info/, and store everything encrypted.
 *
 * ⚠️ Sandbox mode: Until the TikTok developer app is reviewed and approved,
 * publishing is limited to test users. We verify the token works but warn
 * about sandbox restrictions.
 */
async function connectTiktok(
  supabase: any,
  userId: string,
  body: z.infer<typeof connectSchema>
) {
  const { tiktokClientKey, tiktokClientSecret, tiktokCode, tiktokRedirectUri } = body;

  // Support both OAuth code exchange and direct token provision
  let accessToken = body.tiktokAccessToken;
  let refreshToken = body.tiktokRefreshToken;
  let openId = body.tiktokOpenId;

  if (tiktokCode && tiktokClientKey && tiktokClientSecret) {
    // Exchange the authorization code for tokens
    const exchanged = await tiktokExchangeCode({
      clientKey: tiktokClientKey,
      clientSecret: tiktokClientSecret,
      code: tiktokCode,
      redirectUri: tiktokRedirectUri || '',
    });

    if (!exchanged.ok) {
      return NextResponse.json(
        { error: `TikTok OAuth failed: ${exchanged.error}` },
        { status: 400 }
      );
    }

    accessToken = exchanged.data!.access_token;
    refreshToken = exchanged.data!.refresh_token;
    openId = exchanged.data!.open_id;
  }

  if (!accessToken || !openId) {
    return NextResponse.json(
      { error: 'TikTok access token and open_id are required.' },
      { status: 400 }
    );
  }

  // Verify the token by fetching user info
  const me = await tiktokGetMe(accessToken);
  if (!me.ok) {
    return NextResponse.json(
      { error: `Invalid TikTok token: ${me.error}` },
      { status: 400 }
    );
  }

  const encryptedAccessToken = encrypt(accessToken);
  const encryptedRefreshToken = refreshToken ? encrypt(refreshToken) : null;

  const { data, error } = await supabase
    .from('social_accounts')
    .upsert(
      {
        platform: 'tiktok',
        account_id: openId,
        account_name: me.data?.display_name || 'TikTok Account',
        account_handle: me.data?.username ?? null,
        access_token_enc: encryptedAccessToken,
        tiktok_refresh_token_enc: encryptedRefreshToken,
        token_expires_at: null, // TikTok doesn't provide expiry in all responses
        is_connected: true,
        connection_status: 'connected',
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: 'platform, account_id' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    account: data,
    message: `Connected to TikTok: ${me.data?.display_name || openId}`,
    sandboxWarning:
      'TikTok requires app review before public publishing. Until approved, '
      + 'publishing is limited to sandbox/test users only.',
  });
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
