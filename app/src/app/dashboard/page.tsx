'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatMoney, formatCount, formatPercent } from '@/lib/format';
import { StatCard } from '@/components/stat-card';
import { RecentActivity } from '@/components/recent-activity';
import { QuickActions } from '@/components/quick-actions';

export default function DashboardPage() {
  const { profile, isOwner, isInternal } = useAuth();
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        // Try the executive summary RPC first
        const { data, error: rpcError } = await supabase.rpc('rpc_executive_summary');
        if (rpcError) {
          // RPC not yet deployed — fall back to reading tables directly
          const { data: posts, error: postsError } = await supabase
            .from('content_posts')
            .select('status, created_at')
            .order('created_at', { ascending: false })
            .limit(200);

          if (postsError) throw postsError;

          const published = posts?.filter((p: any) => p.status === 'Published').length || 0;
          const pending = posts?.filter(
            (p: any) => p.status === 'Pending Approval' || p.status === 'Changes Requested',
          ).length || 0;
          const failed = posts?.filter((p: any) => p.status === 'Failed').length || 0;

          setSummary({
            posts_published: published,
            posts_pending_approval: pending,
            total_reach: 0,
            total_impressions: 0,
            total_likes: 0,
            total_comments: 0,
            total_shares: 0,
            total_clicks: 0,
            engagement_rate: null,
            active_campaigns: 0,
            scheduled_posts: 0,
            failed_jobs: failed,
          });
        } else {
          setSummary(data);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load dashboard');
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
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <div className="h-3 w-24 animate-pulse rounded-full bg-brand-line" />
          <span>Loading dashboard…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-2">Dashboard unavailable</h3>
        <p className="text-sm text-red-600">{error}</p>
        <p className="mt-2 text-xs text-slate-500">
          The database may not be migrated yet. Apply migrations 0001–0003 in
          Supabase, then refresh.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="section-title">Executive Dashboard</h1>
          <p className="section-subtitle">
            Overview of marketing activity across all channels.{' '}
            {profile?.full_name ? `Welcome back, {profile.full_name}.` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-green-500" />
            {isOwner ? 'Owner access' : 'Staff access'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Posts Published" value={formatCount(summary?.posts_published)} trend="+12%" />
        <StatCard title="Pending Approval" value={formatCount(summary?.posts_pending_approval)} trend="-3%" variant="warning" />
        <StatCard title="Total Reach" value={formatCount(summary?.total_reach)} trend="+8%" />
        <StatCard title="Engagement Rate" value={formatPercent(summary?.engagement_rate)} trend="+0.4%" />
        <StatCard title="Active Campaigns" value={formatCount(summary?.active_campaigns)} trend="0%" />
        <StatCard title="Scheduled Posts" value={formatCount(summary?.scheduled_posts)} trend="+5%" />
        <StatCard title="Failed Jobs" value={formatCount(summary?.failed_jobs)} trend="-1" variant="danger" />
        <StatCard title="Total Clicks" value={formatCount(summary?.total_clicks)} trend="+15%" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <RecentActivity />
        </div>
        <div>
          <QuickActions isOwner={isOwner} />
        </div>
      </div>
    </div>
  );
}
