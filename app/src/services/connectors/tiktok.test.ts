/**
 * Milestone 8 — Mock integration tests for the TikTok connector.
 *
 * All HTTP calls are mocked via globalThis.fetch. No real TikTok API is
 * contacted. Tests cover: OAuth exchange, refresh token, user info,
 * video upload init/bytes/commit, post publish, sandbox detection,
 * idempotency key check, and publish log recording.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  tiktokExchangeCode,
  tiktokRefreshToken,
  tiktokGetMe,
  tiktokInitVideoUpload,
  tiktokUploadVideoBytes,
  tiktokCommitVideoUpload,
  tiktokPublishPost,
  tiktokCheckSandboxStatus,
  isIdempotencyKeyUsed,
  recordPublishLog,
} from './tiktok';

const mockFetch = globalThis.fetch as ReturnType<typeof vi.fn>;

function mockJsonResponse(data: unknown, status = 200, ok = true) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as Response);
}

function mockTextResponse(text: string, status = 200, ok = true) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status,
    json: async () => {
      throw new Error('not json');
    },
    text: async () => text,
  } as unknown as Response);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  mockFetch.mockReset();
});

describe('tiktokExchangeCode', () => {
  it('exchanges an authorization code for tokens on success', async () => {
    mockJsonResponse({
      data: {
        access_token: 'at_123',
        refresh_token: 'rt_123',
        expires_in: 5184000,
        refresh_expires_in: 15552000,
        open_id: 'open_abc',
      },
    });

    const result = await tiktokExchangeCode({
      clientKey: 'ck_test',
      clientSecret: 'cs_test',
      code: 'code_xyz',
      redirectUri: 'https://example.com/callback',
    });

    expect(result.ok).toBe(true);
    expect(result.data?.access_token).toBe('at_123');
    expect(result.data?.open_id).toBe('open_abc');
    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toBe('https://open.tiktokapis.com/v2/oauth/access_token/');
    expect(callArgs[1].method).toBe('POST');
    const bodyStr = (callArgs[1].body as URLSearchParams).toString();
    expect(bodyStr).toContain('grant_type=authorization_code');
    expect(bodyStr).toContain('client_key=ck_test');
    expect(bodyStr).toContain('code=code_xyz');
  });

  it('returns an error when TikTok rejects the code', async () => {
    mockJsonResponse(
      { error: { error_code: 'invalid_code', message: 'Invalid authorization code' } },
      400,
      false
    );

    const result = await tiktokExchangeCode({
      clientKey: 'ck_test',
      clientSecret: 'cs_test',
      code: 'bad_code',
      redirectUri: 'https://example.com/callback',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Invalid authorization code');
  });
});

describe('tiktokRefreshToken', () => {
  it('refreshes an expired access token', async () => {
    mockJsonResponse({
      data: {
        access_token: 'at_new',
        refresh_token: 'rt_new',
        expires_in: 5184000,
      },
    });

    const result = await tiktokRefreshToken({
      clientKey: 'ck_test',
      clientSecret: 'cs_test',
      refreshToken: 'rt_old',
    });

    expect(result.ok).toBe(true);
    expect(result.data?.access_token).toBe('at_new');
  });

  it('returns an error on refresh failure', async () => {
    mockJsonResponse(
      { error: { error_code: 'invalid_grant', message: 'Refresh token expired' } },
      400,
      false
    );

    const result = await tiktokRefreshToken({
      clientKey: 'ck_test',
      clientSecret: 'cs_test',
      refreshToken: 'rt_expired',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Refresh token expired');
  });
});

describe('tiktokGetMe', () => {
  it('returns user profile info', async () => {
    mockJsonResponse({
      data: {
        open_id: 'open_abc',
        display_name: 'LuBella Cosmetics',
        username: 'lubella_cosmetics',
        bio_description: 'Premium cosmetics in Addis Ababa',
        avatar_url: 'https://example.com/avatar.jpg',
        is_verified: false,
        profile_deep_link: 'https://tiktok.com/@lubella_cosmetics',
      },
    });

    const result = await tiktokGetMe('at_123');

    expect(result.ok).toBe(true);
    expect(result.data?.display_name).toBe('LuBella Cosmetics');
    expect(result.data?.open_id).toBe('open_abc');
  });

  it('returns an error on invalid token', async () => {
    mockJsonResponse(
      { error: { error_code: 'invalid_access_token', message: 'Access token invalid' } },
      401,
      false
    );

    const result = await tiktokGetMe('bad_token');

    expect(result.ok).toBe(false);
    expect(result.error).toContain('invalid');
  });
});

describe('tiktokInitVideoUpload', () => {
  it('initializes a video upload and returns upload_url and video_id', async () => {
    mockJsonResponse({
      data: {
        upload_url: 'https://upload.tiktokapis.com/upload/abc123',
        video_id: 'vid_789',
      },
    });

    const result = await tiktokInitVideoUpload({
      accessToken: 'at_123',
      videoSize: 1_048_576,
      chunkCount: 1,
    });

    expect(result.ok).toBe(true);
    expect(result.data?.upload_url).toContain('upload.tiktokapis.com');
    expect(result.data?.video_id).toBe('vid_789');

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[0]).toBe('https://open.tiktokapis.com/v2/video/upload/');
    expect(callArgs[1].method).toBe('POST');
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.source_info.upload_type).toBe('pull');
    expect(body.source_info.total_size).toBe(1_048_576);
  });
});

describe('tiktokUploadVideoBytes', () => {
  it('uploads video bytes via PUT with Content-Range header', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => '',
    } as Response);

    const videoBytes = new Uint8Array([1, 2, 3, 4, 5]);

    const result = await tiktokUploadVideoBytes({
      uploadUrl: 'https://upload.tiktokapis.com/upload/abc123',
      videoBuffer: videoBytes,
    });

    expect(result.ok).toBe(true);

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[1].method).toBe('PUT');
    expect(callArgs[1].headers['Content-Type']).toBe('video/mp4');
    expect(callArgs[1].headers['Content-Range']).toBe('bytes 0-4/5');
  });
});

describe('tiktokCommitVideoUpload', () => {
  it('commits the video upload', async () => {
    mockJsonResponse({ data: {} });

    const result = await tiktokCommitVideoUpload({
      accessToken: 'at_123',
      videoId: 'vid_789',
    });

    expect(result.ok).toBe(true);

    const callArgs = mockFetch.mock.calls[0];
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.video_id).toBe('vid_789');
  });
});

describe('tiktokPublishPost', () => {
  it('publishes a video post successfully', async () => {
    mockJsonResponse({
      data: {
        post_id: 'post_456',
        is_sandbox: false,
      },
    });

    const result = await tiktokPublishPost({
      accessToken: 'at_123',
      openId: 'open_abc',
      videoId: 'vid_789',
      title: 'New lipstick launch!',
      privacyLevel: 'PUBLIC',
    });

    expect(result.ok).toBe(true);
    expect(result.data?.post_id).toBe('post_456');
    expect(result.sandbox).toBe(false);
  });

  it('detects sandbox mode when publish is restricted', async () => {
    mockJsonResponse(
      {
        error: {
          message: 'This app is in sandbox mode. Publishing is limited to test users.',
        },
      },
      403,
      false
    );

    const result = await tiktokPublishPost({
      accessToken: 'at_123',
      openId: 'open_abc',
      videoId: 'vid_789',
      title: 'Test post',
    });

    expect(result.ok).toBe(false);
    expect(result.sandbox).toBe(true);
    expect(result.error).toContain('sandbox');
  });

  it('publishes an image post with image_ids', async () => {
    mockJsonResponse({
      data: {
        post_id: 'post_img_1',
        is_sandbox: false,
      },
    });

    const result = await tiktokPublishPost({
      accessToken: 'at_123',
      openId: 'open_abc',
      imageIds: ['img_1', 'img_2'],
      title: 'Product photo gallery',
    });

    expect(result.ok).toBe(true);
    expect(result.data?.post_id).toBe('post_img_1');

    const callArgs = mockFetch.mock.calls[0];
    const body = JSON.parse(callArgs[1].body as string);
    expect(body.source_info.image_ids).toEqual(['img_1', 'img_2']);
  });
});

describe('tiktokCheckSandboxStatus', () => {
  it('returns not-sandbox when user info is accessible', async () => {
    mockJsonResponse({
      data: {
        open_id: 'open_abc',
        display_name: 'LuBella Cosmetics',
        username: 'lubella_cosmetics',
      },
    });

    const result = await tiktokCheckSandboxStatus('at_123');

    expect(result.isSandbox).toBe(false);
    expect(result.error).toBeUndefined();
  });

  it('returns error when user info fails', async () => {
    mockJsonResponse(
      { error: { message: 'token expired' } },
      401,
      false
    );

    const result = await tiktokCheckSandboxStatus('expired_token');

    expect(result.isSandbox).toBe(false);
    expect(result.error).toBe('token expired');
  });
});

describe('isIdempotencyKeyUsed', () => {
  it('returns true when a successful publish log exists for the key', async () => {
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

  it('returns false when no successful publish log exists', async () => {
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
      platform: 'tiktok',
      externalPostId: 'post_456',
      status: 'success',
      errorMessage: null,
      idempotencyKey: 'idem_key_1',
    });

    expect(insert).toHaveBeenCalledWith({
      content_post_id: 'post_1',
      platform: 'tiktok',
      external_post_id: 'post_456',
      status: 'success',
      error_message: null,
      idempotency_key: 'idem_key_1',
    });
  });
});
