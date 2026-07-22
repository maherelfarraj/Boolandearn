'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { KeyRound, ShieldCheck, LogOut } from 'lucide-react';

const MIN_LEN = 10;

function scorePassword(pw: string) {
  let score = 0;
  if (pw.length >= MIN_LEN) score += 1;
  if (/[a-z]/.test(pw)) score += 1;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  return score;
}

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, loading: authLoading, signOut } = useAuth();
  const { toast } = useToast();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [mustChange, setMustChange] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { router.replace('/'); return; }
    (async () => {
      const { data } = await supabase.from('profiles').select('must_change_password').eq('id', user.id).maybeSingle();
      setMustChange(!!data?.must_change_password);
      setReady(true);
    })();
  }, [user, authLoading, router]);

  const score = scorePassword(pw);
  const strengthLabel = ['Too short', 'Weak', 'Okay', 'Good', 'Strong', 'Excellent'][score];
  const strengthColor = ['bg-neutral-700', 'bg-red-500', 'bg-amber-500', 'bg-yellow-500', 'bg-emerald-500', 'bg-emerald-400'][score];
  const matches = pw.length > 0 && pw === confirm;
  const canSave = score >= 4 && matches && !saving;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !canSave) return;
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) {
      setSaving(false);
      toast({ title: 'Password update failed', description: error.message, variant: 'destructive' });
      return;
    }
    await supabase.from('profiles').update({ must_change_password: false }).eq('id', user.id);
    await supabase.from('audit_logs').insert({
      profile_id: user.id,
      action: 'auth.password_changed',
      entity_type: 'profile',
      entity_id: user.id,
    });
    toast({ title: 'Password updated', description: 'Redirecting to your workspace.' });

    const { data: paRow } = await supabase.from('platform_admins').select('id').eq('profile_id', user.id).maybeSingle();
    if (paRow) { router.push('/platform'); return; }

    const { data: mems } = await supabase
      .from('tenant_memberships')
      .select('tenant:tenants(slug, status)')
      .eq('profile_id', user.id)
      .eq('membership_status', 'active');
    const active = (((mems ?? []) as unknown) as Array<{ tenant: { slug: string; status: string } | null }>).filter((r) => r.tenant?.status === 'active');
    if (active.length === 1 && active[0].tenant) router.push(`/t/${active[0].tenant.slug}`);
    else if (active.length > 1) router.push('/select-tenant');
    else router.push('/dashboard');
  }

  if (!ready) return null;

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-300" />
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/60">Book&amp;Earn security</p>
          </div>
          <button
            onClick={async () => { await signOut(); router.push('/'); }}
            className="inline-flex items-center gap-1 text-[11px] text-white/50 hover:text-white transition"
          >
            <LogOut className="w-3 h-3" /> Sign out
          </button>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Set a new password</h1>
        <p className="mt-2 text-sm text-white/60">
          {mustChange
            ? 'Before continuing to your workspace, please replace the temporary password you were issued.'
            : 'Choose a new password to secure your Book&Earn account.'}
        </p>

        <form onSubmit={submit} className="mt-8 space-y-5">
          <label className="block space-y-1.5">
            <span className="text-[10px] uppercase tracking-widest text-white/50">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className="w-full rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 outline-none transition"
              placeholder="At least 10 characters, mixed case, digits, and symbols"
              required
              minLength={MIN_LEN}
            />
            <div className="flex items-center gap-2 pt-1">
              <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div className={`h-full transition-all ${strengthColor}`} style={{ width: `${(score / 5) * 100}%` }} />
              </div>
              <span className="text-[10px] uppercase tracking-widest text-white/50 w-16 text-right">{strengthLabel}</span>
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-[10px] uppercase tracking-widest text-white/50">Confirm password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 outline-none transition"
              placeholder="Repeat the password"
              required
            />
            {confirm.length > 0 && !matches && (
              <p className="text-[11px] text-red-400">Passwords do not match.</p>
            )}
          </label>

          <button
            type="submit"
            disabled={!canSave}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white text-neutral-900 text-sm font-semibold py-2.5 hover:bg-neutral-100 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ShieldCheck className="w-4 h-4" /> {saving ? 'Saving…' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  );
}
