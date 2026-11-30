/**
 * Authentication and role context for the marketing app.
 *
 * Only users with role OWNER or STAFF may sign in. The marketing app is
 * administered by the shop owner; staff can view but not approve or publish.
 *
 * Layer 1: UI rendering (this file).
 * Layer 2: RLS policies in the database (migrations).
 * Layer 3: SECURITY DEFINER RPC guards for every write.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Profile, UserRole } from '@/types';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  role: UserRole | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<Profile>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  isOwner: boolean;
  isStaff: boolean;
  isInternal: boolean;
  canApprove: boolean;
  canPublish: boolean;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,full_name,role,active,created_at,updated_at')
      .eq('id', activeSession.user.id)
      .maybeSingle();

    if (error || !data) {
      setProfile(null);
      return;
    }
    setProfile(data as Profile);
  }, []);

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (cancelled) return;
      setSession(nextSession);
      await loadProfile(nextSession);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(
        /invalid/i.test(error.message)
          ? 'Those details did not match an account. Please check and try again.'
          : error.message,
      );
    }
    const { data: row, error: profileError } = await supabase
      .from('profiles')
      .select('id,email,full_name,role,active,created_at,updated_at')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileError || !row) {
      await supabase.auth.signOut();
      throw new Error('This login is not linked to the marketing app. Please contact the shop owner.');
    }
    const nextProfile = row as Profile;
    if (!nextProfile.active) {
      await supabase.auth.signOut();
      throw new Error('This account is deactivated. Please contact the shop owner.');
    }
    setSession(data.session);
    setProfile(nextProfile);
    return nextProfile;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await loadProfile(data.session);
  }, [loadProfile]);

  const value = useMemo<AuthState>(() => {
    const role = (profile?.role as UserRole) ?? null;
    return {
      session,
      profile,
      role,
      loading,
      signIn,
      signOut,
      refresh,
      isOwner: role === 'OWNER',
      isStaff: role === 'STAFF',
      isInternal: role === 'OWNER' || role === 'STAFF',
      canApprove: role === 'OWNER',
      canPublish: role === 'OWNER',
    };
  }, [session, profile, loading, signIn, signOut, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
