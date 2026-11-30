/**
 * Client Engagement Inbox — Meta Webhook
 *
 * GET  /api/inbox/webhook/meta  — webhook verification (hub.challenge)
 * POST /api/inbox/webhook/meta  — receive Instagram DM / FB Page messages
 *
 * Configure this URL in your Meta app webhook settings:
 *   Callback URL: https://your-domain/api/inbox/webhook/meta
 *   Verify token: META_WEBHOOK_VERIFY_TOKEN env var
 *   Subscribe to: messages, messaging_postbacks (Instagram & Pages)
 */
import { NextResponse } from 'next/server';
import { metaVerifyWebhook, metaParseWebhookMessages } from '@/services/connectors/meta';
import { findOrCreateConversation, storeIncomingMessage } from '@/services/inbox';

const VERIFY_TOKEN = process.env.META_WEBHOOK_VERIFY_TOKEN ?? 'lubella-webhook-verify';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const result = metaVerifyWebhook({ mode, token, challenge, verifyToken: VERIFY_TOKEN });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }
  return new NextResponse(result.challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();

    // Only process message events
    if (payload.object !== 'instagram' && payload.object !== 'page') {
      return NextResponse.json({ ignored: true }, { status: 200 });
    }

    const messages = metaParseWebhookMessages(payload);

    for (const msg of messages) {
      // Find or create the conversation
      const { conversation } = await findOrCreateConversation({
        platform: msg.platform,
        externalUserId: msg.external_user_id,
        externalUserName: msg.external_user_name,
        externalUserHandle: null,
      });

      // Store the incoming message
      await storeIncomingMessage({
        conversationId: conversation.id,
        platform: msg.platform,
        externalMessageId: msg.external_message_id,
        senderType: 'client',
        messageType: msg.message_type,
        content: msg.content,
        mediaUrl: msg.media_url,
        receivedAt: new Date(msg.timestamp).toISOString(),
      });
    }

    return NextResponse.json({ received: messages.length }, { status: 200 });
  } catch (err: any) {
    // Always return 200 to Meta so they don't retry endlessly on transient errors
    console.error('Meta webhook error:', err);
    return NextResponse.json({ error: 'webhook processed with errors' }, { status: 200 });
  }
}
