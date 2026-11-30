/**
 * Supabase client for the LuBella AI Marketing Manager.
 *
 * Only the ANON key reaches the browser. The service-role key, Gemini API key,
 * and any social platform tokens live server-side only — never in the bundle.
 *
 * The marketing app has its own Supabase project (profiles, campaigns, content,
 * approvals, publishing jobs, metrics, audit log). It connects read-only to the
 * existing LuBella management app through that app's public catalog RPCs via
 * the Business Data Connector (services/business-data-connector.ts).
 *
 * The client is created lazily so that Next.js static generation doesn't crash
 * when the Supabase env vars aren't set at build time.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let clientInstance: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (clientInstance) return clientInstance;

  const url =
    (process.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined) ||
    process.env.VITE_SUPABASE_URL ||
    '';
  const anonKey =
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined) ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    '';

  // During build time (no env vars), return a client that won't connect.
  // Actual calls will fail gracefully with a clear message at runtime.
  clientInstance = createClient(url || 'http://localhost:54321', anonKey || 'dev-key', {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'lubella-marketing.auth',
    },
  });

  return clientInstance;
}

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    return (getClient() as any)[prop];
  },
});

export type Database = {
  public: {
    Tables: {
      profiles: { Row: import('@/types').Profile };
      brand_settings: { Row: import('@/types').BrandSettings };
      campaigns: { Row: import('@/types').Campaign };
      content_posts: { Row: import('@/types').ContentPost };
      content_assets: { Row: import('@/types').ContentAsset };
      post_targets: { Row: import('@/types').PostTarget };
      approvals: { Row: import('@/types').Approval };
      publishing_jobs: { Row: import('@/types').PublishingJob };
      post_metrics: { Row: import('@/types').PostMetric };
      campaign_metrics: { Row: import('@/types').CampaignMetric };
      product_cache: { Row: import('@/types').ProductCache };
      sync_runs: { Row: import('@/types').SyncRun };
      ai_generations: { Row: import('@/types').AIGeneration };
      audit_logs: { Row: import('@/types').AuditLog };
    };
  };
};

/** Calls a PostgreSQL function (RPC). */
export async function rpc<T = unknown>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await getClient().rpc(fn, args);
  if (error) throw new MarketingError(error.message, { code: error.code, payload: error });
  return data as T;
}

/** Reads a table or view (RLS-filtered rows only). */
export async function select<T = unknown>(
  table: string,
  options: {
    columns?: string;
    filters?: Record<string, string | number | boolean | null>;
    order?: string;
    limit?: number;
  } = {},
): Promise<T[]> {
  let query = getClient().from(table).select(options.columns || '*');
  for (const [key, value] of Object.entries(options.filters || {})) {
    if (value === null) query = query.is(key, null);
    else query = query.eq(key, value);
  }
  if (options.order) {
    const [col, dir] = options.order.split('.');
    query = query.order(col, { ascending: dir !== 'desc' });
  }
  if (options.limit) query = query.limit(options.limit);
  const { data, error } = await query;
  if (error) throw new MarketingError(error.message, { code: error.code, payload: error });
  return (data || []) as T[];
}

export class MarketingError extends Error {
  code?: string;
  status?: number;
  payload?: unknown;
  constructor(
    message: string,
    opts: { code?: string; status?: number; payload?: unknown } = {},
  ) {
    super(message);
    this.name = 'MarketingError';
    this.code = opts.code;
    this.status = opts.status;
    this.payload = opts.payload;
  }
}
