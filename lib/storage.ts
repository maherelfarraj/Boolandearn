import { supabase } from '@/lib/supabase';

const BUCKET = 'tenant-assets';

function slugifyExtension(file: File): string {
  const dot = file.name.lastIndexOf('.');
  if (dot < 0) return 'bin';
  return file.name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
}

export function tenantAssetPath(tenantId: string, category: string): string {
  const ext = 'ph';
  const rand = crypto.randomUUID();
  return `${tenantId}/${category}/${rand}.${ext}`;
}

export async function uploadTenantAsset(
  tenantId: string,
  category: 'logos' | 'services' | 'staff' | 'customers' | 'misc',
  file: File,
): Promise<{ url: string; path: string }> {
  if (!file) throw new Error('No file provided');
  if (file.size > 5 * 1024 * 1024) throw new Error('File must be under 5 MB');
  const ext = slugifyExtension(file);
  const path = `${tenantId}/${category}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return { url: data.publicUrl, path };
}

export async function deleteTenantAsset(url: string): Promise<void> {
  if (!url) return;
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx < 0) return;
  const path = url.slice(idx + marker.length);
  await supabase.storage.from(BUCKET).remove([path]);
}
