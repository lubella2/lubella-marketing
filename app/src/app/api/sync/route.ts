/**
 * Manual sync trigger — reads products from the management app's public catalog
 * and upserts them into product_cache. Server-side only, owner-only.
 *
 * The marketing app NEVER writes to the management database. This is a
 * one-way read: management app → marketing app product_cache.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { syncCatalogProducts } from '@/services/business-data-connector';

export async function POST(request: Request) {
  const cookieStore = cookies();
  const supabase = createServerClient(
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
      },
    },
  );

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

  // Record the sync run
  const { data: syncRun, error: syncError } = await supabase
    .from('sync_runs')
    .insert({ source: 'manual', status: 'RUNNING' })
    .select()
    .single();

  if (syncError) {
    return NextResponse.json({ error: syncError.message }, { status: 500 });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000); // 2 min max

    let fetched = 0;
    let total = 0;

    const { products, fetched: nFetched, total: nTotal } =
      await syncCatalogProducts({
        signal: controller.signal,
        onProgress: (n, t) => {
          fetched = n;
          total = t;
        },
      });

    clearTimeout(timeout);

    // Upsert products into product_cache (read-only mirror)
    const rows = products.map((p) => ({
      product_id: p.id,
      product_code: p.product_code,
      name: p.name,
      category: p.category_name,
      selling_price: p.selling_price,
      image_url: p.image_url,
      description: p.description,
      available_inventory: null, // management app doesn't expose exact qty via public catalog
      status: p.availability,
      synced_at: new Date().toISOString(),
    }));

    const { error: upsertError } = await supabase
      .from('product_cache')
      .upsert(rows, { onConflict: 'product_id' });

    if (upsertError) {
      throw upsertError;
    }

    await supabase
      .from('sync_runs')
      .update({
        status: 'SUCCESS',
        finished_at: new Date().toISOString(),
        row_count: products.length,
      })
      .eq('id', syncRun.id);

    return NextResponse.json({
      status: 'success',
      synced: products.length,
      message: `Synced ${products.length} products from management app.`,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      await supabase
        .from('sync_runs')
        .update({
          status: 'FAILED',
          finished_at: new Date().toISOString(),
          error_message: 'Sync timed out after 2 minutes.',
        })
        .eq('id', syncRun.id);
      return NextResponse.json(
        { error: 'Sync timed out after 2 minutes.' },
        { status: 504 },
      );
    }

    await supabase
      .from('sync_runs')
      .update({
        status: 'FAILED',
        finished_at: new Date().toISOString(),
        error_message: err?.message ?? String(err),
      })
      .eq('id', syncRun.id);
    return NextResponse.json({ error: err?.message ?? String(err) }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
