'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

interface ConversationRow {
  id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  external_user_id: string;
  external_user_name: string | null;
  external_user_handle: string | null;
  status: 'active' | 'archived' | 'blocked';
  assigned_to: string | null;
  unread_count: number;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

const PLATFORM_LABEL: Record<string, string> = {
  telegram: 'Telegram',
  facebook: 'Facebook',
  instagram: 'Instagram',
};

const PLATFORM_COLOR: Record<string, string> = {
  telegram: 'bg-blue-50 text-blue-700',
  facebook: 'bg-indigo-50 text-indigo-700',
  instagram: 'bg-purple-50 text-purple-700',
};

export default function InboxPage() {
  const { isOwner, isInternal } = useAuth();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!isOwner && !isInternal) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('conversations')
          .select('*')
          .order('last_message_at', { ascending: false });

        if (error) throw error;
        setConversations(data || []);
      } catch {
        setConversations([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (isOwner || isInternal) load();
    return () => { cancelled = true; };
  }, [isOwner, isInternal, refresh]);

  const unreadTotal = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  if (!isOwner && !isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Client Inbox</h1>
        <p className="text-sm text-slate-500">
          Staff or owner access required to view client conversations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="section-title">Client Inbox</h1>
          <p className="text-sm text-slate-500">
            Conversations from Telegram, Facebook Pages, and Instagram DM.
          </p>
        </div>
        {unreadTotal > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500"></span>
            </span>
            {unreadTotal} unread
          </span>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setRefresh((r) => r + 1)}
          className="btn-outline text-xs"
        >
          Refresh
        </button>
        {unreadTotal > 0 && (
          <button
            onClick={() => {
              // Mark all read — handled per-conversation in detail view
            }}
            className="btn-outline text-xs"
            disabled
          >
            Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="card p-8 text-center text-slate-400">Loading conversations…</div>
      ) : conversations.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-slate-500">No conversations yet.</p>
          <p className="text-xs text-slate-400 mt-2">
            Connect a Telegram bot or Facebook/Instagram account on the Social Accounts page,
            then clients can message you and conversations will appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {conversations.map((c) => (
            <Link
              key={c.id}
              href={`/inbox/${c.id}`}
              className={`
                card flex items-center justify-between group hover:border-brand-line cursor-pointer
                ${(c.unread_count || 0) > 0 ? 'border-brand-line bg-brand-50' : 'border-border'}
              `}
            >
              <div className="flex items-center gap-3">
                <div className={`rounded-full p-1.5 ${PLATFORM_COLOR[c.platform]}`}>
                  {c.platform === 'telegram' ? '💬' : c.platform === 'facebook' ? '📘' : '📷'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">
                    {c.external_user_name || c.external_user_handle || 'Unknown contact'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {PLATFORM_LABEL[c.platform]} • {c.external_user_id}
                  </p>
                </div>
                {(c.unread_count || 0) > 0 && (
                  <span className="text-xs font-semibold bg-brand-deep text-white px-2 py-0.5 rounded">
                    {c.unread_count}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                {c.last_message_at ? (
                  <time>{new Date(c.last_message_at).toLocaleString()}</time>
                ) : (
                  '—'
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
