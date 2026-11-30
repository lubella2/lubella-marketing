/**
 * Milestone 8 — Mock integration tests for the read-only Business Data Connector.
 *
 * All HTTP calls to the management app are mocked via globalThis.fetch.
 * Tests verify: catalog sync (with pagination), categories, ping, and that
 * only read-only product fields are mapped.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  syncCatalogProducts,
  fetchCategories,
  pingManagementApp,
} from './business-data-connector';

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
  // Reset env vars to defaults
  process.env.MANAGEMENT_APP_URL = 'https://lubella-management.example.com';
  process.env.MANAGEMENT_APP_ANON_KEY = 'placeholder-anon-key';
});

afterEach(() => {
  mockFetch.mockReset();
});

describe('syncCatalogProducts', () => {
  it('fetches a single page of products and maps read-only fields', async () => {
    mockJsonResponse({
      items: [
        {
          id: 'p1',
          product_code: 'LP-001',
          name: 'Matte Lipstick',
          category_name: 'Lipstick',
          selling_price: 450,
          image_url: 'https://example.com/lipstick.jpg',
          description: 'Long-wear matte finish.',
          availability: 'AVAILABLE',
        },
        {
          id: 'p2',
          product_code: 'SK-002',
          name: 'Hydrating Serum',
          category_name: 'Skincare',
          selling_price: 600,
          image_url: null,
          description: null,
          availability: 'LOW',
        },
      ],
      total: 2,
    });

    const result = await syncCatalogProducts({});

    expect(result.products).toHaveLength(2);
    expect(result.fetched).toBe(2);
    expect(result.total).toBe(2);

    const p1 = result.products[0];
    expect(p1.id).toBe('p1');
    expect(p1.product_code).toBe('LP-001');
    expect(p1.name).toBe('Matte Lipstick');
    expect(p1.category_name).toBe('Lipstick');
    expect(p1.selling_price).toBe(450);
    expect(p1.image_url).toBe('https://example.com/lipstick.jpg');
    expect(p1.description).toBe('Long-wear matte finish.');
    expect(p1.availability).toBe('AVAILABLE');
    expect(p1.active).toBe(true);

    const p2 = result.products[1];
    expect(p2.availability).toBe('LOW');
    expect(p2.image_url).toBeNull();
    expect(p2.description).toBeNull();

    // Verify the fetch call used POST with anon key headers
    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[1].method).toBe('POST');
    expect(callArgs[1].headers.apikey).toBe('placeholder-anon-key');
    expect(callArgs[1].headers.Authorization).toBe('Bearer placeholder-anon-key');
    expect(callArgs[1].headers['Prefer']).toBe('return=representation');
  });

  it('paginates through multiple pages until all products are fetched', async () => {
    // Page 1: 100 items (= pageSize, so more pages expected)
    const page1Items = Array.from({ length: 100 }, (_, i) => ({
      id: `p${i + 1}`,
      product_code: `P${i + 1}`,
      name: `Product ${i + 1}`,
      category_name: 'Cat',
      selling_price: 100 + i,
    }));
    mockJsonResponse({ items: page1Items, total: 104 });
    // Page 2: 4 items (fewer than pageSize, so done)
    const page2Items = Array.from({ length: 4 }, (_, i) => ({
      id: `p${101 + i}`,
      product_code: `P${101 + i}`,
      name: `Product ${101 + i}`,
      category_name: 'Cat',
      selling_price: 200 + i,
    }));
    mockJsonResponse({ items: page2Items, total: 104 });

    const result = await syncCatalogProducts({});

    expect(result.products).toHaveLength(104);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('throws when the management app returns an error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'Internal error' } }),
      text: async () => 'Internal error',
    } as Response);

    await expect(syncCatalogProducts({})).rejects.toThrow(
      'Management app catalog RPC failed (500)'
    );
  });

  it('respects AbortSignal for cancellation', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(syncCatalogProducts({ signal: controller.signal })).rejects.toThrow(
      'Sync aborted'
    );
  });
});

describe('fetchCategories', () => {
  it('fetches categories from the management app', async () => {
    mockJsonResponse([
      { id: 'c1', name: 'Lipstick', slug: 'lipstick' },
      { id: 'c2', name: 'Skincare', slug: 'skincare' },
    ]);

    const result = await fetchCategories();

    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Lipstick');
    expect(result[0].slug).toBe('lipstick');

    const callArgs = mockFetch.mock.calls[0];
    expect(callArgs[1].headers.apikey).toBe('placeholder-anon-key');
  });

  it('throws when categories request fails', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      text: async () => 'Service unavailable',
    } as Response);

    await expect(fetchCategories()).rejects.toThrow('categories request failed (503)');
  });
});

describe('pingManagementApp', () => {
  it('returns reachable when the management app responds OK', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
    } as Response);

    const result = await pingManagementApp();

    expect(result.reachable).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('returns unreachable with error when the app is down', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const result = await pingManagementApp();

    expect(result.reachable).toBe(false);
    expect(result.error).toBe('ECONNREFUSED');
  });

  it('returns unreachable when the app responds with an error status', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
    } as Response);

    const result = await pingManagementApp();

    expect(result.reachable).toBe(false);
  });
});
