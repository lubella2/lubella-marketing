'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

export default function ContentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { profile, isInternal } = useAuth();
  const [post, setPost] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!params.id) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error: dbError } = await supabase
          .from('content_posts')
          .select(`
            *,
            content_assets (*)
          `)
          .eq('id', params.id)
          .single();

        if (dbError) throw dbError;
        setPost(data);
      } catch (err: any) {
        setError(err.message || 'Failed to load content');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [params.id]);

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Content Detail</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="card">
        <div className="h-48 flex items-center justify-center">
          <div className="h-3 w-32 animate-pulse rounded-full bg-brand-line" />
        </div>
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="card">
        <h1 className="section-title">Content Not Found</h1>
        <p className="text-sm text-red-600">{error || 'This content does not exist.'}</p>
        <button
          onClick={() => router.push('/content')}
          className="btn-primary mt-4"
        >
          Back to Content Studio
        </button>
      </div>
    );
  }

  const canEdit =
    post.status === 'Draft' ||
    post.status === 'Rejected' ||
    (profile?.role === 'OWNER' && post.status !== 'Published');

  const platformsLabel: Record<string, string> = {
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    instagram: 'Instagram',
    tiktok: 'TikTok',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="section-title">Content Detail</h1>
          <p className="text-sm text-slate-500">
            Version {post.version} • {post.target_platform}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => router.push('/content')}
            className="btn-outline text-sm"
          >
            Back to Studio
          </button>
          {canEdit && (
            <button
              onClick={() => {}}
              className="btn-primary text-sm"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Edit Content'}
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Title
                </label>
                <p className="text-sm text-slate-900 font-medium">{post.title}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Caption
                </label>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{post.caption}</p>
              </div>
              {post.hashtags && post.hashtags.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Hashtags
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {post.hashtags.map((h: string) => (
                      <span key={h} className="text-xs px-2 py-0.5 rounded border border-brand-line text-brand-deep bg-brand-soft">
                        #{h}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {post.product_ids && post.product_ids.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Products
                  </label>
                  <p className="text-sm text-slate-600">
                    {post.product_ids.join(', ')}
                  </p>
                </div>
              )}
              {post.campaign_objective && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Campaign Objective
                  </label>
                  <p className="text-sm text-slate-600">{post.campaign_objective}</p>
                </div>
              )}
              {post.suggested_time && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Suggested Publish Time
                  </label>
                  <p className="text-sm text-slate-600">
                    {new Date(post.suggested_time).toLocaleString()}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Platform
                </label>
                <span className="text-sm text-slate-900 font-medium">
                  {platformsLabel[post.target_platform] ?? post.target_platform}
                </span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Status
                </label>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded ${
                  post.status === 'Draft'
                    ? 'bg-slate-50 text-slate-600'
                    : post.status === 'Pending Approval'
                    ? 'bg-amber-50 text-amber-700'
                    : post.status === 'Approved'
                    ? 'bg-emerald-50 text-emerald-700'
                    : post.status === 'Rejected'
                    ? 'bg-red-50 text-red-700'
                    : post.status === 'Scheduled'
                    ? 'bg-blue-50 text-blue-700'
                    : post.status === 'Published'
                    ? 'bg-green-50 text-green-700'
                    : 'bg-brand-soft text-brand-deep'
                }`}>
                  {post.status}
                </span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Version
                </label>
                <p className="text-sm text-slate-600">{post.version}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Created
                </label>
                <p className="text-sm text-slate-600">
                  {new Date(post.created_at).toLocaleString()}
                </p>
              </div>
              {post.approved_at && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Approved
                  </label>
                  <p className="text-sm text-slate-600">
                    {new Date(post.approved_at).toLocaleString()}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 p-4 rounded-lg border border-brand-line bg-brand-soft/30">
              <h4 className="text-xs font-semibold text-brand-deep mb-2 uppercase tracking-wider">
                Images ({post.content_assets?.length ?? 0})
              </h4>
              <div className="flex flex-wrap gap-2">
                {(post.content_assets || []).map((asset: any) => (
                  <div key={asset.id} className="relative group">
                    <img
                      src={asset.url}
                      alt=""
                      className="w-20 h-20 rounded-md object-cover"
                    />
                  </div>
                ))}
                {(post.content_assets?.length ?? 0) === 0 && (
                  <p className="text-xs text-slate-400 text-center py-2">
                    No images attached
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {post.ai_metadata && (
        <div className="card">
          <h3 className="text-sm font-medium text-slate-900 mb-3">AI Generation Metadata</h3>
          <pre className="text-xs text-slate-500 bg-slate-50 p-3 rounded overflow-x-auto">
            {JSON.stringify(post.ai_metadata, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
