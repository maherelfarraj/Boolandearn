'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/hooks/use-toast';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Building2,
  MapPin,
  Package as PackageIcon,
  Sparkles,
  Rocket,
  LayoutTemplate,
} from 'lucide-react';

type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const BUSINESS_TYPES = [
  { code: 'beauty_center', label: 'Beauty center' },
  { code: 'salon', label: 'Salon' },
  { code: 'spa', label: 'Spa' },
  { code: 'clinic', label: 'Clinic' },
  { code: 'gym', label: 'Gym' },
  { code: 'fitness_studio', label: 'Fitness studio' },
  { code: 'wellness_center', label: 'Wellness center' },
  { code: 'other', label: 'Other' },
];

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'EGP', 'CAD', 'AUD'];
const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'Arabic' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
];

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export default function OnboardingPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const [submitting, setSubmitting] = useState(false);

  const [tenant, setTenant] = useState({
    name: '',
    legal_name: '',
    slug: '',
    slugTouched: false,
    business_type: 'beauty_center',
    country_code: '',
    default_currency: 'USD',
    default_language: 'en',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    email: '',
    phone: '',
    website: '',
    primary_color: '#0f172a',
    accent_color: '#d97706',
  });

  const [branch, setBranch] = useState({
    name: 'Headquarters',
    code: 'HQ',
    city: '',
    country_code: '',
    phone: '',
    email: '',
  });

  const [plans, setPlans] = useState<any[]>([]);
  const [modules, setModules] = useState<any[]>([]);
  const [planCode, setPlanCode] = useState<string>('');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [selectedModules, setSelectedModules] = useState<Set<string>>(new Set());
  const [loyaltyTemplate, setLoyaltyTemplate] = useState<string>('basic_points');
  const [landingPage, setLandingPage] = useState<{ enabled: boolean; templateKey: string; themeOverrides: Record<string, unknown> }>({
    enabled: true,
    templateKey: 'universal',
    themeOverrides: {},
  });
  const [landingTemplates, setLandingTemplates] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      const [plansRes, modsRes, lpRes] = await Promise.all([
        supabase.from('subscription_plans').select('*').eq('is_active', true).order('display_order'),
        supabase.from('modules').select('*').eq('is_active', true).order('display_order'),
        supabase.from('landing_page_templates').select('*').eq('is_active', true).order('sort_order'),
      ]);
      setPlans(plansRes.data ?? []);
      setModules(modsRes.data ?? []);
      setLandingTemplates(lpRes.data ?? []);
      if (plansRes.data && plansRes.data.length > 0) {
        const growth = plansRes.data.find((p: any) => p.code === 'growth') ?? plansRes.data[0];
        setPlanCode(growth.code);
      }
    })();
  }, []);

  useEffect(() => {
    if (!planCode) return;
    (async () => {
      const { data: plan } = await supabase.from('subscription_plans').select('id').eq('code', planCode).maybeSingle();
      if (!plan) return;
      const { data: pmods } = await supabase
        .from('plan_modules')
        .select('module_code, is_included')
        .eq('plan_id', plan.id)
        .eq('is_included', true);
      setSelectedModules(new Set(((pmods ?? []) as any[]).map((m) => m.module_code)));
    })();
  }, [planCode]);

  const selectedPlan = useMemo(() => plans.find((p) => p.code === planCode), [plans, planCode]);

  if (authLoading) {
    return <div className="min-h-screen bg-neutral-50 p-8"><Skeleton className="h-96 rounded-2xl" /></div>;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-xl font-semibold">Sign in required</h1>
          <p className="text-sm text-neutral-600">Create a Book&amp;Earn account before setting up a workspace.</p>
          <Link href="/" className="text-neutral-900 underline underline-offset-4">Back home</Link>
        </div>
      </div>
    );
  }

  function updateName(v: string) {
    setTenant((t) => ({ ...t, name: v, slug: t.slugTouched ? t.slug : slugify(v) }));
  }
  function updateSlug(v: string) {
    setTenant((t) => ({ ...t, slug: slugify(v), slugTouched: true }));
  }

  function toggleModule(code: string) {
    setSelectedModules((s) => {
      const n = new Set(s);
      if (n.has(code)) n.delete(code); else n.add(code);
      return n;
    });
  }

  const canNextFrom0 = tenant.name.trim().length > 1 && tenant.slug.length > 1;
  const canNextFrom1 = branch.name.trim().length > 0;
  const canNextFrom2 = !!planCode;

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error('No session');

      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-tenant`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tenant: {
            name: tenant.name,
            legal_name: tenant.legal_name || null,
            slug: tenant.slug,
            business_type: tenant.business_type,
            country_code: tenant.country_code || null,
            default_currency: tenant.default_currency,
            default_language: tenant.default_language,
            timezone: tenant.timezone,
            email: tenant.email || null,
            phone: tenant.phone || null,
            website: tenant.website || null,
            primary_color: tenant.primary_color,
            accent_color: tenant.accent_color,
          },
          branch: {
            name: branch.name,
            code: branch.code,
            city: branch.city || null,
            country_code: branch.country_code || tenant.country_code || null,
            phone: branch.phone || null,
            email: branch.email || null,
            timezone: tenant.timezone,
          },
          planCode,
          billingCycle,
          moduleCodes: Array.from(selectedModules),
          loyaltyTemplate,
          landingPage: {
            enabled: landingPage.enabled,
            templateKey: landingPage.templateKey,
            themeOverrides: landingPage.themeOverrides,
          },
        }),
      });

      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? 'create_failed');

      toast({ title: 'Workspace created', description: 'Redirecting to your new tenant.' });
      router.push(`/t/${tenant.slug}`);
    } catch (err) {
      setSubmitting(false);
      toast({
        title: 'Could not create workspace',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    }
  }

  const steps = ['Business', 'First location', 'Plan', 'Modules', 'Loyalty', 'Landing page', 'Launch'];

  return (
    <div className="min-h-screen bg-gradient-to-b from-neutral-50 to-white">
      <header className="border-b border-neutral-200 bg-white/70 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="text-sm font-semibold text-neutral-900">
            Book<span className="text-amber-600">&amp;</span>Earn
          </Link>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Onboarding</p>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-10">
        <ol className="flex items-center gap-2 mb-8">
          {steps.map((label, i) => (
            <li key={label} className="flex items-center gap-2 text-xs">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                i < step ? 'bg-emerald-500 border-emerald-500 text-white' :
                i === step ? 'bg-neutral-900 border-neutral-900 text-white' :
                'bg-white border-neutral-200 text-neutral-500'
              }`}>
                {i < step ? <Check className="w-3 h-3" /> : i + 1}
              </span>
              <span className={i === step ? 'text-neutral-900 font-medium' : 'text-neutral-500'}>{label}</span>
              {i < steps.length - 1 && <span className="text-neutral-300">/</span>}
            </li>
          ))}
        </ol>

        <div className="rounded-3xl bg-white border border-neutral-200 shadow-sm p-8 md:p-10">
          {step === 0 && (
            <SlideBusiness
              tenant={tenant}
              onName={updateName}
              onSlug={updateSlug}
              onField={(k: string, v: any) => setTenant((t) => ({ ...t, [k]: v }))}
            />
          )}
          {step === 1 && <SlideBranch branch={branch} onField={(k: string, v: any) => setBranch((b) => ({ ...b, [k]: v }))} />}
          {step === 2 && (
            <SlidePlan
              plans={plans}
              planCode={planCode}
              billingCycle={billingCycle}
              onSelectPlan={setPlanCode}
              onCycle={setBillingCycle}
            />
          )}
          {step === 3 && (
            <SlideModules modules={modules} selected={selectedModules} onToggle={toggleModule} />
          )}
          {step === 4 && (
            <SlideLoyalty selected={loyaltyTemplate} onSelect={setLoyaltyTemplate} />
          )}
          {step === 5 && (
            <SlideLandingPage
              enabled={landingPage.enabled}
              templateKey={landingPage.templateKey}
              templates={landingTemplates}
              businessType={tenant.business_type}
              primaryColor={tenant.primary_color}
              accentColor={tenant.accent_color}
              onToggle={(enabled) => setLandingPage((p) => ({ ...p, enabled }))}
              onSelectTemplate={(templateKey) => setLandingPage((p) => ({ ...p, templateKey }))}
              onThemeOverride={(key, value) => setLandingPage((p) => ({ ...p, themeOverrides: { ...p.themeOverrides, [key]: value } }))}
            />
          )}
          {step === 6 && (
            <SlideReview
              tenant={tenant}
              branch={branch}
              plan={selectedPlan}
              billingCycle={billingCycle}
              selectedModules={selectedModules}
              loyaltyTemplate={loyaltyTemplate}
              landingPage={landingPage}
            />
          )}
        </div>

        <div className="flex items-center justify-between mt-6">
          <Button
            variant="outline"
            onClick={() => setStep((s) => (Math.max(0, s - 1)) as Step)}
            disabled={step === 0}
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Back
          </Button>

          {step < 6 ? (
            <Button
              onClick={() => setStep((s) => (Math.min(6, s + 1)) as Step)}
              disabled={
                (step === 0 && !canNextFrom0) ||
                (step === 1 && !canNextFrom1) ||
                (step === 2 && !canNextFrom2)
              }
              className="bg-neutral-900 hover:bg-neutral-800"
            >
              Continue <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          ) : (
            <Button onClick={submit} disabled={submitting} className="bg-emerald-600 hover:bg-emerald-500 text-white">
              {submitting ? 'Launching…' : <>Launch workspace <Rocket className="w-4 h-4 ml-1.5" /></>}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function SlideBusiness({ tenant, onName, onSlug, onField }: any) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <Building2 className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 1</p>
          <h2 className="text-xl font-semibold text-neutral-900">Tell us about your business</h2>
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="Business name" required>
          <Input value={tenant.name} onChange={(e) => onName(e.target.value)} placeholder="Aurea Beauty" />
        </Field>
        <Field label="Workspace slug" required hint="Your customer booking URL: /book/<slug>">
          <Input value={tenant.slug} onChange={(e) => onSlug(e.target.value)} placeholder="aurea-beauty" />
        </Field>
        <Field label="Legal name">
          <Input value={tenant.legal_name} onChange={(e) => onField('legal_name', e.target.value)} placeholder="Aurea Beauty Ltd." />
        </Field>
        <Field label="Business type">
          <select
            value={tenant.business_type}
            onChange={(e) => onField('business_type', e.target.value)}
            className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm"
          >
            {BUSINESS_TYPES.map((b) => <option key={b.code} value={b.code}>{b.label}</option>)}
          </select>
        </Field>
        <Field label="Currency">
          <select
            value={tenant.default_currency}
            onChange={(e) => onField('default_currency', e.target.value)}
            className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm"
          >
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Language">
          <select
            value={tenant.default_language}
            onChange={(e) => onField('default_language', e.target.value)}
            className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm"
          >
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </Field>
        <Field label="Country (ISO-2)">
          <Input value={tenant.country_code} onChange={(e) => onField('country_code', e.target.value.toUpperCase().slice(0, 2))} placeholder="US" />
        </Field>
        <Field label="Timezone">
          <Input value={tenant.timezone} onChange={(e) => onField('timezone', e.target.value)} placeholder="America/New_York" />
        </Field>
        <Field label="Contact email">
          <Input type="email" value={tenant.email} onChange={(e) => onField('email', e.target.value)} placeholder="hello@aurea.com" />
        </Field>
        <Field label="Phone">
          <Input value={tenant.phone} onChange={(e) => onField('phone', e.target.value)} placeholder="+1 (555) 123 4567" />
        </Field>
        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <Field label="Primary color">
            <div className="flex items-center gap-2">
              <input type="color" value={tenant.primary_color} onChange={(e) => onField('primary_color', e.target.value)} className="w-10 h-10 rounded-lg border border-neutral-200" />
              <Input value={tenant.primary_color} onChange={(e) => onField('primary_color', e.target.value)} />
            </div>
          </Field>
          <Field label="Accent color">
            <div className="flex items-center gap-2">
              <input type="color" value={tenant.accent_color} onChange={(e) => onField('accent_color', e.target.value)} className="w-10 h-10 rounded-lg border border-neutral-200" />
              <Input value={tenant.accent_color} onChange={(e) => onField('accent_color', e.target.value)} />
            </div>
          </Field>
        </div>
      </div>
    </div>
  );
}

