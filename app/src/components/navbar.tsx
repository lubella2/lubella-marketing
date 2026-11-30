'use client';

import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useEffect, useState } from 'react';
import { Logo } from './logo';
import { UserMenu } from './user-menu';
import { NavLink } from './nav-link';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/campaigns', label: 'Campaigns' },
  { href: '/content', label: 'Content Studio' },
  { href: '/calendar', label: 'Content Calendar' },
  { href: '/approvals', label: 'Approval Center' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/products', label: 'Product Intelligence' },
  { href: '/sync', label: 'Data Sync' },
  { href: '/ai', label: 'AI Assistant' },
  { href: '/publishing', label: 'Publishing Queue' },
  { href: '/social', label: 'Social Accounts' },
  { href: '/inbox', label: 'Client Inbox' },
  { href: '/jobs', label: 'Job Processor' },
  { href: '/settings', label: 'Settings' },
];

export function Navbar() {
  const { signOut, isOwner, isInternal, loading, profile } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    // If we're on a page but not yet loaded, this is fine — show loading state.
  }, []);

  if (loading) {
    return (
      <nav className="border-b border-brand-line bg-white px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="animate-pulse h-8 w-32 bg-brand-soft rounded" />
          <div className="animate-pulse h-8 w-20 bg-brand-soft rounded" />
        </div>
      </nav>
    );
  }

  if (!profile) {
    return (
      <nav className="border-b border-brand-line bg-white px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Logo />
          <div className="flex items-center gap-2">
            <button
              onClick={() => signOut()}
              className="btn-primary"
            >
              Sign in
            </button>
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav className="border-b border-brand-line bg-white sticky top-0 z-20 px-4 py-3">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
        <Logo />
        <div className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.href} {...item} active={pathname === item.href} />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => signOut()}
            className="text-xs font-semibold text-slate-600 hover:text-brand-deep transition"
          >
            Sign out
          </button>
          <UserMenu profile={profile} isOwner={isOwner} isInternal={isInternal} />
        </div>
      </div>
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="md:hidden text-brand-deep font-semibold"
        aria-label="Toggle menu"
      >
        {mobileOpen ? 'Close' : 'Menu'}
      </button>
      {mobileOpen && (
        <div className="md:hidden mt-3 space-y-2 border-t border-brand-line pt-3">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.href} {...item} active={pathname === item.href} block />
          ))}
          <button
            onClick={() => signOut()}
            className="w-full text-left py-2 text-xs font-semibold text-slate-600 hover:text-brand-deep"
          >
            Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
