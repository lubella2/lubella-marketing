'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';

export default function SettingsPage() {
  const { isOwner } = useAuth();
  const [settings, setSettings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    async function load() {
      try {
        const { data, error } = await supabase
          .from('brand_settings')
          .select('*')
          .limit(1);

        if (error) throw error;
        setSettings(data || []);
      } catch {
        setSettings([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="card">
        <h1 className="section-title">Settings</h1>
        <p className="text-sm text-slate-500">
          Owner access required to view settings.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="card">
        <div className="h-32 flex items-center justify-center">
          <div className="h-3 w-32 animate-pulse rounded-full bg-brand-line" />
        </div>
      </div>
    );
  }

  const s = settings[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title">Settings</h1>
        <p className="section-subtitle">
          Configure brand identity and contact details for the marketing app.
        </p>
      </div>

      <div className="card">
        <h3 className="text-sm font-medium text-slate-900 mb-4">Brand Settings</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Business Name
            </label>
            <p className="text-sm text-slate-900">{s?.business_name || 'LuBella Cosmetics & Accessories'}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Primary Color</label>
            <p className="text-sm text-slate-900">{s?.primary_color || '#8B1C62'}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              WhatsApp Number
            </label>
            <p className="text-sm text-slate-900">{s?.whatsapp_number || '—'}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Telegram Username
            </label>
            <p className="text-sm text-slate-900">{s?.telegram_username || '—'}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Working Hours
            </label>
            <p className="text-sm text-slate-900">{s?.working_hours || '—'}</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Address</label>
            <p className="text-sm text-slate-900">{s?.address || '—'}</p>
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Brand settings are edited through the database or a future admin UI.
          Contact details flow from the management app's public settings.
        </p>
      </div>
    </div>
  );
}
