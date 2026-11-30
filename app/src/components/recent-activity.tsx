'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';

export function RecentActivity() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('audit_logs')
          .select('action, entity_type, actor_email, created_at')
          .order('created_at', { ascending: false })
          .limit(10);

        if (error) throw error;
        setLogs(data || []);
      } catch {
        setLogs([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Recent Activity</h3>
        <div className="h-24 flex items-center justify-center">
          <div className="h-3 w-full animate-pulse rounded-full bg-brand-line" />
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 className="text-sm font-medium text-slate-900 mb-3">Recent Activity</h3>
      {logs.length === 0 ? (
        <p className="text-sm text-slate-500">No activity yet.</p>
      ) : (
        <ul className="space-y-3">
          {logs.map((log) => (
            <li key={log.created_at} className="flex items-start gap-3">
              <div className="w-2 h-2 rounded-full bg-brand-deep mt-1.5 shrink-0" />
              <div className="text-sm">
                <p className="text-slate-900">
                  {log.actor_email || 'System'} {log.action}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {log.entity_type} • {formatDateTime(log.created_at)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
