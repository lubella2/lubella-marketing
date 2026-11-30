'use client';

interface StatCardProps {
  title: string;
  value: string;
  trend?: string;
  variant?: 'default' | 'warning' | 'danger';
}

export function StatCard({ title, value, trend, variant = 'default' }: StatCardProps) {
  const trendColor =
    variant === 'danger'
      ? 'text-red-600'
      : variant === 'warning'
      ? 'text-amber-600'
      : 'text-emerald-600';

  return (
    <div className="stat-card">
      <p className="text-xs font-medium text-slate-500 mb-1">{title}</p>
      <div className="flex items-baseline gap-1">
        <span className="text-xl font-display font-bold text-slate-900">{value}</span>
        {trend && (
          <span className={`text-xs font-medium ${trendColor}`}>{trend}</span>
        )}
      </div>
    </div>
  );
}
