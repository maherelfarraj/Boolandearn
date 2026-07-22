'use client';

import { useEffect, useState } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { Users, Mail, UserPlus, ShieldCheck, X, Copy, Check } from 'lucide-react';

interface Member {
  id: string;
  membership_status: string;
  job_title: string | null;
  joined_at: string;
  profile: { id: string; full_name: string | null; phone: string | null } | null;
  roles: Array<{ role_id: string; role: { name: string; code: string } | null }>;
}

interface Invite {
  id: string;
  email: string;
  status: string;
  token: string;
  role_ids: string[];
  created_at: string;
  expires_at: string;
}

interface Role {
  id: string;
  name: string;
  code: string;
  role_scope: string;
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default function TenantTeamPage() {
  const { ctx, refresh } = useTenant();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [openInvite, setOpenInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleIds, setInviteRoleIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!ctx) return;
    void load();
  }, [ctx?.tenantId]);

  async function load() {
    if (!ctx) return;
    const [mRes, iRes, rRes] = await Promise.all([
      supabase
        .from('tenant_memberships')
        .select('id, membership_status, job_title, joined_at, profile:profiles(id, full_name, phone), roles:membership_roles(role_id, role:roles(name, code))')
        .eq('tenant_id', ctx.tenantId)
        .order('joined_at', { ascending: false }),
      supabase
        .from('tenant_invitations')
        .select('id, email, status, token, role_ids, created_at, expires_at')
        .eq('tenant_id', ctx.tenantId)
        .order('created_at', { ascending: false }),
      supabase
        .from('roles')
        .select('id, name, code, role_scope')
        .is('tenant_id', null)
        .in('role_scope', ['tenant', 'branch'])
        .order('role_scope')
        .order('name'),
    ]);
    setMembers((mRes.data ?? []) as any);
    setInvites((iRes.data ?? []) as any);
    setRoles((rRes.data ?? []) as any);
  }

  async function sendInvite() {
    if (!ctx) return;
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;
    setSaving(true);
    const token = randomToken();
    const { data: inviteRow, error } = await supabase.from('tenant_invitations').insert({
      tenant_id: ctx.tenantId,
      email,
      token,
      role_ids: Array.from(inviteRoleIds),
      status: 'pending',
      invited_by_profile_id: (await supabase.auth.getUser()).data.user?.id ?? null,
      default_branch_id: ctx.branchId ?? null,
    }).select('token').single();
    setSaving(false);
    if (error) {
      toast({ title: 'Invite failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'team.invited', entityType: 'invitation', entityId: token, after: { email } });
    const link = `${window.location.origin}/invitations/${inviteRow.token}`;
    setLastInviteLink(link);
    setCopied(false);
    setInviteEmail('');
    setInviteRoleIds(new Set());
    await load();
  }

  async function revokeInvite(inv: Invite) {
    if (!ctx) return;
    if (!confirm(`Revoke invite to ${inv.email}?`)) return;
    const { error } = await supabase.from('tenant_invitations').update({ status: 'revoked' }).eq('id', inv.id);
    if (error) {
      toast({ title: 'Revoke failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'team.invite_revoked', entityType: 'invitation', entityId: inv.id });
    await load();
  }

  async function suspendMember(m: Member) {
    if (!ctx) return;
    const next = m.membership_status === 'active' ? 'suspended' : 'active';
    if (!confirm(`${next === 'suspended' ? 'Suspend' : 'Reactivate'} ${m.profile?.full_name ?? 'this member'}?`)) return;
    const { error } = await supabase.from('tenant_memberships').update({ membership_status: next }).eq('id', m.id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: `team.${next === 'suspended' ? 'suspended' : 'reactivated'}`, entityType: 'membership', entityId: m.id });
    await load();
    await refresh();
  }

  if (!ctx || !members || !invites) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const pendingInvites = invites.filter((i) => i.status === 'pending');

  return (
    <div className="p-8 max-w-5xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Access</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Team & roles</h1>
          <p className="text-sm text-neutral-600 mt-1">
            {members.length} member{members.length === 1 ? '' : 's'} · {pendingInvites.length} pending invite{pendingInvites.length === 1 ? '' : 's'}
          </p>
        </div>
        <Button
          onClick={() => { setOpenInvite(true); setLastInviteLink(null); }}
          className="bg-neutral-900 hover:bg-neutral-800"
        >
          <UserPlus className="w-4 h-4 mr-1.5" /> Invite member
        </Button>
      </header>

      <section className="mb-8">
        <p className="text-xs uppercase tracking-widest text-neutral-500 mb-2">Members</p>
        <div className="rounded-2xl overflow-hidden bg-white border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Member</th>
                <th className="text-left px-5 py-3 font-medium">Roles</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-right px-5 py-3 font-medium">Joined</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-neutral-500 italic">No members yet.</td></tr>
              ) : members.map((m) => (
                <tr key={m.id} className="border-t border-neutral-100 hover:bg-neutral-50 transition">
                  <td className="px-5 py-3">
                    <p className="text-neutral-900 font-medium">{m.profile?.full_name ?? 'Unnamed'}</p>
                    {m.job_title && <p className="text-[11px] text-neutral-500">{m.job_title}</p>}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {m.roles.length === 0 ? (
                        <span className="text-[10px] uppercase tracking-widest text-neutral-400">No roles</span>
                      ) : m.roles.map((r) => (
                        <span key={r.role_id} className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest bg-neutral-100 text-neutral-700 rounded-full px-2 py-0.5">
                          <ShieldCheck className="w-2.5 h-2.5" /> {r.role?.name ?? r.role_id.slice(0, 6)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-[10px] uppercase tracking-widest rounded-full border px-2 py-0.5 ${
                      m.membership_status === 'active' ? 'text-emerald-700 bg-emerald-50 border-emerald-100' :
                      m.membership_status === 'suspended' ? 'text-red-700 bg-red-50 border-red-100' :
                      'text-neutral-600 bg-neutral-50 border-neutral-200'
                    }`}>{m.membership_status}</span>
                  </td>
                  <td className="px-5 py-3 text-right text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                    {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => suspendMember(m)}
                      className="text-xs text-neutral-500 hover:text-neutral-900 transition"
                    >
                      {m.membership_status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <p className="text-xs uppercase tracking-widest text-neutral-500 mb-2">Invitations</p>
        {invites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-10 text-center">
            <Users className="w-5 h-5 text-neutral-400 mx-auto" />
            <p className="text-sm text-neutral-600 mt-2">No invitations sent yet.</p>
          </div>
        ) : (
          <div className="rounded-2xl overflow-hidden bg-white border border-neutral-200">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Email</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Sent</th>
                  <th className="text-right px-5 py-3 font-medium">Expires</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {invites.map((inv) => {
                  const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/invitations/${inv.token}`;
                  const expired = new Date(inv.expires_at) < new Date();
                  return (
                    <tr key={inv.id} className="border-t border-neutral-100 hover:bg-neutral-50 transition">
                      <td className="px-5 py-3">
                        <p className="text-neutral-900 inline-flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-neutral-400" /> {inv.email}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`text-[10px] uppercase tracking-widest rounded-full border px-2 py-0.5 ${
                          inv.status === 'pending' && !expired ? 'text-amber-700 bg-amber-50 border-amber-100' :
                          inv.status === 'accepted' ? 'text-emerald-700 bg-emerald-50 border-emerald-100' :
                          'text-neutral-600 bg-neutral-50 border-neutral-200'
                        }`}>
                          {expired && inv.status === 'pending' ? 'expired' : inv.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-neutral-500 tabular-nums whitespace-nowrap">{new Date(inv.created_at).toLocaleDateString()}</td>
                      <td className="px-5 py-3 text-right text-xs text-neutral-500 tabular-nums whitespace-nowrap">{new Date(inv.expires_at).toLocaleDateString()}</td>
                      <td className="px-5 py-3 text-right">
                        {inv.status === 'pending' && !expired && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => { navigator.clipboard.writeText(link); toast({ title: 'Invitation link copied' }); }}
                              className="text-xs text-neutral-500 hover:text-neutral-900 transition inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" /> Copy link
                            </button>
                            <button
                              onClick={() => revokeInvite(inv)}
                              className="text-xs text-red-600 hover:text-red-700 transition"
                            >
                              Revoke
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={openInvite} onOpenChange={(v) => { setOpenInvite(v); if (!v) setLastInviteLink(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{lastInviteLink ? 'Invitation created' : 'Invite a team member'}</DialogTitle>
          </DialogHeader>
          {lastInviteLink ? (
            <div className="space-y-4">
              <p className="text-sm text-neutral-600">
                Share this link with your team member. They&apos;ll be added when they sign in and open it.
              </p>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs break-all font-mono text-neutral-800">
                {lastInviteLink}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => { navigator.clipboard.writeText(lastInviteLink); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                >
                  {copied ? <><Check className="w-3.5 h-3.5 mr-1.5" /> Copied</> : <><Copy className="w-3.5 h-3.5 mr-1.5" /> Copy link</>}
                </Button>
                <Button onClick={() => setOpenInvite(false)} className="bg-neutral-900 hover:bg-neutral-800">Done</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Email</Label>
                <Input
                  type="email"
                  className="mt-1"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@studio.com"
                />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Assign roles</Label>
                <div className="mt-1 max-h-56 overflow-y-auto rounded-lg border border-neutral-200 divide-y divide-neutral-100">
                  {roles.map((r) => {
                    const on = inviteRoleIds.has(r.id);
                    return (
                      <label key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-neutral-50 cursor-pointer">
                        <div>
                          <p className="text-sm text-neutral-900">{r.name}</p>
                          <p className="text-[10px] uppercase tracking-widest text-neutral-500">{r.role_scope} · {r.code}</p>
                        </div>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => {
                            const next = new Set(inviteRoleIds);
                            if (on) next.delete(r.id); else next.add(r.id);
                            setInviteRoleIds(next);
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setOpenInvite(false)}><X className="w-3.5 h-3.5 mr-1.5" /> Cancel</Button>
                <Button onClick={sendInvite} disabled={saving || !inviteEmail.trim()} className="bg-neutral-900 hover:bg-neutral-800">
                  {saving ? 'Creating…' : 'Create invite link'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
