'use client';

import { useAuth } from '@/lib/auth';

export default function CalendarPage() {
  const { isInternal } = useAuth();

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Content Calendar</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required to view the content calendar.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Content Calendar</h1>
        <p className="section-subtitle">
          View scheduled and published posts across all platforms.
          Calendar view comes in Milestone 5.
        </p>
      </div>

      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Coming Soon</h3>
        <p className="text-sm text-slate-500">
          Milestone 5 will add the publishing queue, scheduled posts, and
          calendar visualization.
        </p>
      </div>
    </div>
  );
}
