'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import AuthModal from '@/components/auth-modal';
import { Mail, CheckCircle, XCircle, ShieldCheck } from 'lucide-react';

interface InvitePreview {
  status: string;
  email: string;
  expires_at: string;
  tenant: { name: string; slug: string; primary_color: string | null } | null;
}

export default function InvitationAcceptPage() {
  const params = useParams<{ token: string }>();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [result, setResult] = useState<'accepted' | 'error' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('tenant_invitations')
        .select('status, email, expires_at, tenant:tenants(name, slug, primary_color)')
        .eq('token', params.token)
        .maybeSingle();
      if (!data) { setNotFound(true); return; }
      setInvite(data as any);
    })();
  }, [params.token]);

  async function accept() {
    if (!user) { setShowAuth(true); return; }
    setAccepting(true);
    setErrorMessage(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/accept-invitation`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: params.token }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? 'accept_failed');
      setResult('accepted');
      setTimeout(() => router.push(`/t/${body.tenantSlug}`), 1200);
    } catch (err) {
      setResult('error');
      setErrorMessage(err instanceof Error ? err.message : 'accept_failed');
    } finally {
      setAccepting(false);
    }
  }

  if (notFound) {
    return (
      <Shell>
        <StateCard icon={<XCircle className="w-6 h-6 text-red-600" />} title="Invitation not found">
          This link is invalid or has already been used.
          <Link href="/" className="block mt-4 text-neutral-900 underline underline-offset-4">Back home</Link>
        </StateCard>
      </Shell>
    );
  }

  if (!invite) {
    return <Shell><Skeleton className="h-56 w-full max-w-md rounded-2xl" /></Shell>;
  }

  const expired = new Date(invite.expires_at) < new Date();

  if (invite.status !== 'pending' || expired) {
    const title = invite.status === 'accepted' ? 'Invitation already used' :
                  invite.status === 'revoked' ? 'Invitation revoked' : 'Invitation expired';
    return (
      <Shell>
        <StateCard icon={<XCircle className="w-6 h-6 text-red-600" />} title={title}>
          Ask the tenant admin at <strong>{invite.tenant?.name}</strong> to send a new one.
          <Link href="/" className="block mt-4 text-neutral-900 underline underline-offset-4">Back home</Link>
        </StateCard>
      </Shell>
    );
  }

  if (result === 'accepted') {
    return (
      <Shell>
        <StateCard icon={<CheckCircle className="w-6 h-6 text-emerald-600" />} title="You&apos;re in!">
          Redirecting you to <strong>{invite.tenant?.name}</strong>…
        </StateCard>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="max-w-md w-full rounded-3xl bg-white border border-neutral-200 shadow-sm overflow-hidden">
        <div
          className="h-16 relative"
          style={{ background: `linear-gradient(135deg, ${invite.tenant?.primary_color ?? '#0f172a'}, #1f2937)` }}
        />
        <div className="p-6 -mt-6 relative">
          <div className="w-12 h-12 rounded-2xl bg-white shadow-md border border-neutral-200 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-neutral-900" />
          </div>
          <p className="mt-4 text-xs uppercase tracking-widest text-neutral-500">Invitation</p>
          <h1 className="text-xl font-semibold text-neutral-900 mt-1">Join {invite.tenant?.name}</h1>
          <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
            You&apos;ve been invited as <span className="font-medium text-neutral-900">{invite.email}</span>.
            Accept to join the workspace.
          </p>

          {authLoading ? (
            <Skeleton className="h-10 rounded-lg mt-6" />
          ) : (
            <div className="mt-6 space-y-2">
              <Button onClick={accept} disabled={accepting} className="w-full bg-neutral-900 hover:bg-neutral-800">
                {accepting ? 'Joining…' : user ? 'Accept invitation' : 'Sign in to accept'}
              </Button>
              {!user && (
                <p className="text-xs text-neutral-500 text-center">
                  You&apos;ll be prompted to sign in or create an account.
                </p>
              )}
              {errorMessage && (
                <p className="text-xs text-red-600 text-center mt-2">Error: {errorMessage}</p>
              )}
            </div>
          )}
        </div>
      </div>
      <AuthModal open={showAuth} onOpenChange={setShowAuth} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-neutral-50 to-white flex items-center justify-center px-6 py-12">
      {children}
    </div>
  );
}

function StateCard({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-md w-full rounded-3xl bg-white border border-neutral-200 p-8 text-center shadow-sm">
      <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center mx-auto">{icon}</div>
      <h1 className="text-lg font-semibold text-neutral-900 mt-4">{title}</h1>
      <div className="mt-2 text-sm text-neutral-600">{children}</div>
    </div>
  );
}
