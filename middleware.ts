import { NextRequest, NextResponse } from 'next/server';

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|api/|.*\\..*).*)',
  ],
};

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const APEX_TTL_MS = 60_000;
const HOST_TTL_MS = 30_000;

type ApexConfig = {
  host: string;
  suffix: string;
  reserved: Set<string>;
};

type HostResolution =
  | { kind: 'apex' }
  | { kind: 'reserved'; label: string }
  | { kind: 'tenant'; slug: string; source: 'subdomain' | 'custom' }
  | { kind: 'unknown' };

let apexCache: { at: number; value: ApexConfig } | null = null;
const hostCache = new Map<string, { at: number; value: HostResolution }>();

const PASSTHROUGH_PREFIXES = [
  '/_next',
  '/api',
  '/t/',
  '/platform',
  '/business/',
  '/portal/',
  '/book/',
  '/account',
  '/admin',
  '/auth',
  '/select-tenant',
  '/invitations/',
  '/dashboard',
  '/onboarding',
  '/services',
  '/booking',
  '/membership',
  '/packages',
  '/team',
];

async function pgGet<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function loadApex(): Promise<ApexConfig> {
  if (apexCache && Date.now() - apexCache.at < APEX_TTL_MS) return apexCache.value;
  const rows = await pgGet<Array<{ setting_key: string; setting_value: any }>>(
    'platform_settings?setting_group=eq.domain&select=setting_key,setting_value'
  );
  const map = new Map<string, any>();
  for (const r of rows ?? []) map.set(r.setting_key, r.setting_value);
  const apex = String(map.get('apex')?.host ?? 'bookandearn.com').toLowerCase();
  const suffix = String(map.get('tenant_subdomain')?.suffix ?? apex).toLowerCase();
  const reservedArr = Array.isArray(map.get('tenant_subdomain')?.reserved)
    ? (map.get('tenant_subdomain').reserved as string[])
    : ['www', 'app', 'admin', 'api', 'platform', 'superadmin'];
  const value: ApexConfig = { host: apex, suffix, reserved: new Set(reservedArr.map((r) => r.toLowerCase())) };
  apexCache = { at: Date.now(), value };
  return value;
}

function stripPort(host: string): string {
  const idx = host.indexOf(':');
  return (idx === -1 ? host : host.slice(0, idx)).toLowerCase();
}

async function resolveHost(host: string, apex: ApexConfig): Promise<HostResolution> {
  const cached = hostCache.get(host);
  if (cached && Date.now() - cached.at < HOST_TTL_MS) return cached.value;

  let result: HostResolution = { kind: 'unknown' };

  if (host === apex.host || host === `www.${apex.host}`) {
    result = { kind: 'apex' };
  } else if (host.endsWith(`.${apex.suffix}`)) {
    const label = host.slice(0, host.length - apex.suffix.length - 1);
    if (label.includes('.')) {
      result = { kind: 'unknown' };
    } else if (apex.reserved.has(label)) {
      result = { kind: 'reserved', label };
    } else {
      const rows = await pgGet<Array<{ slug: string; status: string }>>(
        `tenants?slug=eq.${encodeURIComponent(label)}&select=slug,status`
      );
      const t = rows?.[0];
      if (t && (t.status === 'active' || t.status === 'trial')) {
        result = { kind: 'tenant', slug: t.slug, source: 'subdomain' };
      }
    }
  } else {
    const rows = await pgGet<
      Array<{ verification_status: string; tenant: { slug: string; status: string } | null }>
    >(
      `tenant_domains?domain=eq.${encodeURIComponent(host)}&select=verification_status,tenant:tenants(slug,status)`
    );
    const row = rows?.[0];
    if (row?.tenant && (row.tenant.status === 'active' || row.tenant.status === 'trial')) {
      result = { kind: 'tenant', slug: row.tenant.slug, source: 'custom' };
    }
  }

  hostCache.set(host, { at: Date.now(), value: result });
  return result;
}

function shouldPassThrough(pathname: string): boolean {
  if (pathname === '/') return false;
  return PASSTHROUGH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

export async function middleware(req: NextRequest) {
  const rawHost = req.headers.get('host');
  if (!rawHost) return NextResponse.next();
  const host = stripPort(rawHost);

  if (host === 'localhost' || host.startsWith('127.') || host.endsWith('.local')) {
    return NextResponse.next();
  }

  const apex = await loadApex();

  if (host === `www.${apex.host}`) {
    const url = req.nextUrl.clone();
    url.host = apex.host;
    return NextResponse.redirect(url, 308);
  }

  const resolution = await resolveHost(host, apex);
  const { pathname, search } = req.nextUrl;

  const headers = new Headers(req.headers);
  headers.set('x-host', host);
  headers.set('x-host-kind', resolution.kind);

  if (resolution.kind === 'apex' || resolution.kind === 'unknown' || resolution.kind === 'reserved') {
    return NextResponse.next({ request: { headers } });
  }

  headers.set('x-tenant-slug', resolution.slug);
  headers.set('x-tenant-host-source', resolution.source);

  if (shouldPassThrough(pathname)) {
    return NextResponse.next({ request: { headers } });
  }

  const rewriteUrl = req.nextUrl.clone();
  rewriteUrl.pathname = `/business/${resolution.slug}${pathname === '/' ? '' : pathname}`;
  rewriteUrl.search = search;
  return NextResponse.rewrite(rewriteUrl, { request: { headers } });
}
