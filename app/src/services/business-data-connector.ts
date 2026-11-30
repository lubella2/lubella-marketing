/**
 * Business Data Connector — read-only adapter to the existing LuBella
 * management application.
 *
 * The marketing system must NEVER write to the management database. All reads
 * go through the management app's public catalog RPC (anon-readable) via
 * Supabase REST.
 *
 * Configuration (server-side env vars only — never in the browser):
 *   MANAGEMENT_APP_URL   — public URL of the existing LuBella app
 *                          (e.g. https://lubella.pages.dev)
 *   MANAGEMENT_APP_ANON_KEY — that app's Supabase anon key (public, safe
 *                          to use server-side)
 *
 * Read path: GET /rest/v1/rpc/rpc_public_catalog with the anon key.
 * The management app's RLS and view layer ensure we only ever receive
 * curated public product data — never cost, never supplier margins.
 */
import type { ReadOnlyProduct } from '@/types';

const MANAGEMENT_APP_URL =
  process.env.MANAGEMENT_APP_URL || 'https://lubella-management.example.com';
const MANAGEMENT_APP_ANON_KEY =
  process.env.MANAGEMENT_APP_ANON_KEY || 'placeholder-anon-key';

const RPC_ENDPOINT = `${MANAGEMENT_APP_URL}/rest/v1/rpc/rpc_public_catalog`;
const CATEGORIES_ENDPOINT = `${MANAGEMENT_APP_URL}/rest/v1/public_categories`;

function mgmtHeaders(extra?: Record<string, string>) {
  return {
    apikey: MANAGEMENT_APP_ANON_KEY,
    Authorization: `Bearer ${MANAGEMENT_APP_ANON_KEY}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(extra ?? {}),
  };
}

/**
 * Fetch ALL products from the management app's public catalog, paging through
 * until everything is retrieved. Returns read-only products only.
 *
 * @param signal Optional AbortSignal for cancellation.
 */
export async function syncCatalogProducts({
  signal,
  onProgress,
}: {
  signal?: AbortSignal;
  onProgress?: (fetched: number, total: number) => void;
}): Promise<{
  products: ReadOnlyProduct[];
  fetched: number;
  total: number;
}> {
  const allProducts: ReadOnlyProduct[] = [];
  let offset = 0;
  const pageSize = 100;
  let total = 0;
  let hasMore = true;

  while (hasMore) {
    if (signal?.aborted) {
      throw new Error('Sync aborted');
    }

    const params = new URLSearchParams();
    params.set('p_limit', String(pageSize));
    params.set('p_offset', String(offset));

    const res = await fetch(`${RPC_ENDPOINT}?${params.toString()}`, {
      method: 'POST',
      headers: {
        ...mgmtHeaders(),
        Prefer: 'return=representation',
      },
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `Management app catalog RPC failed (${res.status}): ${text || res.statusText}`,
      );
    }

    const data = await res.json();

    // rpc_public_catalog returns a plain array wrapped in an object, or just an array
    const items: Array<Record<string, unknown>> =
      Array.isArray(data) ? data : data.items ?? [];

    if (items.length === 0) {
      hasMore = false;
      break;
    }

    for (const p of items) {
      allProducts.push({
        id: String(p.id ?? ''),
        product_code: String(p.product_code ?? ''),
        name: String(p.name ?? ''),
        category_name: (p.category_name as string) ?? null,
        selling_price: Number(p.selling_price ?? 0),
        image_url: (p.image_url as string) ?? null,
        description: (p.description as string) ?? null,
        availability: (p.availability as
          | 'AVAILABLE' | 'LOW' | 'OUT') ?? 'OUT',
        active: true,
      });
    }

    offset += items.length;
    total = data.total ?? data.count ?? allProducts.length;
    onProgress?.(allProducts.length, total);

    if (items.length < pageSize) {
      hasMore = false;
    }

    // Safety cap — stop after 10000 products to prevent runaway loops
    if (allProducts.length >= 10000) {
      hasMore = false;
    }
  }

  return { products: allProducts, fetched: allProducts.length, total };
}

/**
 * Fetch categories from the management app.
 */
export async function fetchCategories(): Promise<
  Array<{ id: string; name: string; slug: string }>
> {
  const res = await fetch(CATEGORIES_ENDPOINT, {
    headers: mgmtHeaders(),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(
      `Management app categories request failed (${res.status}): ${text || res.statusText}`,
    );
  }

  return res.json();
}

/**
 * Check whether the management app is reachable.
 */
export async function pingManagementApp(): Promise<{
  reachable: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(
      `${MANAGEMENT_APP_URL}/rest/v1/rpc/fn_public_settings`,
      {
        headers: mgmtHeaders(),
        method: 'POST',
        signal: AbortSignal.timeout(5_000),
      },
    );
    return { reachable: res.ok };
  } catch (err: any) {
    return {
      reachable: false,
      error: err?.message ?? String(err),
    };
  }
}
