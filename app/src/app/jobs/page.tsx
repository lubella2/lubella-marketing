'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

interface PublishingJob {
  id: string;
  content_post_id: string;
  platform: string;
  status: 'Queued' | 'Publishing' | 'Published' | 'Failed';
  external_post_id: string | null;
  error_message: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  retry_count: number;
  created_at: string;
  updated_at: string;
  content_posts?: {
    id: string;
    title: string;
    target_platform: string;
    status: string;
    version: number;
    created_at: string;
  } | null;
}

const STATUS_COLOR: Record<string, string> = {
  Queued: 'bg-amber-50 text-amber-700 border-amber-100',
  Publishing: 'bg-blue-50 text-blue-700 border-blue-100',
  Published: 'bg-green-50 text-green-700 border-green-100',
  Failed: 'bg-red-50 text-red-700 border-red-100',
};

export default function JobsPage() {
  const { isOwner } = useAuth();
  const [jobs, setJobs] = useState<PublishingJob[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (!isOwner) return;
    loadJobs();
    loadStats();
  }, [isOwner]);

  async function loadJobs() {
    try {
      const { data, error } = await supabase
        .from('publishing_jobs')
        .select(`
          *,
          content_posts (
            id, title, target_platform, status, version, created_at
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setJobs((data || []) as PublishingJob[]);
    } catch {
      setJobs([]);
    } finally {
      setLoading(false);
    }
  }

  async function loadStats() {
    try {
      const res = await fetch('/api/jobs/stats');
      if (res.ok) {
        setStats(await res.json());
      }
    } catch {
      // stats are optional
    }
  }

  async function processJobs() {
    try {
      const res = await fetch('/api/jobs/process', { method: 'POST' });
      if (!res.ok) throw new Error('Processing failed');
      const result = await res.json();
      setMessage({
        text: `Processed ${result.processed} jobs: ${result.published} published, ${result.failed} failed`,
        type: result.failed > 0 ? 'error' : 'success',
      });
      loadJobs();
      loadStats();
    } catch (err: any) {
      setMessage({ text: err?.message || 'Job processing failed', type: 'error' });
    }
  }

  async function retryFailed() {
    try {
      const res = await fetch('/api/jobs/retry', { method: 'POST' });
      if (!res.ok) throw new Error('Retry failed');
      const result = await res.json();
      setMessage({
        text: `Retried ${result.retried} failed jobs`,
        type: 'success',
      });
      loadJobs();
      loadStats();
    } catch (err: any) {
      setMessage({ text: err?.message || 'Job retry failed', type: 'error' });
    }
  }

  if (!isOwner) {
    return (
      <div className="card p-8">
        <h1 className="section-title">Publishing Jobs</h1>
        <p className="text-sm text-slate-500">Owner access required.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="section-title">Publishing Jobs</h1>
          <p className="text-sm text-slate-500">
            Background job processing for approved content. Jobs move from{' '}
            <span className="text-amber-600">Queued</span> →{' '}
            <span className="text-blue-600">Publishing</span> →{' '}
            <span className="text-green-600">Published</span> or{' '}
            <span className="text-red-600">Failed</span>.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={processJobs} disabled={loading} className="btn-primary text-sm">
            Process Jobs Now
          </button>
          <button onClick={retryFailed} disabled={loading} className="btn-outline text-sm">
            Retry Failed
          </button>
        </div>
      </div>

      {message && (
        <div className={`rounded-lg p-3 text-xs ${
          message.type === 'success'
            ? 'bg-green-50 text-green-700 border border-green-100'
            : 'bg-red-50 text-red-700 border border-red-100'
        }`}>
          {message.text}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Queued
            </div>
            <div className="text-2xl font-bold text-amber-700">{stats.queued}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Publishing
            </div>
            <div className="text-2xl font-bold text-blue-700">{stats.publishing}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Published
            </div>
            <div className="text-2xl font-bold text-green-700">{stats.published}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Failed
            </div>
            <div className="text-2xl font-bold text-red-700">{stats.failed}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Total Attempts
            </div>
            <div className="text-2xl font-bold text-slate-700">{stats.totalAttempts}</div>
          </div>
          <div className="card p-4">
            <div className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Recent Failures (24h)
            </div>
            <div className="text-2xl font-bold text-red-700">{stats.recentFailures}</div>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-slate-50">
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Post Title
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Platform
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Status
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Version
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Created
              </th>
              <th className="px-4 py-3 text-xs font-semibold text-slate-500">
                Error
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td className="px-4 py-8 text-center text-slate-400" colSpan={6}>
                  Loading jobs…
                </td>
              </tr>
            ) : jobs.length === 0 ? (
              <tr>
                <td className="px-4 py-8 text-center text-slate-400" colSpan={6}>
                  No publishing jobs yet. Approve content in the Approval Center
                  to create jobs.
                </td>
              </tr>
            ) : (
              jobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-sm">
                    {job.content_posts?.title || 'Untitled'}
                  </td>
                  <td className="px-4 py-3 text-sm capitalize">
                    {job.platform}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${STATUS_COLOR[job.status]}`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">
                    v{job.content_posts?.version ?? 1}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-500">
                    {job.created_at ? new Date(job.created_at).toLocaleString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-sm text-red-600">
                    {job.error_message || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="card p-4 border-border">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          How it works
        </h3>
        <ul className="text-sm text-slate-600 space-y-2 list-disc list-inside">
          <li>
            Jobs are created automatically when content is <strong>Approved</strong>
            in the Approval Center.
          </li>
          <li>
            Click <strong>Process Jobs Now</strong> to run the job processor
            immediately.
          </li>
          <li>
            For automatic processing, set up a cron trigger to call{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              POST /api/jobs/process
            </code>{' '}
            with header{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
              X-Cron-Secret: &lt;CRON_SECRET&gt;
            </code>
            .
          </li>
          <li>
            Each job has an <strong>idempotency key</strong> to prevent duplicate
            publishing.
          </li>
          <li>
            Failed jobs are retried up to 3 times with exponential backoff.
          </li>
          <li>
            No paid automation platform required — any HTTP scheduler works.
          </li>
        </ul>
      </div>
    </div>
  );
}
