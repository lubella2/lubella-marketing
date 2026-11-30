'use client';

import { useAuth } from '@/lib/auth';

export default function AnalyticsPage() {
  const { isInternal } = useAuth();

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Marketing Analytics</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required to view analytics.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Marketing Analytics</h1>
        <p className="section-subtitle">
          Track posts published, reach, engagement, and campaign performance.
          Metrics collection comes in Milestone 8.
        </p>
      </div>

      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Coming Soon</h3>
        <p className="text-sm text-slate-500">
          Milestone 8 will add post metrics, campaign metrics, engagement
          tracking, and attributed revenue reporting.
        </p>
      </div>
    </div>
  );
}
