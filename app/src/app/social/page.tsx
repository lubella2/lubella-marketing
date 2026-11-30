'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

interface SocialAccountRow {
  id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  account_id: string;
  account_name: string;
  account_handle: string | null;
  is_connected: boolean;
  connection_status: 'connected' | 'disconnected' | 'error';
  last_error: string | null;
  connected_at: string | null;
  updated_at: string;
}

export default function SocialPage() {
  const { isOwner } = useAuth();
  const [accounts, setAccounts] = useState<SocialAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | null }>({ text: '', type: null });

  // Local form state for connecting
  const [connectForm, setConnectForm] = useState({
    platform: 'telegram' as 'telegram' | 'facebook' | 'instagram' | 'tiktok',
    botToken: '',
    chatId: '',
    pageAccessToken: '',
    pageId: '',
    pageName: '',
    igAccessToken: '',
    igUserId: '',
    igUsername: '',
    tiktokClientKey: '',
    tiktokClientSecret: '',
    tiktokCode: '',
    tiktokRedirectUri: '',
    tiktokAccessToken: '',
    tiktokRefreshToken: '',
    tiktokOpenId: '',
  });

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('social_accounts')
          .select('*')
          .order('platform', { ascending: true });

        if (error) throw error;
        setAccounts(data || []);
      } catch {
        setAccounts([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (isOwner) load();
    return () => { cancelled = true; };
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="card">
        <h1 className="section-title">Social Media Accounts</h1>
        <p className="text-sm text-slate-500">
          Owner access required to connect social media accounts.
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

  const connectedAccounts = accounts.filter((a) => a.is_connected);
  const disconnectedAccounts = accounts.filter((a) => !a.is_connected);

  const platformLabel: Record<string, string> = {
    telegram: 'Telegram',
    facebook: 'Facebook Page',
    instagram: 'Instagram',
    tiktok: 'TikTok',
  };

  const handleConnect = async () => {
    setConnecting(connectForm.platform);
    setMessage({ text: '', type: null });

    try {
      const res = await fetch('/api/social/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: connectForm.platform,
          botToken: connectForm.botToken || null,
          chatId: connectForm.chatId || null,
          pageAccessToken: connectForm.pageAccessToken || null,
          pageId: connectForm.pageId || null,
          pageName: connectForm.pageName || null,
          igAccessToken: connectForm.igAccessToken || null,
          igUserId: connectForm.igUserId || null,
          igUsername: connectForm.igUsername || null,
          tiktokClientKey: connectForm.tiktokClientKey || null,
          tiktokClientSecret: connectForm.tiktokClientSecret || null,
          tiktokCode: connectForm.tiktokCode || null,
          tiktokRedirectUri: connectForm.tiktokRedirectUri || null,
          tiktokAccessToken: connectForm.tiktokAccessToken || null,
          tiktokRefreshToken: connectForm.tiktokRefreshToken || null,
          tiktokOpenId: connectForm.tiktokOpenId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || 'Connection failed.', type: 'error' });
      } else {
        setMessage({ text: data.message, type: 'success' });
        // Reset form
        setConnectForm({
          platform: connectForm.platform,
          botToken: '', chatId: '',
          pageAccessToken: '', pageId: '', pageName: '',
          igAccessToken: '', igUserId: '', igUsername: '',
          tiktokClientKey: '', tiktokClientSecret: '',
          tiktokCode: '', tiktokRedirectUri: '',
          tiktokAccessToken: '', tiktokRefreshToken: '', tiktokOpenId: '',
        });
        // Refresh accounts
        const { data: accs } = await supabase
          .from('social_accounts')
          .select('*')
          .order('platform', { ascending: true });
        setAccounts(accs || []);
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Connection failed.', type: 'error' });
    } finally {
      setConnecting(null);
    }
  };

  const handleDisconnect = async (platform: string, accountId: string) => {
    setDisconnecting(`${platform}:${accountId}`);
    try {
      const res = await fetch('/api/social/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, accountId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || 'Disconnect failed.', type: 'error' });
      } else {
        setMessage({ text: data.message, type: 'success' });
        const { data: accs } = await supabase
          .from('social_accounts')
          .select('*')
          .order('platform', { ascending: true });
        setAccounts(accs || []);
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Disconnect failed.', type: 'error' });
    } finally {
      setDisconnecting(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Social Media Accounts</h1>
        <p className="section-subtitle">
          Connect your Telegram channel, Facebook Page, or Instagram
          Professional account to publish approved content. Tokens are stored
          encrypted server-side — never in the browser.
        </p>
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

      {/* Connect form */}
      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-4">Connect New Account</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Platform
            </label>
            <select
              className="input-field"
              value={connectForm.platform}
              onChange={(e) => {
                const p = e.target.value as 'telegram' | 'facebook' | 'instagram' | 'tiktok';
                setConnectForm({ ...connectForm, platform: p });
              }}
            >
              <option value="telegram">Telegram (Bot)</option>
              <option value="facebook">Facebook Page</option>
              <option value="instagram">Instagram Professional</option>
              <option value="tiktok">TikTok (Content Posting API)</option>
            </select>
          </div>

          {connectForm.platform === 'telegram' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Bot Token
                </label>
                <input
                  className="input-field"
                  type="password"
                  value={connectForm.botToken}
                  onChange={(e) => setConnectForm({ ...connectForm, botToken: e.target.value })}
                  placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Get from @BotFather on Telegram. Create a bot, then add it
                  to your channel as an administrator.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Chat / Channel ID
                </label>
                <input
                  className="input-field"
                  value={connectForm.chatId}
                  onChange={(e) => setConnectForm({ ...connectForm, chatId: e.target.value })}
                  placeholder="-1001234567890"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Forward any message from your channel to @userinfobot to
                  get the chat ID.
                </p>
              </div>
            </div>
          )}

          {connectForm.platform === 'facebook' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Page Access Token
                </label>
                <input
                  className="input-field"
                  type="password"
                  value={connectForm.pageAccessToken}
                  onChange={(e) => setConnectForm({ ...connectForm, pageAccessToken: e.target.value })}
                  placeholder="EAAB..."
                />
                <p className="text-xs text-slate-400 mt-1">
                  Long-lived page access token from Meta Graph API Explorer.
                  Requires pages_manage_posts and pages_show_scope permissions.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Page ID
                </label>
                <input
                  className="input-field"
                  value={connectForm.pageId}
                  onChange={(e) => setConnectForm({ ...connectForm, pageId: e.target.value })}
                  placeholder="123456789012345"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Page Name
                </label>
                <input
                  className="input-field"
                  value={connectForm.pageName}
                  onChange={(e) => setConnectForm({ ...connectForm, pageName: e.target.value })}
                  placeholder="LuBella Cosmetics"
                />
              </div>
            </div>
          )}

          {connectForm.platform === 'instagram' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Instagram Access Token
                </label>
                <input
                  className="input-field"
                  type="password"
                  value={connectForm.igAccessToken}
                  onChange={(e) => setConnectForm({ ...connectForm, igAccessToken: e.target.value })}
                  placeholder="EAAB..."
                />
                <p className="text-xs text-slate-400 mt-1">
                  Long-lived Instagram access token from Meta Graph API.
                  Requires instagram_basic and instagram_publish_content.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Instagram User ID
                </label>
                <input
                  className="input-field"
                  value={connectForm.igUserId}
                  onChange={(e) => setConnectForm({ ...connectForm, igUserId: e.target.value })}
                  placeholder="17841400000000000"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Instagram Username
                </label>
                <input
                  className="input-field"
                  value={connectForm.igUsername}
                  onChange={(e) => setConnectForm({ ...connectForm, igUsername: e.target.value })}
                  placeholder="lubella.cosmetics"
                />
              </div>
            </div>
          )}

          {connectForm.platform === 'tiktok' && (
            <div className="space-y-3 bg-amber-50/50 p-4 rounded-lg border border-amber-200">
              <div>
                <label className="block text-xs font-medium text-amber-800 mb-1">
                  ⚠️ App Review Required
                </label>
                <p className="text-xs text-amber-700 mb-2">
                  TikTok requires developer app review before public publishing.
                  Until approved, publishing is limited to sandbox/test users only.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Client Key
                  </label>
                  <input
                    className="input-field"
                    value={connectForm.tiktokClientKey}
                    onChange={(e) => setConnectForm({ ...connectForm, tiktokClientKey: e.target.value })}
                    placeholder="awake2abcd1234..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Client Secret
                  </label>
                  <input
                    className="input-field"
                    type="password"
                    value={connectForm.tiktokClientSecret}
                    onChange={(e) => setConnectForm({ ...connectForm, tiktokClientSecret: e.target.value })}
                    placeholder="••••••••"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Authorization Code (from OAuth callback)
                </label>
                <input
                  className="input-field"
                  value={connectForm.tiktokCode}
                  onChange={(e) => setConnectForm({ ...connectForm, tiktokCode: e.target.value })}
                  placeholder="code_from_tiktok_redirect"
                />
                <p className="text-xs text-slate-400 mt-1">
                  After the user authorizes your TikTok app, TikTok redirects
                  to your redirect_uri with a ?code= parameter. Paste it here.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Redirect URI
                </label>
                <input
                  className="input-field"
                  value={connectForm.tiktokRedirectUri}
                  onChange={(e) => setConnectForm({ ...connectForm, tiktokRedirectUri: e.target.value })}
                  placeholder="https://your-app.com/api/social/tiktok/callback"
                />
              </div>
            </div>
          )}

          <button
            onClick={handleConnect}
            disabled={Boolean(connecting)}
            className="btn-primary w-full"
          >
            {connecting ? 'Connecting…' : 'Connect Account'}
          </button>
        </div>
      </div>

      {/* Connected accounts */}
      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-3">
          Connected Accounts ({connectedAccounts.length})
        </h3>
        {connectedAccounts.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-8">
            No social accounts connected yet. Connect one above to start
            publishing.
          </p>
        ) : (
          <div className="space-y-3">
            {connectedAccounts.map((acct) => (
              <div
                key={acct.id}
                className="flex items-center justify-between p-3 border border-brand-line rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                    acct.platform === 'telegram'
                      ? 'bg-blue-50 text-blue-700'
                      : acct.platform === 'facebook'
                      ? 'bg-blue-50 text-blue-700'
                      : acct.platform === 'instagram'
                      ? 'bg-pink-50 text-pink-700'
                      : 'bg-black text-white'
                  }`}>
                    {acct.platform === 'telegram' ? '📩' : acct.platform === 'facebook' ? '📘' : acct.platform === 'instagram' ? '📸' : '🎵'}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {acct.account_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {platformLabel[acct.platform]} • @{acct.account_handle || acct.account_id}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700">
                    Connected
                  </span>
                  <button
                    onClick={() => handleDisconnect(acct.platform, acct.account_id)}
                    disabled={disconnecting === `${acct.platform}:${acct.account_id}`}
                    className="text-xs text-red-600 hover:underline font-medium disabled:opacity-50"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card bg-brand-soft/30 border border-brand-line">
        <h3 className="text-xs font-semibold text-brand-deep mb-2 uppercase tracking-wider">
          Setup guide
        </h3>
        <div className="space-y-3 text-xs text-slate-600">
          <div>
            <h4 className="text-xs font-medium text-brand-deep mb-1">Telegram</h4>
            <ul className="list-disc list-inside space-y-1">
              <li>Message @BotFather → /newbot → get your bot token</li>
              <li>Add your bot to your channel as administrator</li>
              <li>Forward any channel message to @userinfobot → get chat ID</li>
              <li>Enter bot token and chat ID above → Connect</li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-medium text-brand-deep mb-1">Facebook Page</h4>
            <ul className="list-disc list-inside space-y-1">
              <li>Go to Meta Graph API Explorer → select your app</li>
              <li>Get token with pages_manage_posts, pages_show_scope</li>
              <li>Exchange short-lived token for long-lived (60 days)</li>
              <li>Enter page access token, page ID, and page name</li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-medium text-brand-deep mb-1">Instagram</h4>
            <ul className="list-disc list-inside space-y-1">
              <li>Convert your Instagram to Professional account</li>
              <li>Link it to a Facebook Page you manage</li>
              <li>Get Instagram access token via Meta Graph API</li>
              <li>Enter IG access token, user ID, and username</li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-medium text-brand-deep mb-1">TikTok</h4>
            <ul className="list-disc list-inside space-y-1">
              <li>Create a TikTok Developer app → get Client Key & Client Secret</li>
              <li>Request Content Posting API scope (video.publish)</li>
              <li>Submit for app review (required for public publishing)</li>
              <li>OAuth: user authorizes → you get a code → exchange for tokens</li>
              <li>Enter Client Key, Secret, and code above → Connect</li>
            </ul>
            <p className="text-xs text-amber-700 mt-1">
              ⚠️ Until app review is approved, publishing is limited to
              sandbox/test users only.
            </p>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            <strong>Encryption:</strong> Set ENCRYPTION_KEY in .env.local to
            encrypt tokens at rest. Tokens are decrypted only at publish time,
            never sent to the browser.
          </p>
        </div>
      </div>
    </div>
  );
}
