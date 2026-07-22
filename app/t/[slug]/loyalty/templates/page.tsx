'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  FileText, Check, Loader2, Sparkles,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';

interface LoyaltyTemplate {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  industry: string | null;
  points_per_currency: number;
  points_per_visit: number;
  welcome_bonus: number;
  expiry_days: number;
  is_recommended: boolean | null;
}

export default function TemplatesPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyTarget, setApplyTarget] = useState<LoyaltyTemplate | null>(null);
  const [applying, setApplying] = useState(false);
  const [appliedId, setAppliedId] = useState<string | null>(null);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_templates')
      .select('*')
      .order('is_recommended', { ascending: false });
    if (error) {
      toast({ title: 'Error loading templates', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyTemplate[]);
    }
    // Check if program already references a template
    const { data: prog } = await supabase
      .from('loyalty_programs')
      .select('setup_template')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();
    if (prog?.setup_template) setAppliedId(prog.setup_template);
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  async function applyTemplate() {
    if (!applyTarget || !ctx?.tenantId) return;
    setApplying(true);
    const { error } = await supabase
      .from('loyalty_programs')
      .update({
        setup_template: applyTarget.id,
        points_per_currency: applyTarget.points_per_currency,
        points_per_visit: applyTarget.points_per_visit,
        welcome_bonus: applyTarget.welcome_bonus,
        standard_expiry_days: applyTarget.expiry_days,
      })
      .eq('tenant_id', ctx.tenantId);
    setApplying(false);
    if (error) {
      toast({ title: 'Failed to apply template', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Template applied', description: `${applyTarget.name} settings applied to your program.` });
    setAppliedId(applyTarget.id);
    setApplyTarget(null);
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Loyalty Templates</h1>
          <p className="text-sm text-neutral-500">Pre-built program configurations you can apply to your loyalty program.</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-52 rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <FileText className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No templates available</h3>
            <p className="text-sm text-neutral-500 mt-1">Platform templates will appear here once published.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((t) => {
              const isApplied = appliedId === t.id;
              return (
                <div key={t.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3 flex flex-col">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-lg bg-neutral-100 flex items-center justify-center">
                        <FileText className="w-4 h-4 text-neutral-500" />
                      </div>
                      <div>
                        <h3 className="font-medium text-neutral-900">{t.name}</h3>
                        {t.industry && <span className="text-xs text-neutral-500">{t.industry}</span>}
                      </div>
                    </div>
                    {t.is_recommended && (
                      <Badge className="gap-1 text-xs"><Sparkles className="w-3 h-3" />Recommended</Badge>
                    )}
                  </div>
                  {t.description && <p className="text-sm text-neutral-500 line-clamp-3">{t.description}</p>}
                  <div className="grid grid-cols-2 gap-2 text-xs text-neutral-600 pt-1">
                    <div className="rounded-lg bg-neutral-50 px-2.5 py-1.5">
                      <div className="text-neutral-400">Points / $1</div>
                      <div className="font-semibold text-neutral-900">{t.points_per_currency}</div>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2.5 py-1.5">
                      <div className="text-neutral-400">Points / visit</div>
                      <div className="font-semibold text-neutral-900">{t.points_per_visit}</div>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2.5 py-1.5">
                      <div className="text-neutral-400">Welcome bonus</div>
                      <div className="font-semibold text-neutral-900">{t.welcome_bonus}</div>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2.5 py-1.5">
                      <div className="text-neutral-400">Expiry</div>
                      <div className="font-semibold text-neutral-900">{t.expiry_days ? `${t.expiry_days}d` : 'Never'}</div>
                    </div>
                  </div>
                  <div className="pt-1 mt-auto">
                    {isApplied ? (
                      <Button variant="outline" disabled className="w-full gap-2">
                        <Check className="w-4 h-4 text-green-600" /> Applied
                      </Button>
                    ) : (
                      <Button variant="outline" className="w-full" onClick={() => setApplyTarget(t)}>
                        Apply template
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!applyTarget} onOpenChange={(o) => !o && setApplyTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Apply "{applyTarget?.name}"?</DialogTitle>
            <DialogDescription>
              This will update your loyalty program's earning rates, welcome bonus, and expiry settings to match this template. Existing member balances will not be affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApplyTarget(null)}>Cancel</Button>
            <Button onClick={applyTemplate} disabled={applying}>
              {applying && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Apply template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
