'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { uploadTenantAsset } from '@/lib/storage';
import { Save, Package as PackageIcon, Upload, Loader2, Github, Unplug } from 'lucide-react';

export default function TenantSettingsPage() {
  const { ctx, refresh } = useTenant();
  const [form, setForm] = useState<any>(null);
  const [modules, setModules] = useState<Array<{ code: string; name: string; enabled: boolean }>>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [githubApiKey, setGithubApiKey] = useState('');
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubUpdatedAt, setGithubUpdatedAt] = useState<string | null>(null);
  const [githubSaving, setGithubSaving] = useState(false);

  useEffect(() => {
    if (!ctx) return;
    setForm({
      name: ctx.tenant.name,
      legal_name: ctx.tenant.legal_name ?? '',
      email: ctx.tenant.email ?? '',
      phone: ctx.tenant.phone ?? '',
      website: ctx.tenant.website ?? '',
      primary_color: ctx.tenant.primary_color ?? '#0f172a',
      accent_color: ctx.tenant.accent_color ?? '#d97706',
      seo_title: (ctx.tenant as any).seo_title ?? '',
      seo_description: (ctx.tenant as any).seo_description ?? '',
      og_image_url: (ctx.tenant as any).og_image_url ?? '',
    });
    setLogoUrl(ctx.tenant.logo_url ?? null);
    (async () => {
      const [{ data: allMods }, { data: tenantMods }, { data: githubSetting }] = await Promise.all([
        supabase.from('modules').select('code, name').order('display_order'),
        supabase.from('tenant_modules').select('module_code, is_enabled').eq('tenant_id', ctx.tenantId),
        supabase
          .from('tenant_settings')
          .select('setting_value, updated_at')
          .eq('tenant_id', ctx.tenantId)
          .eq('setting_group', 'integrations')
          .eq('setting_key', 'github')
          .maybeSingle(),
      ]);
      const enabled = new Map<string, boolean>();
      for (const m of (tenantMods ?? []) as any[]) enabled.set(m.module_code, m.is_enabled);
      setModules(((allMods ?? []) as any[]).map((m) => ({ code: m.code, name: m.name, enabled: !!enabled.get(m.code) })));
      const apiKey = (githubSetting as any)?.setting_value?.apiKey;
      setGithubConnected(typeof apiKey === 'string' && apiKey.trim().length > 0);
      setGithubUpdatedAt((githubSetting as any)?.updated_at ?? null);
      setGithubApiKey('');
    })();
  }, [ctx]);

  if (!ctx || !form) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  async function saveProfile() {
    setSaving(true);
    const before = { name: ctx!.tenant.name, email: ctx!.tenant.email };
    const { error } = await supabase.from('tenants').update(form).eq('id', ctx!.tenantId);
    setSaving(false);
    if (error) {
      toast({ title: 'Could not save', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx!.tenantId, action: 'tenant.settings_updated', entityType: 'tenant', entityId: ctx!.tenantId, before, after: form });
    await refresh();
    toast({ title: 'Settings saved' });
  }

  async function toggleModule(code: string, next: boolean) {
    const { error } = await supabase.from('tenant_modules').upsert({
      tenant_id: ctx!.tenantId,
      module_code: code,
      is_enabled: next,
    }, { onConflict: 'tenant_id,module_code' });
    if (error) {
      toast({ title: 'Could not update module', description: error.message, variant: 'destructive' });
      return;
    }
    setModules((m) => m.map((mm) => mm.code === code ? { ...mm, enabled: next } : mm));
    await writeAudit({ tenantId: ctx!.tenantId, action: `tenant.module_${next ? 'enabled' : 'disabled'}`, entityType: 'module', entityId: code });
    await refresh();
  }

  async function handleLogoUpload(file: File) {
    setUploading(true);
    try {
      const { url } = await uploadTenantAsset(ctx!.tenantId, 'logos', file);
      const { error } = await supabase.from('tenants').update({ logo_url: url }).eq('id', ctx!.tenantId);
      if (error) throw error;
      setLogoUrl(url);
      await writeAudit({ tenantId: ctx!.tenantId, action: 'tenant.logo_updated', entityType: 'tenant', entityId: ctx!.tenantId, after: { logo_url: url } });
      await refresh();
      toast({ title: 'Logo updated' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  }

  async function removeLogo() {
    const { error } = await supabase.from('tenants').update({ logo_url: null }).eq('id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Could not remove logo', description: error.message, variant: 'destructive' });
      return;
    }
    setLogoUrl(null);
    await writeAudit({ tenantId: ctx!.tenantId, action: 'tenant.logo_removed', entityType: 'tenant', entityId: ctx!.tenantId });
    await refresh();
  }

  async function saveGitHubConnection() {
    const apiKey = githubApiKey.trim();
    if (!apiKey) {
      toast({ title: 'API key required', description: 'Enter a GitHub API key such as ghp_... to continue.' });
      return;
    }
    const actionTitle = githubConnected ? 'GitHub key updated' : 'GitHub connected';
    const requestedAt = new Date().toISOString();
    setGithubSaving(true);
    const { data, error } = await supabase.from('tenant_settings').upsert({
      tenant_id: ctx!.tenantId,
      setting_group: 'integrations',
      setting_key: 'github',
      setting_value: {
        apiKey,
        provider: 'github',
      },
    }, { onConflict: 'tenant_id,setting_group,setting_key' }).select('updated_at').maybeSingle();
    setGithubSaving(false);
    if (error) {
      toast({ title: 'Could not connect GitHub', description: error?.message ?? 'Please try again.', variant: 'destructive' });
      return;
    }
    setGithubConnected(true);
    setGithubUpdatedAt(data?.updated_at ?? requestedAt);
    setGithubApiKey('');
    await writeAudit({
      tenantId: ctx!.tenantId,
      action: 'tenant.integration_connected',
      entityType: 'integration',
      entityId: 'github',
      after: { provider: 'github', connected: true },
    });
    toast({ title: actionTitle });
  }

  async function disconnectGitHub() {
    setGithubSaving(true);
    const { error } = await supabase
      .from('tenant_settings')
      .delete()
      .eq('tenant_id', ctx!.tenantId)
      .eq('setting_group', 'integrations')
      .eq('setting_key', 'github');
    setGithubSaving(false);
    if (error) {
      toast({ title: 'Could not disconnect GitHub', description: error.message, variant: 'destructive' });
      return;
    }
    setGithubConnected(false);
    setGithubUpdatedAt(null);
    setGithubApiKey('');
    await writeAudit({
      tenantId: ctx!.tenantId,
      action: 'tenant.integration_disconnected',
      entityType: 'integration',
      entityId: 'github',
      after: { provider: 'github', connected: false },
    });
    toast({ title: 'GitHub disconnected' });
  }

  return (
    <div className="p-8 max-w-4xl">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Configuration</p>
        <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Workspace settings</h1>
      </header>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6">
        <p className="text-sm font-semibold text-neutral-900 mb-4">Logo</p>
        <div className="flex items-center gap-6">
          <div className="w-24 h-24 rounded-2xl bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              <span className="text-[11px] text-neutral-400 uppercase tracking-widest">No logo</span>
            )}
          </div>
          <div className="flex-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-neutral-900 border border-neutral-200 rounded-lg px-3 py-2 hover:bg-neutral-50 transition">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'Uploading' : logoUrl ? 'Replace logo' : 'Upload logo'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoUpload(f);
                  e.target.value = '';
                }}
              />
            </label>
            {logoUrl && (
              <button onClick={removeLogo} className="ml-2 text-xs text-neutral-500 hover:text-neutral-900 underline">
                Remove
              </button>
            )}
            <p className="text-xs text-neutral-500 mt-2">PNG, JPG, or SVG. Max 5&nbsp;MB. Displayed on the public booking page.</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6">
        <p className="text-sm font-semibold text-neutral-900 mb-4">Business profile</p>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Display name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Legal name">
            <Input value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Website">
            <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          </Field>
        </div>
        <Separator className="my-6" />
        <p className="text-sm font-semibold text-neutral-900 mb-4">Brand</p>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Primary color">
            <div className="flex items-center gap-2">
              <input type="color" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} className="w-10 h-10 rounded-lg border border-neutral-200" />
              <Input value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} />
            </div>
          </Field>
          <Field label="Accent color">
            <div className="flex items-center gap-2">
              <input type="color" value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} className="w-10 h-10 rounded-lg border border-neutral-200" />
              <Input value={form.accent_color} onChange={(e) => setForm({ ...form, accent_color: e.target.value })} />
            </div>
          </Field>
        </div>
        <div className="mt-6 flex justify-end">
          <Button onClick={saveProfile} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800">
            <Save className="w-4 h-4 mr-1.5" /> Save profile
          </Button>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6">
        <p className="text-sm font-semibold text-neutral-900 mb-1">Search & sharing</p>
        <p className="text-xs text-neutral-500 mb-4">How your booking page appears in Google and when shared on social.</p>
        <div className="space-y-4">
          <Field label="Meta title">
            <Input value={form.seo_title} maxLength={70} onChange={(e) => setForm({ ...form, seo_title: e.target.value })} placeholder={form.name} />
            <p className="text-[10px] text-neutral-500 mt-1 tabular-nums">{(form.seo_title || '').length}/70 characters</p>
          </Field>
          <Field label="Meta description">
            <textarea rows={3} value={form.seo_description} maxLength={160} onChange={(e) => setForm({ ...form, seo_description: e.target.value })} placeholder="Book relaxing treatments and premium care in minutes." className="w-full rounded-md border border-neutral-200 px-3 py-2 text-sm" />
            <p className="text-[10px] text-neutral-500 mt-1 tabular-nums">{(form.seo_description || '').length}/160 characters</p>
          </Field>
          <Field label="Social share image URL">
            <Input value={form.og_image_url} onChange={(e) => setForm({ ...form, og_image_url: e.target.value })} placeholder="https://…/og.jpg" />
            <p className="text-[10px] text-neutral-500 mt-1">Recommended 1200×630px. Leave blank to fall back to your logo.</p>
          </Field>
        </div>
        <div className="mt-6 flex justify-end">
          <Button onClick={saveProfile} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800">
            <Save className="w-4 h-4 mr-1.5" /> Save SEO
          </Button>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900">Connect GitHub</p>
            <p className="text-xs text-neutral-500 mt-1">Enter your API key to connect to GitHub.</p>
          </div>
          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium border ${githubConnected ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-neutral-200 bg-neutral-100 text-neutral-600'}`}>
            {githubConnected ? 'Connected' : 'Not connected'}
          </span>
        </div>
        <div className="grid md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
          <Field label="API key">
            <div className="space-y-2">
              <div className="relative">
                <Github className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="password"
                  value={githubApiKey}
                  onChange={(e) => setGithubApiKey(e.target.value)}
                  placeholder={githubConnected ? 'Enter a new GitHub API key' : 'ghp_••••••••••••••••'}
                  className="pl-9"
                />
              </div>
              <p className="text-[11px] text-neutral-500">
                {githubUpdatedAt && githubConnected ? `Last updated ${format(parseISO(githubUpdatedAt), 'PPP p')}.` : 'Your key is only used for this workspace integration.'}
              </p>
            </div>
          </Field>
          <div className="flex gap-2">
            {githubConnected && (
              <Button type="button" variant="outline" onClick={disconnectGitHub} disabled={githubSaving}>
                {githubSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unplug className="w-4 h-4 mr-1.5" />}
                Disconnect
              </Button>
            )}
            <Button type="button" onClick={saveGitHubConnection} disabled={githubSaving} className="bg-neutral-900 hover:bg-neutral-800">
              {githubSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Github className="w-4 h-4 mr-1.5" />}
              {githubConnected ? 'Update key' : 'Connect GitHub'}
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6">
        <p className="text-xs text-neutral-500 mb-4">Toggle capability on this workspace. Modules gated by your plan cannot be disabled without downgrading.</p>
        <ul className="divide-y divide-neutral-100">
          {modules.map((m) => (
            <li key={m.code} className="py-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center">
                  <PackageIcon className="w-4 h-4 text-neutral-600" />
                </div>
                <div>
                  <p className="text-sm text-neutral-900 font-medium">{m.name}</p>
                  <p className="text-[11px] text-neutral-500 uppercase tracking-widest">{m.code}</p>
                </div>
              </div>
              <button
                onClick={() => toggleModule(m.code, !m.enabled)}
                className={`w-11 h-6 rounded-full relative transition ${m.enabled ? 'bg-emerald-500' : 'bg-neutral-300'}`}
                aria-label={`Toggle ${m.name}`}
              >
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${m.enabled ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-widest text-neutral-500">{label}</Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