function SlideBranch({ branch, onField }: any) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <MapPin className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 2</p>
          <h2 className="text-xl font-semibold text-neutral-900">Add your first location</h2>
          <p className="text-sm text-neutral-500 mt-1">You can add more branches later from Settings.</p>
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="Location name" required>
          <Input value={branch.name} onChange={(e) => onField('name', e.target.value)} placeholder="Downtown flagship" />
        </Field>
        <Field label="Location code">
          <Input value={branch.code} onChange={(e) => onField('code', e.target.value.toUpperCase().slice(0, 12))} placeholder="HQ" />
        </Field>
        <Field label="City">
          <Input value={branch.city} onChange={(e) => onField('city', e.target.value)} placeholder="New York" />
        </Field>
        <Field label="Country (ISO-2)">
          <Input value={branch.country_code} onChange={(e) => onField('country_code', e.target.value.toUpperCase().slice(0, 2))} placeholder="US" />
        </Field>
        <Field label="Phone">
          <Input value={branch.phone} onChange={(e) => onField('phone', e.target.value)} placeholder="+1 (555) 000 0000" />
        </Field>
        <Field label="Location email">
          <Input type="email" value={branch.email} onChange={(e) => onField('email', e.target.value)} placeholder="downtown@aurea.com" />
        </Field>
      </div>
    </div>
  );
}

