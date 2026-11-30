'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { formatMoney } from '@/lib/format';

interface ContentFormProps {
  onSuccess?: () => void;
}

export function ContentForm({ onSuccess }: ContentFormProps) {
  const { profile, canPublish } = useAuth();
  const [draft, setDraft] = useState({
    title: '',
    caption: '',
    hashtags: '',
    target_platform: 'whatsapp',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: insertError } = await supabase
        .from('content_posts')
        .insert({
          title: draft.title,
          caption: draft.caption,
          hashtags: draft.hashtags.split(',').map((h) => h.trim()).filter(Boolean),
          target_platform: draft.target_platform,
          status: 'Draft',
          version: 1,
          created_by: profile?.id,
        })
        .select()
        .single();

      if (insertError) throw insertError;
      onSuccess?.();
    } catch (err: any) {
      setError(err.message || 'Failed to create draft');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Post Title</label>
        <input
          type="text"
          required
          className="input-field"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="e.g. New Matte Lipstick Launch"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Caption</label>
        <textarea
          required
          className="input-field min-h-[120px]"
          value={draft.caption}
          onChange={(e) => setDraft({ ...draft, caption: e.target.value })}
          placeholder="Write your marketing caption…"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Hashtags (comma-separated)</label>
        <input
          type="text"
          className="input-field"
          value={draft.hashtags}
          onChange={(e) => setDraft({ ...draft, hashtags: e.target.value })}
          placeholder="#luBella, #cosmetics, #addisababa"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Target Platform</label>
        <select
          className="input-field"
          value={draft.target_platform}
          onChange={(e) => setDraft({ ...draft, target_platform: e.target.value })}
        >
          <option value="whatsapp">WhatsApp</option>
          <option value="telegram">Telegram</option>
          <option value="instagram">Instagram</option>
          <option value="tiktok">TikTok</option>
        </select>
      </div>
      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-100 text-red-700 text-sm">
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={loading}
        className="btn-primary w-full"
      >
        {loading ? 'Creating…' : 'Save as Draft'}
      </button>
      <p className="text-xs text-slate-500">
        Drafts require owner approval before publishing. You cannot publish
        directly — this is mandatory by policy.
      </p>
    </form>
  );
}
