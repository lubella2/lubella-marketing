'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth';

interface QuickActionsProps {
  isOwner: boolean;
}

export function QuickActions({ isOwner }: QuickActionsProps) {
  const actions = [
    {
      label: 'Create Campaign',
      href: '/campaigns/new',
      icon: '📣',
      ownerOnly: true,
    },
    {
      label: 'Draft Content',
      href: '/content/new',
      icon: '✍️',
      ownerOnly: false,
    },
    {
      label: 'Review Approvals',
      href: '/approvals',
      icon: '✅',
      ownerOnly: true,
    },
    {
      label: 'View Analytics',
      href: '/analytics',
      icon: '📊',
      ownerOnly: false,
    },
  ];

  return (
    <div className="card">
      <h3 className="text-sm font-medium text-slate-900 mb-3">Quick Actions</h3>
      <div className="space-y-2">
        {actions
          .filter((a) => !a.ownerOnly || isOwner)
          .map((a) => (
            <Link
              key={a.label}
              href={a.href}
              className="flex items-center gap-3 px-3 py-2 rounded-md border border-brand-line bg-white text-sm text-slate-700 hover:bg-brand-blush hover:text-brand-deep transition block"
            >
              <span>{a.icon}</span>
              <span>{a.label}</span>
            </Link>
          ))}
      </div>
    </div>
  );
}
