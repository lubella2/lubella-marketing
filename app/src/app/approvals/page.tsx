'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export default function ApprovalsPage() {
  const { isOwner } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | null }>({ text: '', type: null });

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('approvals')
          .select(`
            *,
            content_posts (
              id, title, status, version, target_platform, caption,
              image_urls, product_ids, campaign_objective, created_by,
              created_at, updated_at
            ),
            profiles!approvals_reviewer_id_fkey (full_name)
          `)
          .order('created_at', { ascending: false });

        if (error) throw error;
        setItems(data || []);
      } catch {
        setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (isOwner) load();
    return () => {
      cancelled = true;
    };
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="card">
        <h1 className="section-title">Approval Center</h1>
        <p className="text-sm text-slate-500">
          Owner access required to review and approve content.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="card">
        <div className="h-48 flex items-center justify-center">
          <div className="h-3 w-32 animate-pulse rounded-full bg-brand-line" />
        </div>
      </div>
    );
  }

  const pending = items.filter((a: any) => a.status === 'Pending');
  const decided = items.filter((a: any) => a.status !== 'Pending');

  const handleDecide = async (approvalId: string, status: 'Approved' | 'Rejected' | 'Changes Requested', comment: string) => {
    setDeciding(approvalId);
    try {
      const res = await fetch(`/api/approvals/${approvalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, comment: comment || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || 'Decision failed', type: 'error' });
      } else {
        setMessage({ text: data.message, type: 'success' });
        // Refresh
        const { data: items2 } = await supabase
          .from('approvals')
          .select(`
            *,
            content_posts (
              id, title, status, version, target_platform, caption,
              image_urls, product_ids, campaign_objective, created_by,
              created_at, updated_at
            ),
            profiles!approvals_reviewer_id_fkey (full_name)
          `)
          .order('created_at', { ascending: false });
        setItems(items2 || []);
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Decision failed', type: 'error' });
    } finally {
      setDeciding(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Approval Center</h1>
        <p className="section-subtitle">
          Review content submissions and approve or request changes before
          publishing. Approval is version-specific — editing approved content
          creates a new version and invalidates the prior approval.
        </p>
      </div>

      {message.text && (
        <div className={`p-3 rounded-md ${
          message.type === 'success'
            ? 'bg-emerald-50 border border-emerald-100 text-emerald-700'
            : 'bg-red-50 border border-red-100 text-red-700'
        }`}>
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="text-sm font-medium text-slate-900">
                Pending Approval ({pending.length})
              </h3>
              <p className="text-xs text-slate-500">
                Awaiting your decision
              </p>
            </div>
          </div>
          {pending.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              No pending approvals.
            </p>
          ) : (
            <div className="space-y-3">
              {pending.map((a: any) => (
                <div key={a.id} className="p-4 border border-brand-line rounded-lg">
                  <div className="mb-3">
                    <h4 className="text-sm font-semibold text-slate-900 truncate">
                      {a.content_posts?.title || 'Untitled'}
                    </h4>
                    <p className="text-xs text-slate-500 truncate">
                      {a.content_posts?.caption?.slice(0, 100)}...
                    </p>
                    <div className="flex gap-2 mt-2 text-xs text-slate-500">
                      <span>{a.content_posts?.target_platform}</span>
                      <span>v{a.content_posts?.version}</span>
                      <span>{new Date(a.content_posts?.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDecide(a.id, 'Approved', '')}
                      disabled={deciding === a.id}
                      className={`px-4 py-2 rounded-md text-xs font-semibold transition ${
                        deciding === a.id
                          ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {deciding === a.id ? 'Approving…' : 'Approve'}
                    </button>
                    <button
                      onClick={() => handleDecide(a.id, 'Changes Requested', '')}
                      disabled={deciding === a.id}
                      className={`px-4 py-2 rounded-md text-xs font-semibold transition ${
                        deciding === a.id
                          ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                          : 'bg-amber-600 text-white hover:bg-amber-700'
                      }`}
                    >
                      Changes
                    </button>
                    <button
                      onClick={() => handleDecide(a.id, 'Rejected', '')}
                      disabled={deciding === a.id}
                      className={`px-4 py-2 rounded-md text-xs font-semibold transition ${
                        deciding === a.id
                          ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                          : 'bg-red-600 text-white hover:bg-red-700'
                      }`}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="flex justify-between items-start mb-4">
            <h3 className="text-sm font-medium text-slate-900">
              Recently Decided ({decided.length})
            </h3>
          </div>
          {decided.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              No decisions yet.
            </p>
          ) : (
            <div className="space-y-3">
              {decided.slice(0, 10).map((a: any) => (
                <div key={a.id} className="p-3 border border-brand-line rounded-lg">
                  <div className="flex justify-between items-start mb-2">
                    <h4 className="text-sm font-semibold text-slate-900 truncate">
                      {a.content_posts?.title || 'Untitled'}
                    </h4>
                    <span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                      a.status === 'Approved'
                        ? 'bg-emerald-50 text-emerald-700'
                        : a.status === 'Rejected'
                        ? 'bg-red-50 text-red-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}>
                      {a.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mb-1">
                    {a.content_posts?.caption?.slice(0, 120)}...
                  </p>
                  <div className="flex gap-2 text-xs text-slate-500">
                    <span>
                      Reviewed by {a.reviewer_name || '—'}
                    </span>
                    <span>
                      {new Date(a.created_at).toLocaleDateString()}
                    </span>
                    {a.comment && (
                      <span className="truncate max-w-[200px]">
                        "{a.comment}"
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card bg-brand-soft/30 border border-brand-line">
        <h3 className="text-xs font-semibold text-brand-deep mb-2 uppercase tracking-wider">
          Approval rules
        </h3>
        <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
          <li>Only the Owner can approve or reject content.</li>
          <li>Approval is version-specific — each version needs its own approval.</li>
          <li>Editing an approved post creates a new version and invalidates the prior approval.</li>
          <li>Approved content moves to the Publishing Queue automatically.</li>
          <li>No content is published without explicit owner approval.</li>
        </ul>
      </div>
    </div>
  );
}
