'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Globe, ShieldCheck, Clock, Plus, RefreshCw, Copy, Loader2 } from 'lucide-react';

interface DomainRow {
  id: string;
  tenant_id: string;
  domain: string;
  domain_type: string;
  is_primary: boolean;
  verification_status: string;
  verification_token: string;
  ssl_status: string;
  verified_at: string | null;
  tenant: { name: string; slug: string } | null;
}

interface TenantOption { id: string; name: string; slug: string }

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export default function PlatformDomainsPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<DomainRow[] | null>(null);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [addTenant, setAddTenant] = useState('');
  const [addDomain, setAddDomain] = useState('');
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<DomainRow | null>(null);

  const load = useCallback(async () => {
    const [{ data: d }, { data: t }] = await Promise.all([
      supabase.from('tenant_domains').select('*, tenant:tenants(name, slug)').order('created_at', { ascending: false }),
      supabase.from('tenants').select('id, name, slug').order('name'),
    ]);
    setRows((d ?? []) as any);
    setTenants((t ?? []) as any);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addCustomDomain() {
    if (!addTenant || !addDomain.trim()) return;
    setCreating(true);
    try {
      const domain = addDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*/, '');
      const token = 'bae-' + Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
      const { data, error } = await supabase.from('tenant_domains').insert({
        tenant_id: addTenant,
        domain,
        domain_type: 'custom_domain',
        verification_status: 'pending',
        verification_token: token,
        ssl_status: 'pending',
        is_primary: false,
      }).select('*, tenant:tenants(name, slug)').single();
      if (error) throw error;
      toast({ title: 'Domain added', description: 'DNS record required for verification.' });
      setShowAdd(false);
      setAddDomain('');
      setAddTenant('');
      await load();
      setDetail(data as any);
    } catch (err: any) {
      toast({ title: 'Could not add domain', description: err.message, variant: 'destructive' });
    } finally {
      setCreating(false);
    }
  }

  async function verify(row: DomainRow) {
    setVerifying(row.id);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const bearer = sess.session?.access_token;
      if (!bearer) throw new Error('You must be signed in.');
      const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-domain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ domain_id: row.id }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? 'Verification failed');
      if (body.verified) {
        toast({ title: 'Domain verified', description: `Matched ${body.matched_host}` });
      } else {
        toast({ title: 'Not yet verified', description: 'TXT record not found. DNS can take a few minutes to propagate.', variant: 'destructive' });
      }
      await load();
    } catch (err: any) {
      toast({ title: 'Verification error', description: err.message, variant: 'destructive' });
    } finally {
      setVerifying(null);
    }
  }

  async function deleteDomain(row: DomainRow) {
    if (!confirm(`Remove domain "${row.domain}"?`)) return;
    try {
      const { error } = await supabase.from('tenant_domains').delete().eq('id', row.id);
      if (error) throw error;
      toast({ title: 'Domain removed' });
      setDetail(null);
      await load();
    } catch (err: any) {
      toast({ title: 'Could not remove domain', description: err.message, variant: 'destructive' });
    }
  }

  async function setPrimary(row: DomainRow) {
    try {
      await supabase.from('tenant_domains').update({ is_primary: false }).eq('tenant_id', row.tenant_id).eq('is_primary', true);
      const { error } = await supabase.from('tenant_domains').update({ is_primary: true }).eq('id', row.id);
      if (error) throw error;
      toast({ title: 'Primary domain updated' });
      await load();
    } catch (err: any) {
      toast({ title: 'Could not set primary', description: err.message, variant: 'destructive' });
    }
  }

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">Routing</p>
          <h1 className="text-2xl font-semibold text-white mt-1">Domains</h1>
          <p className="text-sm text-white/60 mt-1">Every tenant is reachable at <span className="text-white/80">/book/&lt;slug&gt;</span>. Custom domains resolve here once verified.</p>
        </div>
        <Button onClick={() => setShowAdd(true)} className="bg-amber-500 hover:bg-amber-400 text-black">
          <Plus className="w-4 h-4 mr-1" /> Add domain
        </Button>
      </header>

      {!rows ? (
        <Skeleton className="h-96 rounded-2xl bg-white/5" />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center text-sm text-white/50">
          No custom domains yet. Add one to get started.
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/10">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-white/40 border-b border-white/10">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Domain</th>
                <th className="text-left px-5 py-3 font-medium">Tenant</th>
                <th className="text-left px-5 py-3 font-medium">Type</th>
                <th className="text-left px-5 py-3 font-medium">Verification</th>
                <th className="text-left px-5 py-3 font-medium">SSL</th>
                <th className="text-right px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-white/5 hover:bg-white/5 transition">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-white/50" />
                      <button onClick={() => setDetail(r)} className="text-white hover:text-amber-300 transition">{r.domain}</button>
                      {r.is_primary && <span className="text-[9px] uppercase tracking-widest bg-amber-500/15 text-amber-300 border border-amber-500/20 rounded-full px-1.5 py-0.5">Primary</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <Link href={`/platform/tenants/${r.tenant_id}`} className="text-white/80 hover:text-amber-300 transition">
                      {r.tenant?.name ?? '—'}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-white/60 capitalize">{r.domain_type}</td>
                  <td className="px-5 py-3"><StatusPill status={r.verification_status} icon={ShieldCheck} /></td>
                  <td className="px-5 py-3"><StatusPill status={r.ssl_status} icon={Clock} /></td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex items-center justify-end gap-3">
                      {r.domain_type === 'custom' && r.verification_status !== 'verified' && (
                        <button
                          onClick={() => verify(r)}
                          disabled={verifying === r.id}
                          className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200 disabled:opacity-50"
                        >
                          {verifying === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                          Verify
                        </button>
                      )}
                      {!r.is_primary && (
                        <button onClick={() => setPrimary(r)} className="text-xs text-white/50 hover:text-white transition">
                          Set primary
                        </button>
                      )}
                      <button onClick={() => deleteDomain(r)} className="text-xs text-red-400 hover:text-red-300 transition">
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add custom domain</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <label className="block text-sm">
              <span className="text-neutral-700 text-xs uppercase tracking-widest">Tenant</span>
              <select value={addTenant} onChange={(e) => setAddTenant(e.target.value)} className="mt-1 w-full h-10 rounded-md border border-neutral-200 px-3 text-sm">
                <option value="">Select tenant…</option>
                {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-neutral-700 text-xs uppercase tracking-widest">Domain</span>
              <Input placeholder="book.example.com" value={addDomain} onChange={(e) => setAddDomain(e.target.value)} className="mt-1" />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button onClick={addCustomDomain} disabled={!addTenant || !addDomain || creating}>
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Add domain'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{detail?.domain}</DialogTitle></DialogHeader>
          {detail && (
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-xs uppercase tracking-widest text-neutral-500 mb-1">Status</p>
                <div className="flex items-center gap-2">
                  <StatusPillLight status={detail.verification_status} />
                  {detail.verified_at && <span className="text-xs text-neutral-500">Verified {new Date(detail.verified_at).toLocaleString()}</span>}
                </div>
              </div>
              {detail.verification_status !== 'verified' && (
                <div>
                  <p className="text-xs uppercase tracking-widest text-neutral-500 mb-2">DNS TXT record</p>
                  <p className="text-xs text-neutral-600 mb-2">Add this TXT record at your DNS provider, then click Verify. Propagation typically takes 1–15 minutes.</p>
                  <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-3 space-y-1 font-mono text-xs">
                    <div className="flex justify-between gap-2"><span className="text-neutral-500">Host</span><span>_bookandearn.{detail.domain}</span></div>
                    <div className="flex justify-between gap-2"><span className="text-neutral-500">Type</span><span>TXT</span></div>
                    <div className="flex justify-between gap-2 items-center">
                      <span className="text-neutral-500">Value</span>
                      <span className="truncate max-w-[280px]" title={detail.verification_token}>{detail.verification_token}</span>
                      <button onClick={() => { navigator.clipboard.writeText(detail.verification_token); toast({ title: 'Copied' }); }} className="text-neutral-500 hover:text-neutral-900">
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
                <Button variant="ghost" onClick={() => setDetail(null)}>Close</Button>
                {!detail.is_primary && (
                  <Button variant="outline" onClick={() => setPrimary(detail)}>
                    Set as primary
                  </Button>
                )}
                <Button variant="ghost" className="text-red-600 hover:text-red-500" onClick={() => deleteDomain(detail)}>
                  Remove
                </Button>
                {detail.verification_status !== 'verified' && (
                  <Button onClick={() => verify(detail)} disabled={verifying === detail.id}>
                    {verifying === detail.id ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RefreshCw className="w-4 h-4 mr-1" />}
                    Verify now
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusPill({ status, icon: Icon }: { status: string; icon: React.ElementType }) {
  const tone = {
    verified: 'text-emerald-300 border-emerald-500/20 bg-emerald-500/10',
    active: 'text-emerald-300 border-emerald-500/20 bg-emerald-500/10',
    pending: 'text-amber-300 border-amber-500/20 bg-amber-500/10',
    failed: 'text-red-300 border-red-500/20 bg-red-500/10',
    provisioning: 'text-sky-300 border-sky-500/20 bg-sky-500/10',
  }[status] ?? 'text-white/60 border-white/10 bg-white/5';
  return (
    <span className={`inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ${tone}`}>
      <Icon className="w-3 h-3" /> {status}
    </span>
  );
}

function StatusPillLight({ status }: { status: string }) {
  const tone = {
    verified: 'text-emerald-700 border-emerald-200 bg-emerald-50',
    pending: 'text-amber-700 border-amber-200 bg-amber-50',
    failed: 'text-red-700 border-red-200 bg-red-50',
  }[status] ?? 'text-neutral-600 border-neutral-200 bg-neutral-50';
  return (
    <span className={`inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ${tone}`}>{status}</span>
  );
}
