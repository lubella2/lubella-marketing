'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

const AGENTS = [
  {
    id: 'content_creator',
    name: 'Content Creator',
    description:
      'Product descriptions, captions, hashtags, promotional concepts. English and Amharic.',
    icon: '✍️',
  },
  {
    id: 'campaign_manager',
    name: 'Campaign Manager',
    description:
      'Product launches, seasonal campaigns, target audience recommendations.',
    icon: '📣',
  },
  {
    id: 'product_analyst',
    name: 'Product Analyst',
    description:
      'Identify new, popular, slow-moving products. Recommend products for campaigns.',
    icon: '🔍',
  },
  {
    id: 'customer_engagement',
    name: 'Customer Engagement',
    description:
      'Draft customer responses, retention campaigns, follow-up messages.',
    icon: '💬',
  },
  {
    id: 'marketing_analyst',
    name: 'Marketing Analyst',
    description:
      'Analyze post performance, compare campaigns, recommend improvements.',
    icon: '📊',
  },
];

export default function AIPage() {
  const { profile, isInternal } = useAuth();
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [context, setContext] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<any>(null);
   const [generationId, setGenerationId] = useState<string | null>(null);
   const [error, setError] = useState<string | null>(null);
   const [products, setProducts] = useState<any[]>([]);

  useEffect(() => {
    if (!isInternal) return;
    supabase
      .from('product_cache')
      .select('*')
      .order('name', { ascending: true })
      .limit(50)
      .then(({ data, error }) => {
        if (!error) setProducts(data || []);
      });
  }, [isInternal]);

  if (!isInternal) {
    return (
      <div className="card">
        <h1 className="section-title">AI Marketing Assistant</h1>
        <p className="text-sm text-slate-500">
          Staff and owner access required to use the AI agents.
        </p>
      </div>
    );
  }

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    setOutput(null);
    try {
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent: selectedAgent,
          prompt,
          context: context.trim()
            ? { user_context: context.trim(), products }
            : { products },
          createdBy: profile?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Generation failed');
      } else {
        setOutput(data.output);
        setGenerationId(data.generationId);
      }
    } catch (err: any) {
      setError(err.message || 'Generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleInsertIntoDraft = () => {
    if (!output) return;
    // This would populate the content form — for now, just show a message
    setError('Content ready — copy it into the Content Studio draft.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">AI Marketing Assistant</h1>
        <p className="section-subtitle">
          Five specialized agents help you create campaigns, content, and
          insights. All output requires owner approval before publishing.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {AGENTS.map((agent) => (
          <button
            key={agent.id}
            onClick={() => setSelectedAgent(agent.id)}
            className={`flex flex-col items-center gap-2 p-4 rounded-lg border transition text-left ${
              selectedAgent === agent.id
                ? 'border-brand-deep bg-brand-soft text-brand-deep'
                : 'border-brand-line bg-white text-slate-600 hover:border-brand-blush hover:bg-brand-blush'
            }`}
          >
            <span className="text-2xl">{agent.icon}</span>
            <div className="text-sm font-semibold">{agent.name}</div>
            <div className="text-xs text-slate-500 leading-relaxed">
              {agent.description}
            </div>
          </button>
        ))}
      </div>

      {!selectedAgent && (
        <div className="card text-center py-12">
          <p className="text-slate-500">Select an AI agent to get started.</p>
        </div>
      )}

      {selectedAgent && (
        <div className="card">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {AGENTS.find((a) => a.id === selectedAgent)?.name}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                All output is logged and requires owner approval before
                publishing.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                What do you want to create?
              </label>
              <textarea
                className="input-field min-h-[120px]"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Write a WhatsApp caption for our new matte lipstick launch in Amharic"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Additional context (optional)
              </label>
              <textarea
                className="input-field min-h-[80px]"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                placeholder="e.g. Product costs 450 Birr, launches Friday, targeting young professionals"
              />
              <p className="text-xs text-slate-400 mt-1">
                Real product data from your synced catalog is automatically
                included.
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-md bg-red-50 border border-red-100 text-red-700 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={handleGenerate}
              disabled={loading || !prompt.trim()}
              className="btn-primary w-full"
            >
              {loading ? 'Generating…' : 'Generate Content'}
            </button>
          </div>
        </div>
      )}

      {output && (
        <div className="card border-brand-deep bg-brand-soft/30">
          <div className="flex justify-between items-start mb-4">
            <h3 className="text-sm font-semibold text-brand-deep">
              AI Output ✨
            </h3>
            <span className="text-xs font-semibold text-brand-deep bg-brand-soft px-2 py-0.5 rounded">
              Generation #{generationId?.slice(-6)}
            </span>
          </div>
          <div className="prose prose-sm text-slate-700 max-w-none">
            <pre className="bg-white p-4 rounded-lg border border-brand-line overflow-x-auto text-sm">
              {JSON.stringify(output, null, 2)}
            </pre>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={handleInsertIntoDraft}
              className="btn-outline text-xs"
            >
              Use in Content Studio
            </button>
            <button
              onClick={() => setOutput(null)}
              className="text-xs text-slate-500 hover:text-slate-900 underline"
            >
              Discard
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            This output is a draft. It must be reviewed and approved by the
            owner before it can be published.
          </p>
        </div>
      )}
    </div>
  );
}