function SlidePlan({ plans, planCode, billingCycle, onSelectPlan, onCycle }: any) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <PackageIcon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 3</p>
          <h2 className="text-xl font-semibold text-neutral-900">Choose your plan</h2>
          <p className="text-sm text-neutral-500 mt-1">Every plan starts with a free trial. Upgrade or switch anytime.</p>
        </div>
      </div>

      <div className="inline-flex items-center bg-neutral-100 rounded-full p-1 mb-6">
        {(['monthly', 'annual'] as const).map((c) => (
          <button
            key={c}
            onClick={() => onCycle(c)}
            className={`px-4 py-1.5 text-xs uppercase tracking-widest rounded-full transition ${
              billingCycle === c ? 'bg-white shadow text-neutral-900' : 'text-neutral-500'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
        {plans.map((p: any) => {
          const active = planCode === p.code;
          const price = billingCycle === 'annual' ? p.annual_price : p.monthly_price;
          return (
            <button
              key={p.id}
              onClick={() => onSelectPlan(p.code)}
              className={`text-left rounded-2xl p-5 border-2 transition ${
                active ? 'border-neutral-900 bg-neutral-50 shadow-sm' : 'border-neutral-200 bg-white hover:border-neutral-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="font-semibold text-neutral-900">{p.name}</p>
                {active && <Check className="w-4 h-4 text-emerald-600" />}
              </div>
              {p.description && <p className="text-xs text-neutral-500 mt-2">{p.description}</p>}
              <p className="mt-4 text-3xl font-semibold tabular-nums text-neutral-900">${price}</p>
              <p className="text-xs text-neutral-500">/{billingCycle === 'annual' ? 'yr' : 'mo'} · {p.trial_days ?? 0} day trial</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SlideModules({ modules, selected, onToggle }: any) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 4</p>
          <h2 className="text-xl font-semibold text-neutral-900">Turn on modules</h2>
          <p className="text-sm text-neutral-500 mt-1">Enable the capabilities you need. You can adjust anytime from Settings.</p>
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-2">
        {modules.map((m: any) => {
          const isOn = selected.has(m.code);
          return (
            <button
              key={m.code}
              onClick={() => onToggle(m.code)}
              className={`text-left rounded-xl p-4 border transition flex items-start justify-between gap-4 ${
                isOn ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-neutral-200 hover:border-neutral-400'
              }`}
            >
              <div>
                <p className="text-sm font-medium text-neutral-900">{m.name}</p>
                {m.description && <p className="text-xs text-neutral-500 mt-1 leading-relaxed">{m.description}</p>}
              </div>
              <div className={`w-9 h-5 rounded-full relative transition-colors flex-shrink-0 mt-0.5 ${isOn ? 'bg-emerald-500' : 'bg-neutral-300'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${isOn ? 'left-[18px]' : 'left-0.5'}`} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SlideLoyalty({ selected, onSelect }: { selected: string; onSelect: (v: string) => void }) {
  const templates = [
    { key: 'basic_points', name: 'Basic Points', desc: 'Earn 1 point per dollar spent. Simple and effective.' },
    { key: 'visit_rewards', name: 'Visit Rewards', desc: 'Earn points per visit plus bonus points for frequent visits.' },
    { key: 'tiered_membership', name: 'Tiered Membership', desc: 'Multi-tier program with increasing perks and multipliers.' },
    { key: 'gamified', name: 'Gamified', desc: 'Points, badges, challenges, and streaks for maximum engagement.' },
    { key: 'clinic', name: 'Clinic', desc: 'Healthcare-focused with treatment packages and referral bonuses.' },
    { key: 'spa', name: 'Spa', desc: 'Relaxation-focused with service upgrades and birthday rewards.' },
    { key: 'none', name: 'Skip for now', desc: 'Set up loyalty later from your dashboard.' },
  ];
  return (
    <div>
      <p className="text-xs uppercase tracking-widest text-neutral-500">Step 5</p>
      <h2 className="text-xl font-semibold text-neutral-900 mt-1">Choose your loyalty program</h2>
      <p className="text-sm text-neutral-500 mt-1">Select a template to pre-configure your rewards program. You can customize everything later.</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-6">
        {templates.map((t) => (
          <button
            key={t.key}
            onClick={() => onSelect(t.key)}
            className={`text-left rounded-xl border p-4 transition ${selected === t.key ? 'border-amber-400 bg-amber-50 ring-2 ring-amber-200' : 'border-neutral-200 hover:border-neutral-300 bg-white'}`}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-neutral-900">{t.name}</p>
              {selected === t.key && <span className="text-amber-600 text-sm">✓</span>}
            </div>
            <p className="text-xs text-neutral-500 mt-1">{t.desc}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function SlideLandingPage({ enabled, templateKey, templates, businessType, primaryColor, accentColor, onToggle, onSelectTemplate, onThemeOverride }: {
  enabled: boolean;
  templateKey: string;
  templates: any[];
  businessType: string;
  primaryColor: string;
  accentColor: string;
  onToggle: (v: boolean) => void;
  onSelectTemplate: (v: string) => void;
  onThemeOverride: (key: string, value: string) => void;
}) {
  const matched = templates.filter((t) => t.business_type === businessType || t.template_key === 'universal');
  const selected = matched.find((t) => t.template_key === templateKey) ?? matched[0];
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <LayoutTemplate className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 6</p>
          <h2 className="text-xl font-semibold text-neutral-900">Landing page</h2>
          <p className="text-sm text-neutral-500 mt-1">Generate a customer-facing page with a hero, services, team, and more.</p>
        </div>
      </div>

      <div className={`rounded-2xl border p-5 transition-colors ${enabled ? 'border-neutral-900 bg-neutral-50' : 'border-neutral-200'}`}>
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-neutral-900">Generate a landing page for this business</p>
            <p className="text-xs text-neutral-500 mt-0.5">Creates a customizable page at /business/{'<slug>'} that customers can browse and book from. You can edit it anytime after launch.</p>
          </div>
          <button
            onClick={() => onToggle(!enabled)}
            className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${enabled ? 'bg-emerald-500' : 'bg-neutral-200'}`}
          >
            <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>
      </div>

      {enabled && matched.length > 0 && (
        <div className="mt-5 space-y-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500 mb-3">Choose a template</p>
            <div className="grid sm:grid-cols-2 gap-3">
              {matched.map((t) => {
                const isSelected = t.template_key === templateKey;
                return (
                  <button
                    key={t.template_key}
                    onClick={() => onSelectTemplate(t.template_key)}
                    className={`text-left rounded-xl border p-4 transition ${isSelected ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900' : 'border-neutral-200 hover:border-neutral-300'}`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-neutral-900">{t.name}</p>
                      {isSelected && <Check className="w-4 h-4 text-neutral-900" />}
                    </div>
                    {t.description && <p className="text-xs text-neutral-500 mt-1">{t.description}</p>}
                    <p className="text-[10px] uppercase tracking-widest text-neutral-400 mt-2">
                      {(t.default_blocks as any[]).filter((b) => b.enabled).length} sections
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {selected && (
            <div className="rounded-xl border border-neutral-200 p-4">
              <p className="text-xs uppercase tracking-widest text-neutral-500 mb-3">Sections included</p>
              <div className="flex flex-wrap gap-1.5">
                {(selected.default_blocks as any[]).filter((b) => b.enabled).map((b, i) => (
                  <span key={i} className="text-[10px] uppercase tracking-widest bg-neutral-100 text-neutral-700 rounded-full px-2 py-0.5">
                    {b.type.replace('_', ' ')}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-neutral-200 p-4 space-y-3">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Theme overrides</p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-xs text-neutral-600">Primary color</Label>
                <div className="flex items-center gap-2 mt-1">
                  <input
                    type="color"
                    value={primaryColor || '#1c1917'}
                    onChange={(e) => onThemeOverride('primary_color', e.target.value)}
                    className="w-9 h-9 rounded cursor-pointer border border-neutral-200"
                  />
                  <span className="text-xs font-mono text-neutral-500">{primaryColor || '#1c1917'}</span>
                </div>
              </div>
              <div>
                <Label className="text-xs text-neutral-600">Accent color</Label>
                <div className="flex items-center gap-2 mt-1">
                  <input
                    type="color"
                    value={accentColor || '#a8a29e'}
                    onChange={(e) => onThemeOverride('accent_color', e.target.value)}
                    className="w-9 h-9 rounded cursor-pointer border border-neutral-200"
                  />
                  <span className="text-xs font-mono text-neutral-500">{accentColor || '#a8a29e'}</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-neutral-400">These inherit from your business colors. You can change them anytime in the landing page builder.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function SlideReview({ tenant, branch, plan, billingCycle, selectedModules, loyaltyTemplate, landingPage }: any) {
  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-2xl bg-neutral-900 text-white flex items-center justify-center">
          <Rocket className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Step 7</p>
          <h2 className="text-xl font-semibold text-neutral-900">Ready to launch</h2>
          <p className="text-sm text-neutral-500 mt-1">Review below then start your trial.</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Business">
          <Line label="Name" value={tenant.name} />
          <Line label="Slug" value={`/${tenant.slug}`} />
          <Line label="Type" value={tenant.business_type.replace('_', ' ')} />
          <Line label="Currency" value={tenant.default_currency} />
          <Line label="Language" value={tenant.default_language} />
          <Line label="Timezone" value={tenant.timezone} />
        </Card>

        <Card title="First location">
          <Line label="Name" value={branch.name} />
          <Line label="Code" value={branch.code} />
          <Line label="City" value={branch.city || '—'} />
          <Line label="Country" value={branch.country_code || tenant.country_code || '—'} />
        </Card>

        <Card title="Plan">
          <Line label="Plan" value={plan?.name ?? '—'} />
          <Line label="Cycle" value={billingCycle} />
          <Line label="Price" value={plan ? `$${billingCycle === 'annual' ? plan.annual_price : plan.monthly_price} / ${billingCycle === 'annual' ? 'yr' : 'mo'}` : '—'} />
          <Line label="Trial" value={plan ? `${plan.trial_days ?? 0} days` : '—'} />
        </Card>

        <Card title="Modules">
          <p className="text-sm text-neutral-700">
            {selectedModules.size} module{selectedModules.size === 1 ? '' : 's'} enabled
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {Array.from(selectedModules as Set<string>).map((code) => (
              <span key={code} className="text-[10px] uppercase tracking-widest bg-neutral-100 text-neutral-700 rounded-full px-2 py-0.5">
                {code.replace('_', ' ')}
              </span>
            ))}
          </div>
        </Card>

        <Card title="Loyalty Program">
          <p className="text-sm text-neutral-700 capitalize">
            {loyaltyTemplate === 'none' ? 'Skipping for now' : loyaltyTemplate?.replace('_', ' ')}
          </p>
        </Card>

        <Card title="Landing Page">
          <p className="text-sm text-neutral-700">
            {landingPage?.enabled ? `Yes — ${landingPage.templateKey} template` : 'Skipping for now'}
          </p>
        </Card>
      </div>
    </div>
  );
}

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-widest text-neutral-500">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </Label>
      <div className="mt-1">{children}</div>
      {hint && <p className="text-[11px] text-neutral-400 mt-1">{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-neutral-200 p-5">
      <p className="text-xs uppercase tracking-widest text-neutral-500 mb-2.5">{title}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-neutral-500">{label}</span>
      <span className="text-neutral-900 font-medium">{value}</span>
    </div>
  );
}
