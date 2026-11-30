'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

interface ProductOption {
  product_id: string;
  product_code: string;
  name: string;
  category: string | null;
  selling_price: number;
  status: string;
  image_url: string | null;
}

export default function ContentStudioPage() {
  const { profile, isInternal, canPublish } = useAuth();
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [draft, setDraft] = useState({
    title: '',
    caption: '',
    hashtags: '',
    target_platform: 'whatsapp' as const,
    suggested_time: '',
    campaign_objective: '',
    image_urls: [] as string[],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | null }>({ text: '', type: null });
  const [preview, setPreview] = useState<string | null>(null);
  const [myPosts, setMyPosts] = useState<any[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isInternal) return;
    let cancelled = false;
    async function load() {
      try {
        const [pRes, postsRes] = await Promise.all([
          supabase.from('product_cache').select('*').order('name', { ascending: true }).limit(100),
          supabase.from('content_posts').select('*').eq('created_by', profile?.id).order('created_at', { ascending: false }).limit(20),
        ]);
        if (!pRes.error) setProducts(pRes.data || []);
        if (!postsRes.error) setMyPosts(postsRes.data || []);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [isInternal, profile?.id]);

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">Content Studio</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required to create content.
        </p>
      </div>
    );
  }

  const platforms = [
    { id: 'whatsapp', label: 'WhatsApp', icon: '💬' },
    { id: 'telegram', label: 'Telegram', icon: '📩' },
    { id: 'instagram', label: 'Instagram', icon: '📸' },
    { id: 'tiktok', label: 'TikTok', icon: '🎵' },
  ];

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      setSaving(true);
      const res = await fetch('/api/content/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      setDraft({ ...draft, image_urls: [...draft.image_urls, data.url] });
      setMessage({ text: 'Image uploaded.', type: 'success' });
    } catch (err: any) {
      setMessage({ text: err.message || 'Upload failed.', type: 'error' });
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const removeImage = (url: string) => {
    setDraft({ ...draft, image_urls: draft.image_urls.filter((u) => u !== url) });
  };

  const generatePreview = useCallback(() => {
    const p = platforms.find((pl) => pl.id === draft.target_platform);
    const productsText = selectedProducts.length
      ? `\n\nProducts: ${selectedProducts.join(', ')}`
      : '';
    const priceText = products
      .filter((p) => selectedProducts.includes(p.product_id))
      .map((p) => `• ${p.name} — ${formatMoney(p.selling_price)}`)
      .join('\n');

    setPreview(`---
Platform: ${p?.label ?? draft.target_platform}
${draft.title}
${draft.caption}
${priceText}
${productsText}
${draft.hashtags.split(',').map((h) => h.trim()).filter(Boolean).map((h) => `#${h}`).join(' ')}
${draft.suggested_time ? `Scheduled: ${draft.suggested_time}` : ''}
---`);
  }, [draft, selectedProducts, products, platforms]);

  useEffect(() => {
    generatePreview();
  }, [draft, selectedProducts, products, generatePreview]);

  const handleSave = async () => {
    if (!draft.title.trim() || !draft.caption.trim()) {
      setMessage({ text: 'Title and caption are required.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/content/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draft.title,
          caption: draft.caption,
          hashtags: draft.hashtags.split(',').map((h) => h.trim()).filter(Boolean),
          product_ids: selectedProducts,
          image_urls: draft.image_urls,
          target_platform: draft.target_platform,
          suggested_time: draft.suggested_time || null,
          campaign_objective: draft.campaign_objective || null,
          submit_for_approval: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');

      setMessage({ text: data.message, type: 'success' });
      // Refresh posts
      const { data: posts } = await supabase
        .from('content_posts')
        .select('*')
        .eq('created_by', profile?.id)
        .order('created_at', { ascending: false })
        .limit(20);
      setMyPosts(posts || []);
    } catch (err: any) {
      setMessage({ text: err.message || 'Save failed.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!draft.title.trim() || !draft.caption.trim()) {
      setMessage({ text: 'Title and caption are required.', type: 'error' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/content/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draft.title,
          caption: draft.caption,
          hashtags: draft.hashtags.split(',').map((h) => h.trim()).filter(Boolean),
          product_ids: selectedProducts,
          image_urls: draft.image_urls,
          target_platform: draft.target_platform,
          suggested_time: draft.suggested_time || null,
          campaign_objective: draft.campaign_objective || null,
          submit_for_approval: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submit failed');

      setMessage({ text: data.message, type: 'success' });
      // Reset draft
      setDraft({ title: '', caption: '', hashtags: '', target_platform: 'whatsapp', suggested_time: '', campaign_objective: '', image_urls: [] });
      setSelectedProducts([]);
      // Refresh posts
      const { data: posts } = await supabase
        .from('content_posts')
        .select('*')
        .eq('created_by', profile?.id)
        .order('created_at', { ascending: false })
        .limit(20);
      setMyPosts(posts || []);
    } catch (err: any) {
      setMessage({ text: err.message || 'Submit failed.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="section-title">Content Studio</h1>
          <p className="section-subtitle">
            Create marketing content with real products from your synced
            catalog. All content requires owner approval before publishing.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-outline text-sm"
          >
            {saving ? 'Saving…' : 'Save Draft'}
          </button>
          <button
            onClick={handleSubmitForApproval}
            disabled={saving}
            className="btn-primary text-sm"
          >
            {saving ? 'Submitting…' : 'Submit for Approval'}
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`p-3 rounded-md ${
          message.type === 'success'
            ? 'bg-emerald-50 border border-emerald-100 text-emerald-700'
            : 'bg-red-50 border border-red-100 text-red-700'
        }`}>
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: creation form */}
        <div className="lg:col-span-2 space-y-4">
          <div className="card">
            <h3 className="text-sm font-medium text-slate-900 mb-4">New Content</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Title
                </label>
                <input
                  className="input-field"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="e.g. New Matte Lipstick Launch"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Caption
                </label>
                <textarea
                  className="input-field min-h-[140px]"
                  value={draft.caption}
                  onChange={(e) => setDraft({ ...draft, caption: e.target.value })}
                  placeholder="Write your marketing caption…"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Hashtags (comma-separated)
                </label>
                <input
                  className="input-field"
                  value={draft.hashtags}
                  onChange={(e) => setDraft({ ...draft, hashtags: e.target.value })}
                  placeholder="#luBella, #cosmetics, #addisababa"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Target Platform
                  </label>
                  <select
                    className="input-field"
                    value={draft.target_platform}
                    onChange={(e) =>
                      setDraft({ ...draft, target_platform: e.target.value as any })
                    }
                  >
                    {platforms.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.icon} {pl.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Campaign Objective
                  </label>
                  <input
                    className="input-field"
                    value={draft.campaign_objective}
                    onChange={(e) => setDraft({ ...draft, campaign_objective: e.target.value })}
                    placeholder="e.g. Product launch"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Suggested Publish Time (optional)
                </label>
                <input
                  type="datetime-local"
                  className="input-field"
                  value={draft.suggested_time}
                  onChange={(e) => setDraft({ ...draft, suggested_time: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Select Products (from synced catalog)
                </label>
                <div className="max-h-48 overflow-y-auto border border-brand-line rounded-md p-2 space-y-1">
                  {products.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-2">
                      No products synced. Run Data Sync first.
                    </p>
                  ) : (
                    products.map((p) => {
                      const isSelected = selectedProducts.includes(p.product_id);
                      return (
                        <label
                          key={p.product_id}
                          className={`flex items-center gap-2 p-1.5 rounded-md cursor-pointer transition ${
                            isSelected
                              ? 'bg-brand-soft border border-brand-deep'
                              : 'border border-transparent hover:bg-brand-blush'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              if (isSelected) {
                                setSelectedProducts(selectedProducts.filter((id) => id !== p.product_id));
                              } else {
                                setSelectedProducts([...selectedProducts, p.product_id]);
                              }
                            }}
                            className="w-4 h-4 text-brand-deep"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-slate-900 truncate">{p.name}</p>
                            <p className="text-xs text-slate-500 truncate">
                              {p.product_code} • {formatMoney(p.selling_price)} • {p.status}
                            </p>
                          </div>
                          {p.image_url && (
                            <img
                              src={p.image_url}
                              alt=""
                              className="w-8 h-8 rounded-md object-cover"
                            />
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {selectedProducts.length} product(s) selected
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Attach Images
                </label>
                <div className="flex gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="block w-full text-sm text-slate-500
                      file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0
                      file:text-sm file:font-semibold file:bg-brand-soft file:text-brand-deep
                      hover:file:bg-brand-deep/20"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-outline text-xs px-3"
                    disabled={saving}
                  >
                    Choose
                  </button>
                </div>
                <div className="flex gap-2 mt-2">
                  {draft.image_urls.map((url, i) => (
                    <div key={i} className="relative group">
                      <img src={url} alt="" className="w-16 h-16 rounded-md object-cover" />
                      <button
                        onClick={() => removeImage(url)}
                        className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full p-1 hover:bg-red-600 opacity-0 group-hover:opacity-100"
                        aria-label="Remove image"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: preview */}
        <div className="space-y-4">
          <div className="card h-full">
            <h3 className="text-sm font-medium text-slate-900 mb-3">Platform Preview</h3>
            <div className="h-80 rounded-lg border border-brand-line bg-white p-4 overflow-y-auto">
              {preview ? (
                <pre className="text-sm text-slate-600 whitespace-pre-wrap font-mono">{preview}</pre>
              ) : (
                <p className="text-sm text-slate-400 text-center py-10">
                  Preview appears here as you write.
                </p>
              )}
            </div>
          </div>

          <div className="card">
            <h3 className="text-sm font-medium text-slate-900 mb-3">Your Recent Content</h3>
            {myPosts.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">
                No content yet. Create your first post above.
              </p>
            ) : (
              <div className="space-y-3">
                {myPosts.map((post) => (
                  <div key={post.id} className="p-3 border border-brand-line rounded-lg">
                    <div className="flex justify-between items-start mb-1">
                      <h4 className="text-sm font-semibold text-slate-900 truncate">
                        {post.title}
                      </h4>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${
                        post.status === 'Draft'
                          ? 'bg-slate-50 text-slate-600'
                          : post.status === 'Pending Approval'
                          ? 'bg-amber-50 text-amber-700'
                          : post.status === 'Approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : post.status === 'Rejected'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-brand-soft text-brand-deep'
                      }`}>
                        {post.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 mb-2">
                      {post.caption}
                    </p>
                    <div className="flex gap-1">
                      <span className="text-xs text-slate-400">
                        {post.target_platform} • v{post.version}
                      </span>
                      {post.image_urls?.length && (
                        <span className="text-xs text-slate-400">
                          {post.image_urls.length} image(s)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card bg-brand-soft/30 border border-brand-line">
            <h3 className="text-xs font-semibold text-brand-deep mb-2 uppercase tracking-wider">
              How it works
            </h3>
            <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
              <li>Draft content with real products from your catalog</li>
              <li>Attach images and preview by platform</li>
              <li>Save as draft or submit for owner approval</li>
              <li>Owner reviews in the Approval Center before publishing</li>
              <li>Editing approved content creates a new version and invalidates the prior approval</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
