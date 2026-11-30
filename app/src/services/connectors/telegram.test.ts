/**
 * Milestone 8 — Mock integration tests for the Telegram connector.
 *
 * All HTTP calls are mocked via globalThis.fetch. No real Telegram Bot API is
 * contacted. Tests cover: sendMessage, sendPhoto, sendVideo, getMe, getChat,
 * idempotency key check, publish log.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  telegramSendMessage,
  telegramSendPhoto,
  telegramSendVideo,
  telegramGetMe,
  telegramGetChat,
  isIdempotencyKeyUsed,
  recordPublishLog,
} from './telegram';

const mockFetch = globalThis.fetch as ReturnType<typeof vi.fn>;

function mockJsonResponse(data: unknown, status = 200, ok = true) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as Response);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  mockFetch.mockReset();
});

describe('telegramSendMessage', () => {
  it('sends a text message to a chat', async () => {
    mockJsonResponse({
      ok: true,
      result: {
        message_id: 42,
        chat: { id: 'chat_1', type: 'channel' },
        text: 'Welcome to LuBella Cosmetics!',
      },
    });

    const result = await telegramSendMessage({
      token: 'bot_token_123',
      chatId: 'chat_1',
      text: 'Welcome to LuBella Cosmetics!',
      idempotencyKey: 'idem_tg_1',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.message_id).toBe(42);

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toBe('https://api.telegram.org/botbot_token_123/sendMessage');
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.chat_id).toBe('chat_1');
    expect(body.text).toBe('Welcome to LuBella Cosmetics!');
    expect(body.parse_mode).toBe('HTML');
  });

  it('returns an error when the token is invalid', async () => {
    mockJsonResponse(
      { ok: false, error_code: 401, description: 'Unauthorized' },
      401,
      false
    );

    const result = await telegramSendMessage({
      token: 'bad_token',
      chatId: 'chat_1',
      text: 'Hello',
      idempotencyKey: 'idem_tg_2',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Unauthorized');
  });
});

describe('telegramSendPhoto', () => {
  it('sends a photo with caption to a chat', async () => {
    mockJsonResponse({
      ok: true,
      result: {
        message_id: 43,
        chat: { id: 'chat_1', type: 'channel' },
        photo: [{ file_id: 'tg_photo_1', file_size: 1024 }],
      },
    });

    const result = await telegramSendPhoto({
      token: 'bot_token_123',
      chatId: 'chat_1',
      photo: 'https://storage.example.com/lipstick.jpg',
      caption: 'New matte lipstick — ETB 450.',
      idempotencyKey: 'idem_tg_3',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.photo?.[0].file_id).toBe('tg_photo_1');

    const callArgs = mockFetch.mock.calls[0];
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.photo).toBe('https://storage.example.com/lipstick.jpg');
    expect(body.caption).toBe('New matte lipstick — ETB 450.');
  });
});

describe('telegramSendVideo', () => {
  it('sends a video with caption to a chat', async () => {
    mockJsonResponse({
      ok: true,
      result: {
        message_id: 44,
        chat: { id: 'chat_1', type: 'channel' },
        video: [{ file_id: 'tg_video_1', file_size: 5_242_880 }],
      },
    });

    const result = await telegramSendVideo({
      token: 'bot_token_123',
      chatId: 'chat_1',
      video: 'https://storage.example.com/demo.mp4',
      caption: 'Watch our new collection.',
      idempotencyKey: 'idem_tg_4',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.video?.[0].file_id).toBe('tg_video_1');
  });
});

describe('telegramGetMe', () => {
  it('returns bot identity', async () => {
    mockJsonResponse({
      ok: true,
      result: {
        id: 123456789,
        is_bot: true,
        first_name: 'LuBella Bot',
        username: 'lubella_bot',
      },
    });

    const result = await telegramGetMe('bot_token_123');

    expect(result.ok).toBe(true);
    expect(result.result?.username).toBe('lubella_bot');
    expect(result.result?.is_bot).toBe(true);
  });
});

describe('telegramGetChat', () => {
  it('returns chat info for a channel', async () => {
    mockJsonResponse({
      ok: true,
      result: {
        id: -100123456789,
        type: 'channel',
        title: 'LuBella Updates',
        username: 'lubella_updates',
      },
    });

    const result = await telegramGetChat({
      token: 'bot_token_123',
      chatId: '-100123456789',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.title).toBe('LuBella Updates');
    expect(result.result?.type).toBe('channel');
  });
});

describe('isIdempotencyKeyUsed', () => {
  it('returns true when a successful publish log exists', async () => {
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() => ({ data: { id: 'log_1' } })),
            })),
          })),
        })),
      })),
    };

    const result = await isIdempotencyKeyUsed(supabase, 'idem_tg_1');

    expect(result).toBe(true);
  });

  it('returns false when no log exists', async () => {
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() => ({ data: null })),
            })),
          })),
        })),
      })),
    };

    const result = await isIdempotencyKeyUsed(supabase, 'idem_tg_2');

    expect(result).toBe(false);
  });
});

describe('recordPublishLog', () => {
  it('inserts a publishing log record', async () => {
    const insert = vi.fn(() => ({ error: null }));
    const supabase = {
      from: vi.fn(() => ({ insert })),
    };

    await recordPublishLog(supabase, {
      contentPostId: 'post_1',
      platform: 'telegram',
      externalPostId: '42',
      status: 'success',
      errorMessage: null,
      idempotencyKey: 'idem_tg_1',
    });

    expect(insert).toHaveBeenCalledWith({
      content_post_id: 'post_1',
      platform: 'telegram',
      external_post_id: '42',
      status: 'success',
      error_message: null,
      idempotency_key: 'idem_tg_1',
    });
  });
});
