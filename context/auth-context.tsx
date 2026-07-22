'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { Profile } from '@/lib/types';

const REFERRAL_BONUS_REFERRER = 500;
const REFERRAL_BONUS_REFEREE = 250;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null; redirectTo?: string }>;
  signUp: (email: string, password: string, fullName: string, referralCode?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function generateReferralCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchProfile(userId: string) {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    setProfile(data);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      (async () => {
        if (session?.user) {
          await fetchProfile(session.user.id);
        } else {
          setProfile(null);
        }
      })();
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signIn(email: string, password: string): Promise<{ error: string | null; redirectTo?: string }> {
    const { data: signInData, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    const uid = signInData.user?.id;
    if (!uid) return { error: null };

    await supabase.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', uid);

    const { data: profileRow } = await supabase.from('profiles').select('must_change_password').eq('id', uid).maybeSingle();
    if (profileRow?.must_change_password) return { error: null, redirectTo: '/account/change-password' };

    const { data: paRow } = await supabase.from('platform_admins').select('id').eq('profile_id', uid).maybeSingle();
    if (paRow) return { error: null, redirectTo: '/platform' };

    const { data: memberships } = await supabase
      .from('tenant_memberships')
      .select('tenant_id, membership_status, tenant:tenants(slug)')
      .eq('profile_id', uid)
      .eq('membership_status', 'active');
    const rows = ((memberships ?? []) as unknown) as Array<{ tenant_id: string; tenant: { slug: string } | null }>;
    if (rows.length === 0) return { error: null, redirectTo: '/dashboard' };
    if (rows.length === 1 && rows[0].tenant?.slug) return { error: null, redirectTo: `/t/${rows[0].tenant.slug}` };
    return { error: null, redirectTo: '/select-tenant' };
  }

  async function signUp(email: string, password: string, fullName: string, referralCode?: string): Promise<{ error: string | null }> {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: error.message };

    if (data.user) {
      const code = generateReferralCode();
      await supabase.from('profiles').insert({
        id: data.user.id,
        full_name: fullName,
        referral_code: code,
      });

      // Process referral
      if (referralCode?.trim()) {
        const { data: referrer } = await supabase
          .from('profiles')
          .select('id, loyalty_points')
          .eq('referral_code', referralCode.trim().toUpperCase())
          .neq('id', data.user.id)
          .maybeSingle();

        if (referrer) {
          await supabase.from('referrals').insert({
            referrer_id: referrer.id,
            referee_id: data.user.id,
            bonus_points: REFERRAL_BONUS_REFERRER,
          });
          await supabase.from('profiles').update({
            loyalty_points: (referrer.loyalty_points ?? 0) + REFERRAL_BONUS_REFERRER,
          }).eq('id', referrer.id);
          await supabase.from('profiles').update({
            loyalty_points: REFERRAL_BONUS_REFEREE,
          }).eq('id', data.user.id);
        }
      }

      await fetchProfile(data.user.id);
    }
    return { error: null };
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  async function refreshProfile() {
    if (user) await fetchProfile(user.id);
  }

  return (
    <AuthContext.Provider value={{ user, session, profile, loading, signIn, signUp, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
