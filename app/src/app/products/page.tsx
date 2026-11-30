'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

export default function ProductsPage() {
  const { isInternal } = useAuth();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isInternal) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error: dbError } = await supabase
          .from('product_cache')
          .select('*')
          .order('name', { ascending: true });

        if (dbError) throw dbError;
        setProducts(data || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load products');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [isInternal]);

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Product Intelligence</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required to view product intelligence.
        </p>
      </div>
    );
  }

  const filtered = products.filter(
    (p) =>
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.product_code.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="section-title">Product Intelligence</h1>
          <p className="section-subtitle">
            Read-only product catalog synced from the management app. Cost and
            supplier data are never exposed here.
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <input
            type="text"
            className="input-field pl-9"
            placeholder="Search products…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading && (
        <div className="card">
          <div className="h-48 flex items-center justify-center">
            <div className="h-3 w-40 animate-pulse rounded-full bg-brand-line" />
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="card">
          <p className="text-sm text-red-600">{error}</p>
          <p className="mt-2 text-xs text-slate-500">
            Make sure the management app URL is configured and reachable.
          </p>
        </div>
      )}

      {!loading && !error && products.length === 0 && (
        <div className="card">
          <p className="text-sm text-slate-500 text-center py-8">
            No products synced yet. Run a sync from the Sync page to pull
            products from the management app.
          </p>
        </div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-brand-line">
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                  Product
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                  Code
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                  Category
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">
                  Price
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                  Status
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                  Synced
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-line">
              {filtered.map((p) => (
                <tr
                  key={p.product_id}
                  className="hover:bg-brand-soft transition"
                >
                  <td className="px-4 py-3 text-sm text-slate-900">{p.name}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {p.product_code}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {p.category || '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-slate-600">
                    {formatMoney(p.selling_price)}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold ${
                      p.status === 'AVAILABLE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : p.status === 'LOW'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-red-50 text-red-700'
                    }`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">
                    {p.synced_at ? new Date(p.synced_at).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-xs text-slate-500 border-t border-brand-line">
            Showing {filtered.length} of {products.length} products. Data is
            read-only — modifications happen in the management app.
          </p>
        </div>
      )}
    </div>
  );
}
