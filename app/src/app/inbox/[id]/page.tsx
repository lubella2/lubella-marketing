'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

interface Conversation {
  id: string;
  platform: 'telegram' | 'facebook' | 'instagram';
  external_user_id: string;
  external_user_name: string | null;
  external_user_handle: string | null;
  status: 'active' | 'archived' | 'blocked';
  assigned_to: string | null;
  unread_count: number;
  last_message_at: string | null;
}

interface Message {
  id: string;
  conversation_id: string;
  platform: string;
  external_message_id: string | null;
  sender_type: 'client' | 'system';
  message_type: 'text' | 'image' | 'video' | 'file';
  content: string | null;
  media_url: string | null;
  received_at: string;
  is_read: boolean;
  ai_suggested_reply: string | null;
}

interface Reply {
  id: string;
  conversation_id: string;
  content: string;
  ai_assisted: boolean;
  sent_by: string;
  sent_at: string;
  status: 'sent' | 'failed' | 'rate_limited';
  error_message: string | null;
}

const PLATFORM_ICON: Record<string, string> = {
  telegram: '💬',
  facebook: '📘',
  instagram: '📷',
};

export default function ConversationPage() {
  const params = useParams();
  const router = useRouter();
  const { profile, isOwner, isInternal } = useAuth();
  const id = params.id as string;

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [aiSuggestion, setAISuggestion] = useState('');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
        const [convRes, msgRes, replyRes] = await Promise.all([
        supabase.from('conversations').select('*').eq('id', id).single(),
        supabase.from('incoming_messages').select('*').eq('conversation_id', id).order('received_at', { ascending: true }),
        supabase.from('outgoing_replies').select('*').eq('conversation_id', id).order('sent_at', { ascending: true }),
      ]);

      if (convRes.error) throw convRes.error;
      setConversation(convRes.data as Conversation);
      setMessages((msgRes.data || []) as Message[]);
      setReplies((replyRes.data || []) as Reply[]);

      // Mark as read on open
      if ((convRes.data as Conversation)?.unread_count && (convRes.data as Conversation).unread_count > 0) {
        await supabase.from('incoming_messages').update({ is_read: true }).eq('conversation_id', id).eq('is_read', false);
        await supabase.from('conversations').update({ unread_count: 0 }).eq('id', id);
        setRefreshKey((r) => r + 1);
      }
    } catch {
      setConversation(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const combined = useMemo(() => {
    const items: Array<{ kind: 'incoming' | 'outgoing'; created_at: string; content: string; sender: string; ai?: boolean }> = [];
    for (const m of messages) {
      items.push({
        kind: 'incoming',
        created_at: m.received_at,
        content: m.content ?? '',
        sender: conversation?.external_user_name ?? conversation?.external_user_handle ?? 'Client',
        ai: false,
      });
    }
    for (const r of replies) {
      items.push({
        kind: 'outgoing',
        created_at: r.sent_at,
        content: r.content,
        sender: 'You',
        ai: r.ai_assisted,
      });
    }
    return items.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [messages, replies, conversation]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !conversation || !profile) return;

    setSending(true);
    setMessage(null);

    try {
      // Get connected social account + decrypt token
      const { data: accounts } = await supabase
        .from('social_accounts')
        .select('*')
        .eq('platform', conversation.platform)
        .eq('is_connected', true);

      if (!accounts || accounts.length === 0) {
        setMessage({ text: `No connected ${conversation.platform} account`, type: 'error' });
        setSending(false);
        return;
      }

      const acct = accounts[0];
      // Decrypt token server-side via an RPC-like call — we need a decrypt endpoint.
      // For now, the token is encrypted; we need to decrypt it. Since we can't call
      // the crypto lib from the client, we need an API route. For simplicity, we'll
      // call the send route which decrypts server-side.
      const res = await fetch('/api/inbox/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: id,
          content: replyText.trim(),
          aiAssisted: false,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        setMessage({ text: err.error || 'Send failed', type: 'error' });
        setSending(false);
        return;
      }

      setMessage({ text: 'Reply sent', type: 'success' });
      setReplyText('');
      setAISuggestion('');
      setRefreshKey((r) => r + 1);
      await load();
    } catch (err: any) {
      setMessage({ text: err?.message || 'Send failed', type: 'error' });
    } finally {
      setSending(false);
    }
  };

  const handleSuggestAI = async () => {
    if (!conversation || !profile) return;
    const latestClientMsg = messages
      .filter((m) => m.sender_type === 'client')
      .pop();
    if (!latestClientMsg?.content) {
      setMessage({ text: 'No client message to suggest a reply for', type: 'error' });
      return;
    }

    setSuggesting(true);
    try {
      const res = await fetch('/api/inbox/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: id,
          platform: conversation.platform,
          customerMessage: latestClientMsg.content,
          language: 'en',
          createdBy: profile.id,
        }),
      });

      if (!res.ok) throw new Error('Suggestion failed');
      const data = await res.json();
      setAISuggestion(data.suggestion);
      setMessage({ text: 'AI suggestion generated', type: 'success' });
    } catch (err: any) {
      setMessage({ text: err?.message || 'AI suggestion failed', type: 'error' });
    } finally {
      setSuggesting(false);
    }
  };

  const handleUseSuggestion = () => {
    setReplyText(aiSuggestion);
    setAISuggestion('');
  };

  if (!isOwner && !isInternal) {
    return (
      <div className="card p-8">
        <h1 className="section-title">Client Inbox</h1>
        <p className="text-sm text-slate-500">Staff or owner access required.</p>
      </div>
    );
  }

  if (loading || !conversation) {
    return (
      <div className="card p-8 text-center text-slate-400">Loading conversation…</div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-160px)] gap-3">
      <div className="flex items-center justify-between">
        <div>
          <LinkBack onClick={() => router.push('/inbox')} />
          <h1 className="section-title text-lg">
            <span className={`mr-2 ${conversation.platform === 'telegram' ? 'text-blue-600' : conversation.platform === 'facebook' ? 'text-indigo-600' : 'text-purple-600'}`}>
              {PLATFORM_ICON[conversation.platform]}
            </span>
            {conversation.external_user_name || conversation.external_user_handle || 'Unknown contact'}
          </h1>
          <p className="text-xs text-slate-500">
            {conversation.platform} • {conversation.external_user_id} •
            {conversation.status} {conversation.assigned_to ? `• Assigned` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setConversation({ ...conversation, status: conversation.status === 'active' ? 'archived' : 'active' });
            }}
            className="btn-outline text-xs"
          >
            {conversation.status === 'active' ? 'Archive' : 'Restore'}
          </button>
        </div>
      </div>

      {message && (
        <div className={`rounded-lg p-3 text-xs ${
          message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'
        }`}>
          {message.text}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {combined.length === 0 ? (
          <div className="text-center text-slate-400 text-xs mt-10">
            No messages yet. Send a reply to start the conversation.
          </div>
        ) : (
          combined.map((item, i) => (
            <div key={i} className={`flex ${item.kind === 'incoming' ? 'justify-start' : 'justify-end'}`}>
              <div className={`max-w-[80%] p-3 rounded-2xl rounded-${item.kind === 'incoming' ? 'tl' : 'br'}-none ${
                item.kind === 'incoming' ? 'bg-slate-100 text-slate-800' : 'bg-brand-deep text-white'
              }`}>
                <p className="text-sm">{item.content}</p>
                {item.ai && (
                  <span className="text-[10px] text-opacity-70 mt-1 block">✨ AI-suggested</span>
                )}
                <span className="text-[10px] text-opacity-50 mt-1 block">
                  {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-border p-3 bg-white">
        <form onSubmit={handleSend} className="flex gap-2">
          <div className="flex-1 relative">
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Type a reply…"
              rows={1}
              className="w-full min-h-[44px] max-h-[120px] resize-none border border-border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-deep focus:border-transparent outline-none"
            />
            {aiSuggestion && (
              <div className="absolute top-1 right-1 flex gap-1">
                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">AI suggestion ready</span>
                <button
                  type="button"
                  onClick={handleUseSuggestion}
                  className="text-[10px] bg-brand-deep text-white px-1.5 py-0.5 rounded hover:bg-brand-dark"
                >
                  Use
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleSuggestAI}
            disabled={suggesting}
            className="btn-outline text-xs"
          >
            {suggesting ? '…' : '✨ AI Suggest'}
          </button>
          <button
            type="submit"
            disabled={sending || !replyText.trim()}
            className="btn-primary text-xs"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

// Small helper for the back link (avoid importing NavLink which needs pathname matching)
function LinkBack({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1 text-xs text-brand-deep hover:underline">
      ← Back to Inbox
    </button>
  );
}

