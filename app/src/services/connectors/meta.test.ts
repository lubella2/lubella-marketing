/**
 * Milestone 8 — Mock integration tests for the Meta (Facebook/Instagram) connector.
 *
 * All HTTP calls are mocked via globalThis.fetch. No real Meta Graph API is
 * contacted. Tests cover: token exchange, page discovery, IG account discovery,
 * photo publish (FB + IG), insights, idempotency key check, publish log.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  metaExchangeLongLivedToken,
  metaGetPages,
  metaGetInstagramAccounts,
  metaPublishPhoto,
  metaPublishInstagramPhoto,
  metaGetPostInsights,
  isIdempotencyKeyUsed,
  recordPublishLog,
} from './meta';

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

describe('metaExchangeLongLivedToken', () => {
  it('exchanges a short-lived token for a long-lived one', async () => {
    mockJsonResponse({
      access_token: 'long_lived_token_123',
      expires_in: 5184000,
    });

    const result = await metaExchangeLongLivedToken({
      appId: 'app_123',
      appSecret: 'secret_456',
      shortLivedToken: 'short_789',
    });

    expect(result.ok).toBe(true);
    expect(result.accessToken).toBe('long_lived_token_123');
    expect(result.expiresIn).toBe(5184000);

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toContain('grant_type=fb_exchange_token');
    expect(callArgs[0]).toContain('client_id=app_123');
    expect(callArgs[0]).toContain('client_secret=secret_456');
    expect(callArgs[0]).toContain('fb_exchange_token=short_789');
  });

  it('returns an error when token exchange fails', async () => {
    mockJsonResponse(
      { error: { message: 'Invalid exchange token', type: 'OAuthException' } },
      400,
      false
    );

    const result = await metaExchangeLongLivedToken({
      appId: 'app_123',
      appSecret: 'secret_456',
      shortLivedToken: 'bad_token',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Invalid exchange token');
  });
});

describe('metaGetPages', () => {
  it('returns Facebook Pages the user manages', async () => {
    mockJsonResponse({
      data: [
        {
          id: 'page_1',
          name: 'LuBella Cosmetics',
          access_token: 'page_at_1',
          category: 'Beauty',
        },
        {
          id: 'page_2',
          name: 'LuBella Accessories',
          access_token: 'page_at_2',
          category: 'Fashion',
        },
      ],
    });

    const result = await metaGetPages('user_token');

    expect(result.ok).toBe(true);
    expect(result.pages).toHaveLength(2);
    expect(result.pages?.[0].name).toBe('LuBella Cosmetics');
  });
});

describe('metaGetInstagramAccounts', () => {
  it('returns Instagram Business accounts linked to a page', async () => {
    mockJsonResponse({
      instagram_business_account: {
        id: 'ig_123',
        username: 'lubella_cosmetics',
        name: 'LuBella Cosmetics',
      },
    });

    const result = await metaGetInstagramAccounts({
      pageId: 'page_1',
      pageAccessToken: 'page_at_1',
    });

    expect(result.ok).toBe(true);
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts?.[0].username).toBe('lubella_cosmetics');
  });

  it('returns an error when no IG account is linked', async () => {
    mockJsonResponse({});

    const result = await metaGetInstagramAccounts({
      pageId: 'page_1',
      pageAccessToken: 'page_at_1',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Meta API error');
  });
});

describe('metaPublishPhoto', () => {
  it('publishes a photo to a Facebook Page', async () => {
    mockJsonResponse({ id: 'fb_post_789' });

    const result = await metaPublishPhoto({
      pageId: 'page_1',
      pageAccessToken: 'page_at_1',
      imageUrl: 'https://storage.example.com/lipstick.jpg',
      caption: 'New matte lipstick — premium finish.',
      idempotencyKey: 'idem_fb_1',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.id).toBe('fb_post_789');

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toBe('https://graph.facebook.com/v19.0/page_1/photos');
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.url).toBe('https://storage.example.com/lipstick.jpg');
    expect(body.caption).toBe('New matte lipstick — premium finish.');
    expect(body.published).toBe(true);
  });

  it('returns an error when publish fails', async () => {
    mockJsonResponse(
      { error: { message: 'Invalid page access token', type: 'OAuthException' } },
      400,
      false
    );

    const result = await metaPublishPhoto({
      pageId: 'page_1',
      pageAccessToken: 'bad_token',
      imageUrl: 'https://storage.example.com/lipstick.jpg',
      idempotencyKey: 'idem_fb_2',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Invalid page access token');
  });
});

describe('metaPublishInstagramPhoto', () => {
  it('publishes a photo to Instagram in two steps (container + publish)', async () => {
    mockJsonResponse({ id: 'ig_container_1' }); // step 1: media container
    mockJsonResponse({ id: 'ig_post_456' }); // step 2: media publish

    const result = await metaPublishInstagramPhoto({
      igUserId: 'ig_123',
      igAccessToken: 'ig_at_1',
      imageUrl: 'https://storage.example.com/skincare.jpg',
      caption: 'Glowing skin starts here.',
      idempotencyKey: 'idem_ig_1',
    });

    expect(result.ok).toBe(true);
    expect(result.result?.id).toBe('ig_post_456');

    expect(mockFetch).toHaveBeenCalledTimes(2);

    const step1 = mockFetch.mock.calls[0];
    expect(step1[0]).toBe('https://graph.facebook.com/v19.0/ig_123/media');
    const step1Body = JSON.parse(step1[1].body as string);
    expect(step1Body.image_url).toBe('https://storage.example.com/skincare.jpg');

    const step2 = mockFetch.mock.calls[1];
    expect(step2[0]).toBe('https://graph.facebook.com/v19.0/ig_123/media_publish');
    const step2Body = JSON.parse(step2[1].body as string);
    expect(step2Body.creation_id).toBe('ig_container_1');
  });
});

describe('metaGetPostInsights', () => {
  it('returns reach, impressions, and engagement for a post', async () => {
    mockJsonResponse({
      data: [
        { name: 'post_reach', values: [{ value: 1250 }] },
        { name: 'post_impressions', values: [{ value: 1890 }] },
        { name: 'post_engagement', values: [{ value: 340 }] },
      ],
    });

    const result = await metaGetPostInsights({
      postId: 'fb_post_789',
      pageAccessToken: 'page_at_1',
    });

    expect(result.ok).toBe(true);
    expect(result.reach).toBe(1250);
    expect(result.impressions).toBe(1890);
    expect(result.likes).toBe(340);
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

    const result = await isIdempotencyKeyUsed(supabase, 'idem_key_1');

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

    const result = await isIdempotencyKeyUsed(supabase, 'idem_key_2');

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
      platform: 'facebook',
      externalPostId: 'fb_post_789',
      status: 'success',
      errorMessage: null,
      idempotencyKey: 'idem_fb_1',
    });

    expect(insert).toHaveBeenCalledWith({
      content_post_id: 'post_1',
      platform: 'facebook',
      external_post_id: 'fb_post_789',
      status: 'success',
      error_message: null,
      idempotency_key: 'idem_fb_1',
    });
  });
});
