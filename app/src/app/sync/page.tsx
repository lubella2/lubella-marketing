'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export default function SyncPage() {
  const { isOwner } = useAuth();
  const [syncRuns, setSyncRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<'success' | 'error'>('success');

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('sync_runs')
          .select('*')
          .order('started_at', { ascending: false })
          .limit(20);

        if (error) throw error;
        setSyncRuns(data || []);
      } catch {
        setSyncRuns([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [isOwner]);

  const handleSync = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setMessageType('error');
        setMessage(data.error || 'Sync failed');
      } else {
        setMessageType('success');
        setMessage(data.message || 'Sync complete');
      }
      // Refresh the list
      const { data: runs } = await supabase
        .from('sync_runs')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(20);
      setSyncRuns(runs || []);
    } catch (err: any) {
      setMessageType('error');
      setMessage(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="card">
        <h1 className="section-title">Data Sync</h1>
        <p className="text-sm text-slate-500">
          Owner access required to run data synchronization.
        </p>
      </div>
    );
  }

  const lastRun = syncRuns[0];
  const lastStatus = lastRun
    ? lastRun.status === 'SUCCESS'
      ? 'bg-emerald-50 text-emerald-700'
      : lastRun.status === 'FAILED'
      ? 'bg-red-50 text-red-700'
      : 'bg-amber-50 text-amber-700'
    : 'bg-slate-100 text-slate-600';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Data Sync</h1>
        <p className="section-subtitle">
          Synchronize products from the LuBella management app. This is
          read-only — the marketing app never writes to the management
          database.
        </p>
      </div>

      <div className="card">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-slate-900 mb-1">
              Last sync status
            </h3>
            <p className="text-xs text-slate-500">
              {lastRun
                ? `${lastRun.source} • ${new Date(lastRun.started_at).toLocaleString()}`
                : 'Never synced'}
            </p>
          </div>
          <div className={`px-3 py-1 rounded-md text-xs font-semibold ${lastStatus}`}>
            {lastRun ? lastRun.status : 'Never'}
          </div>
          <button
            onClick={handleSync}
            disabled={syncing}
            className="btn-primary"
          >
            {syncing ? 'Syncing…' : 'Sync Now'}
          </button>
        </div>
      </div>

      {message && (
        <div className={`p-3 rounded-md ${
          messageType === 'success'
            ? 'bg-emerald-50 border border-emerald-100 text-emerald-700'
            : 'bg-red-50 border border-red-100 text-red-700'
        }`}>
          {message}
        </div>
      )}

      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Sync History</h3>
        {syncRuns.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">
            No sync runs yet.
          </p>
        ) : (
          <div className="space-y-2">
            {syncRuns.map((run) => (
              <div
                key={run.id}
                className="flex items-center justify-between p-3 border border-brand-line rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full shrink-0">
                    {run.status === 'SUCCESS' ? (
                      <span className="bg-emerald-500" />
                    ) : run.status === 'FAILED' ? (
                      <span className="bg-red-500" />
                    ) : (
                      <span className="bg-amber-500" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm text-slate-900">{run.source}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(run.started_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-semibold ${
                    run.status === 'SUCCESS'
                      ? 'text-emerald-700'
                      : run.status === 'FAILED'
                      ? 'text-red-700'
                      : 'text-amber-700'
                  }`}>
                    {run.status}
                  </p>
                  {run.row_count !== null && run.row_count !== undefined && (
                    <p className="text-xs text-slate-500">
                      {run.row_count} products
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Configuration</h3>
        <div className="space-y-2 text-xs text-slate-500">
          <p>
            Management app:{" "}
            {process.env.NEXT_PUBLIC_MANAGEMENT_APP_URL || 'Not configured'}
          </p>
          <p>
            Sync source: Read-only public catalog RPC from management app
          </p>
          <p>
            Direction: Management app → Marketing app (never reverse)
          </p>
        </div>
      </div>
    </div>
  );
}
