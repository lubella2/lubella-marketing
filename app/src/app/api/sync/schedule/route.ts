/**
 * Scheduled sync endpoint — called by a cron trigger (e.g. Cloudflare Cron,
 * GitHub Actions, or Supabase pg_cron). Runs product sync automatically.
 *
 * Security: requires a CRON_SECRET header that must match the server-side
 * CRON_SECRET env var. Never exposed to the browser.
 *
 * Add to .env:
 *   CRON_SECRET=a-long-random-string
 *
 * Example: configure a cron trigger to call POST /api/sync/schedule every 6 hours
 *
 * Then in your worker or pages function, call:
 *   POST /api/sync/schedule with header: X-Cron-Secret: <CRON_SECRET>
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { syncCatalogProducts } from '@/services/business-data-connector';

export async function POST(request: Request) {
  // Cron secret check
  const secret = request.headers.get('x-cron-secret');
  if (!secret || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Use service role for scheduled syncs (no user session needed)
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get() {
          return undefined;
        },
        set() {},
        remove() {},
      } as CookieOptions,
    },
  );

  const { data: syncRun, error: syncError } = await supabase
    .from('sync_runs')
    .insert({ source: 'scheduled', status: 'RUNNING' })
    .select()
    .single();

  if (syncError) {
    return NextResponse.json({ error: syncError.message }, { status: 500 });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 300_000); // 5 min max

    const { products, fetched: nFetched, total: nTotal } =
      await syncCatalogProducts({ signal: controller.signal });

    clearTimeout(timeout);

    const rows = products.map((p) => ({
      product_id: p.id,
      product_code: p.product_code,
      name: p.name,
      category: p.category_name,
      selling_price: p.selling_price,
      image_url: p.image_url,
      description: p.description,
      available_inventory: null,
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
      source: 'scheduled',
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      await supabase
        .from('sync_runs')
        .update({
          status: 'FAILED',
          finished_at: new Date().toISOString(),
          error_message: 'Scheduled sync timed out after 5 minutes.',
        })
        .eq('id', syncRun.id);
      return NextResponse.json(
        { error: 'Sync timed out after 5 minutes.' },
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
