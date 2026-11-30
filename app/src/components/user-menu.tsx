'use client';

import { useAuth } from '@/lib/auth';

export function UserMenu({ profile, isOwner, isInternal }: { profile: any; isOwner: boolean; isInternal: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-slate-600">{profile.full_name}</span>
      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-brand-line bg-brand-soft text-brand-deep">
        {isOwner ? 'Owner' : isInternal ? 'Staff' : 'User'}
      </span>
    </div>
  );
}
