'use client';

import Link from 'next/link';

interface NavLinkProps {
  href: string;
  label: string;
  active: boolean;
  block?: boolean;
}

export function NavLink({ href, label, active, block }: NavLinkProps) {
  return (
    <Link
      href={href}
      className={`
        px-3 py-1.5 rounded-md text-xs font-medium transition
        ${active
          ? 'bg-brand-soft text-brand-deep'
          : 'text-slate-600 hover:bg-brand-blush hover:text-brand-deep'
        } ${block ? 'w-full text-left' : ''}
      `}
    >
      {label}
    </Link>
  );
}
