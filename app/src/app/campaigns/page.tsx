'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { ContentForm } from '@/components/content-form';
import { formatMoney, formatDate } from '@/lib/format';

export default function CampaignsPage() {
  const { isOwner } = useAuth();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [openForm, setOpenForm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('campaigns')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) throw error;
        setCampaigns(data || []);
      } catch {
        setCampaigns([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="section-title">Campaigns</h1>
          <p className="section-subtitle">
            Plan and track product launches, seasonal promotions, and brand
            awareness campaigns.
          </p>
        </div>
        {isOwner && (
          <button
            onClick={() => setOpenForm(true)}
            className="btn-primary"
          >
            + Create Campaign
          </button>
        )}
      </div>

      {loading && (
        <div className="card">
          <div className="h-32 flex items-center justify-center">
            <div className="h-3 w-32 animate-pulse rounded-full bg-brand-line" />
          </div>
        </div>
      )}

      {!loading && campaigns.length === 0 && (
        <div className="card">
          <p className="text-sm text-slate-500 text-center py-8">
            No campaigns yet. Create your first campaign to get started.
          </p>
        </div>
      )}

      {!loading && campaigns.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-brand-line">
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Name</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Objective</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Platforms</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Status</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Dates</th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-500">Budget</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-line">
              {campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-brand-soft transition">
                  <td className="px-4 py-3 text-sm text-slate-900">{c.name}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">{c.objective}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {(c.platforms || []).join(', ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold ${
                      c.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : c.status === 'PAUSED'
                        ? 'bg-amber-50 text-amber-700'
                        : c.status === 'COMPLETED'
                        ? 'bg-slate-100 text-slate-600'
                        : 'bg-brand-soft text-brand-deep'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {formatDate(c.start_date)} –{' '}
                    {c.end_date ? formatDate(c.end_date) : 'ongoing'}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {c.budget ? formatMoney(c.budget) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openForm && (
        <div className="card">
          <h3 className="text-sm font-medium text-slate-900 mb-3">New Campaign</h3>
          <p className="text-xs text-slate-500 mb-4">
            Campaign creation form comes in Milestone 3. For now, campaigns are
            created via the database or the Admin panel.
          </p>
          <button
            onClick={() => setOpenForm(false)}
            className="text-xs text-brand-deep hover:underline"
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}
