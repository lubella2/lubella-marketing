'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export default function PublishingQueuePage() {
  const { isOwner } = useAuth();
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | null }>({ text: '', type: null });

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('publishing_jobs')
          .select(`
            *,
            content_posts (
              id, title, target_platform, status, version, caption,
              image_urls, product_ids, created_at
            )
          `)
          .order('created_at', { ascending: false });

        if (error) throw error;
        setJobs(data || []);
      } catch {
        setJobs([]);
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
        <h1 className="section-title">Publishing Queue</h1>
        <p className="text-sm text-slate-500">
          Owner access required to manage the publishing queue.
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

  const statusLabel: Record<string, string> = {
    Queued: 'Queued',
    Publishing: 'Publishing',
    Published: 'Published',
    Failed: 'Failed',
  };

  const statusColor: Record<string, string> = {
    Queued: 'bg-amber-50 text-amber-700',
    Publishing: 'bg-blue-50 text-blue-700',
    Published: 'bg-emerald-50 text-emerald-700',
    Failed: 'bg-red-50 text-red-700',
  };

  const handleRetry = async (jobId: string) => {
    setRetrying(jobId);
    try {
      const res = await fetch(`/api/publishing/${jobId}/retry`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || 'Retry failed', type: 'error' });
      } else {
        setMessage({ text: data.message, type: 'success' });
        // Refresh
        const { data: jobs2 } = await supabase
          .from('publishing_jobs')
          .select(`
            *,
            content_posts (
              id, title, target_platform, status, version, caption,
              image_urls, product_ids, created_at
            )
          `)
          .order('created_at', { ascending: false });
        setJobs(jobs2 || []);
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Retry failed', type: 'error' });
    } finally {
      setRetrying(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Publishing Queue</h1>
        <p className="section-subtitle">
          Monitor and manage publishing jobs. Approved content is queued here
          and published to the target platform. Failed jobs can be retried
          (up to 5 attempts).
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

      <div className="card overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-brand-line">
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">Content</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">Platform</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">Status</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Attempts</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">Created</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">External Post ID</th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-line">
            {jobs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No publishing jobs yet. Approve content in the Approval Center
                  to create publishing jobs.
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr key={job.id} className="hover:bg-brand-soft transition">
                  <td className="px-4 py-3 text-sm">
                    <div className="font-medium text-slate-900 truncate">
                      {job.content_posts?.title || 'Untitled'}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      v{job.content_posts?.version} • {job.content_posts?.target_platform}
                    </div>
                    {job.content_posts?.caption && (
                      <div className="mt-1 text-xs text-slate-500 truncate max-w-[200px]">
                        {job.content_posts.caption}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {job.platform}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold ${statusColor[job.status]}`}>
                      {statusLabel[job.status] ?? job.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-right text-slate-600">
                    {job.retry_count}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">
                    {job.external_post_id || '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-right">
                    {job.status === 'Failed' && job.retry_count < 5 ? (
                      <button
                        onClick={() => handleRetry(job.id)}
                        disabled={retrying === job.id}
                        className="text-xs text-brand-deep hover:underline font-medium disabled:opacity-50"
                      >
                        {retrying === job.id ? 'Retrying…' : 'Retry'}
                      </button>
                    ) : job.status === 'Failed' ? (
                      <span className="text-xs text-slate-400">Max retries</span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card">
          <h3 className="text-sm font-medium text-slate-900 mb-2">Queue Summary</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Total jobs</span>
              <span className="font-medium">{jobs.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Queued</span>
              <span className="font-medium text-amber-700">
                {jobs.filter((j) => j.status === 'Queued').length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Published</span>
              <span className="font-medium text-emerald-700">
                {jobs.filter((j) => j.status === 'Published').length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Failed</span>
              <span className="font-medium text-red-700">
                {jobs.filter((j) => j.status === 'Failed').length}
              </span>
            </div>
          </div>
        </div>

        <div className="card bg-brand-soft/30 border border-brand-line">
          <h3 className="text-xs font-semibold text-brand-deep mb-2 uppercase tracking-wider">
            How publishing works
          </h3>
          <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
            <li>Owner approves content → a publishing job is created.</li>
            <li>Job starts as 'Queued', waiting for a platform connector.</li>
            <li>Connector publishes and marks it 'Published' or 'Failed'.</li>
            <li>Idempotency keys prevent duplicate publishing.</li>
            <li>Failed jobs can be retried up to 5 times.</li>
            <li>Telegram and Meta connectors come in Milestone 6.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
