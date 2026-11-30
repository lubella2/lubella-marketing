/**
 * Publish a publishing job to the target platform — owner only.
 *
 * POST /api/social/publish
 * Body: { jobId: string }
 *
 * Flow:
 *   1. Load the publishing job + its content post
 *   2. Find the connected social account for that platform
 *   3. Decrypt the access token
 *   4. Check idempotency (haven't we already published this key successfully?)
 *   5. Publish via Telegram or Meta connector
 *   6. Update job status (Published / Failed) and record in publishing_logs
 *
 * Idempotency keys prevent duplicate publishing across retries.
 * Real platform connectors (Telegram, Meta) are used here.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createDecipheriv, randomBytes, scrypt } from 'crypto';
import {
  telegramSendMessage,
  telegramSendPhoto,
  telegramSendVideo,
} from '@/services/connectors/telegram';
import {
  metaPublishPhoto,
  metaPublishInstagramPhoto,
} from '@/services/connectors/meta';
import {
  tiktokInitVideoUpload,
  tiktokUploadVideoBytes,
  tiktokCommitVideoUpload,
  tiktokPublishPost,
} from '@/services/connectors/tiktok';

const publishSchema = z.object({
  jobId: z.string().uuid(),
});

function decrypt(ciphertextB64: string): string {
  const encryptionKey = process.env.ENCRYPTION_KEY;
  if (!encryptionKey) {
    throw new Error('ENCRYPTION_KEY is not configured.');
  }
  const key = scryptSync(encryptionKey, 'lubella-social', 32);
  const data = Buffer.from(ciphertextB64, 'base64');
  const iv = data.subarray(0, 16);
  const authTag = data.subarray(16, 32);
  const encrypted = data.subarray(32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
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

  let body: z.infer<typeof publishSchema>;
  try {
    body = publishSchema.parse(await request.json());
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Invalid request body', details: err?.errors ?? err.message },
      { status: 400 }
    );
  }

  // 1. Load the publishing job with its content post
  const { data: job, error: jobError } = await supabase
    .from('publishing_jobs')
    .select(`
      *,
      content_posts (
        id, title, caption, hashtags, image_urls, product_ids,
        target_platform, campaign_objective, version
      )
    `)
    .eq('id', body.jobId)
    .single();

  if (jobError || !job) {
    return NextResponse.json({ error: 'Publishing job not found' }, { status: 404 });
  }

  const contentPost = job.content_posts as any;

  // Only Queued or Failed jobs can be published
  if (job.status !== 'Queued' && job.status !== 'Failed') {
    return NextResponse.json(
      { error: `Job is already ${job.status}.` },
      { status: 400 }
    );
  }

  // 2. Find the connected social account for this platform
  const { data: account, error: accountError } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('platform', job.platform)
    .eq('is_connected', true)
    .eq('connection_status', 'connected')
    .maybeSingle();

  if (accountError || !account) {
    // Mark the job as failed — no connected account for this platform
    await supabase
      .from('publishing_jobs')
      .update({
        status: 'Failed',
        error_message: `No connected ${job.platform} account. Connect one in Social Accounts.`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.jobId);

    return NextResponse.json(
      { error: `No connected ${job.platform} account.` },
      { status: 400 }
    );
  }

  // 3. Decrypt the access token
  let decryptedToken: string;
  try {
    decryptedToken = decrypt(account.access_token_enc);
  } catch (err: any) {
    await supabase
      .from('publishing_jobs')
      .update({
        status: 'Failed',
        error_message: 'Failed to decrypt access token.',
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.jobId);

    return NextResponse.json(
      { error: 'Failed to decrypt access token.' },
      { status: 500 }
    );
  }

  // 4. Check idempotency — have we already published this key successfully?
  const { data: existingLog } = await supabase
    .from('publishing_logs')
    .select('id, external_post_id')
    .eq('idempotency_key', job.idempotency_key)
    .eq('status', 'success')
    .maybeSingle();

  if (existingLog) {
    // Already published — mark job as published without re-sending
    await supabase
      .from('publishing_jobs')
      .update({
        status: 'Published',
        external_post_id: existingLog.external_post_id ?? null,
        published_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.jobId);

    return NextResponse.json({
      success: true,
      message: 'Already published (idempotent).',
      external_post_id: existingLog.external_post_id,
    });
  }

  // 5. Mark job as Publishing
  await supabase
    .from('publishing_jobs')
    .update({
      status: 'Publishing',
      updated_at: new Date().toISOString(),
    })
    .eq('id', body.jobId);

  // 6. Build the message text
  const hashtagsText = (contentPost.hashtags || [])
    .map((h: string) => `#${h}`)
    .join(' ');
  const productsLine = contentPost.product_ids && contentPost.product_ids.length
    ? `\n\nProducts: ${contentPost.product_ids.join(', ')}`
    : '';
  const messageText = `<b>${contentPost.title}</b>\n\n${contentPost.caption}${productsLine}\n\n${hashtagsText}`;

  // 7. Publish via the appropriate connector
  let publishResult: { ok: boolean; result?: { id?: string }; error?: string };

  if (job.platform === 'telegram') {
    const chatId = account.account_id;
    const hasImage = contentPost.image_urls && contentPost.image_urls.length > 0;

    if (hasImage) {
      publishResult = await telegramSendPhoto({
        token: decryptedToken,
        chatId,
        photo: contentPost.image_urls[0],
        caption: messageText,
        idempotencyKey: job.idempotency_key,
      });
    } else {
      publishResult = await telegramSendMessage({
        token: decryptedToken,
        chatId,
        text: messageText,
        idempotencyKey: job.idempotency_key,
      });
    }
  } else if (job.platform === 'facebook') {
    publishResult = await metaPublishPhoto({
      pageId: account.account_id,
      pageAccessToken: decryptedToken,
      imageUrl: contentPost.image_urls?.[0] || '',
      caption: contentPost.caption,
      idempotencyKey: job.idempotency_key,
    });
  } else if (job.platform === 'instagram') {
    publishResult = await metaPublishInstagramPhoto({
      igUserId: account.account_id,
      igAccessToken: decryptedToken,
      imageUrl: contentPost.image_urls?.[0] || '',
      caption: contentPost.caption,
      idempotencyKey: job.idempotency_key,
    });
  } else if (job.platform === 'tiktok') {
    // TikTok publishing: init upload → upload bytes → commit → publish
    const openId = account.account_id;
    const title = contentPost.title || contentPost.caption || 'LuBella post';
    const hashtagsText = (contentPost.hashtags || [])
      .map((h: string) => `#${h}`)
      .join(' ');
    const fullTitle = `${title}\n\n${hashtagsText}`.trim();

    const hasVideo = contentPost.image_urls &&
      contentPost.image_urls.some((u: string) => u.match(/\.(mp4|mov|avi|webm)$/i));
    const hasImage = contentPost.image_urls && contentPost.image_urls.length > 0 && !hasVideo;

    if (hasVideo) {
      // Video upload: init → PUT bytes → commit → publish
      const videoUrl = contentPost.image_urls.find((u: string) =>
        u.match(/\.(mp4|mov|avi|webm)$/i)
      )!;

      // Fetch the video from our storage
      const videoRes = await fetch(videoUrl, { signal: AbortSignal.timeout(60_000) });
      if (!videoRes.ok) {
        publishResult = { ok: false, error: `Failed to fetch video from storage (${videoRes.status})` };
      } else {
        const videoBuffer = new Uint8Array(await videoRes.arrayBuffer());

        // Step 1: Init upload
        const initResult = await tiktokInitVideoUpload({
          accessToken: decryptedToken,
          videoSize: videoBuffer.length,
          chunkCount: 1,
        });

        if (!initResult.ok) {
          publishResult = { ok: false, error: `TikTok video init failed: ${initResult.error}` };
        } else {
          const { video_id, upload_url } = initResult.data!;

          // Step 2: Upload bytes
          const uploadResult = await tiktokUploadVideoBytes({
            uploadUrl: upload_url!,
            videoBuffer,
          });

          if (!uploadResult.ok) {
            publishResult = { ok: false, error: `TikTok video upload failed: ${uploadResult.error}` };
          } else {
            // Step 3: Commit
            const commitResult = await tiktokCommitVideoUpload({
              accessToken: decryptedToken,
              videoId: video_id,
            });

            if (!commitResult.ok) {
              publishResult = { ok: false, error: `TikTok video commit failed: ${commitResult.error}` };
            } else {
              // Step 4: Publish
              const pubResult = await tiktokPublishPost({
                accessToken: decryptedToken,
                openId,
                videoId: video_id,
                title: fullTitle,
                privacyLevel: 'SELF_TO_ONLY', // Sandbox-safe default
                isAIGenerated: false,
              });

              if (!pubResult.ok) {
                publishResult = { ok: false, error: `TikTok publish failed: ${pubResult.error}` };
              } else {
                publishResult = {
                  ok: true,
                  result: { id: pubResult.data?.post_id },
                };
              }
            }
          }
        }
      }
    } else if (hasImage) {
      // Image upload is not yet implemented in the TikTok connector
      // (requires /image/upload/ endpoint which may not be available in all regions)
      publishResult = {
        ok: false,
        error: 'TikTok image publishing not yet implemented. Use video instead.',
      };
    } else {
      publishResult = {
        ok: false,
        error: 'TikTok requires a video or image. No media found in the post.',
      };
    }
  } else {
    publishResult = { ok: false, error: `Unsupported platform: ${job.platform}` };
  }

  // 8. Record the result
  const now = new Date().toISOString();

  if (publishResult.ok) {
    const externalPostId = publishResult.result?.id ?? null;

    await supabase
      .from('publishing_jobs')
      .update({
        status: 'Published',
        external_post_id: externalPostId,
        published_at: now,
        updated_at: now,
      })
      .eq('id', body.jobId);

    await supabase
      .from('publishing_logs')
      .insert({
        content_post_id: contentPost.id,
        platform: job.platform,
        external_post_id: externalPostId,
        status: 'success',
        error_message: null,
        idempotency_key: job.idempotency_key,
      });

    // Update content post status to Published
    await supabase
      .from('content_posts')
      .update({ status: 'Published', updated_at: now })
      .eq('id', contentPost.id);

    return NextResponse.json({
      success: true,
      message: `Published to ${job.platform}.`,
      external_post_id: externalPostId,
    });
  }

  // Failed — record error
  const errorMessage = publishResult.error || 'Unknown publish error';

  await supabase
    .from('publishing_jobs')
    .update({
      status: 'Failed',
      error_message: errorMessage,
      updated_at: now,
    })
    .eq('id', body.jobId);

  await supabase
    .from('publishing_logs')
    .insert({
      content_post_id: contentPost.id,
      platform: job.platform,
      external_post_id: null,
      status: 'failed',
      error_message: errorMessage,
      idempotency_key: job.idempotency_key,
    });

    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
