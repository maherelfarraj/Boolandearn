'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, Eye, Plus, ArrowUp, ArrowDown, Trash2, ExternalLink, GripVertical, Layout } from 'lucide-react';
import { BLOCK_META, BLOCK_ORDER, THEME_PRESETS } from '@/lib/landing-page-blocks';
import type { TenantLandingPage, LandingPageBlock, LandingPageBlockType, LandingPageTheme } from '@/lib/types';

export default function LandingPageBuilderPage() {
  const params = useParams();
  const { ctx: tenantCtx } = useTenant();
  const { toast } = useToast();
  const slug = params.slug as string;
  const tenantId = tenantCtx?.tenantId;

  const [page, setPage] = useState<TenantLandingPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingBlock, setEditingBlock] = useState<LandingPageBlock | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const { data } = await supabase
      .from('tenant_landing_pages')
      .select('*')
      .eq('tenant_id', tenantId)
      .maybeSingle();
    setPage(data as TenantLandingPage | null);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { if (tenantId) load(); }, [tenantId, load]);

  async function save(blocks: LandingPageBlock[], theme: LandingPageTheme, seoOverrides: Record<string, any>, isPublished: boolean) {
    if (!page || !tenantId) return;
    setSaving(true);
    const { error } = await supabase
      .from('tenant_landing_pages')
      .update({ blocks, theme, seo_overrides: seoOverrides, is_published: isPublished })
      .eq('id', page.id);
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setPage({ ...page, blocks, theme, seo_overrides: seoOverrides, is_published: isPublished });
    toast({ title: 'Landing page saved' });
  }

  function toggleBlock(idx: number) {
    if (!page) return;
    const blocks = [...page.blocks];
    blocks[idx] = { ...blocks[idx], enabled: !blocks[idx].enabled };
    setPage({ ...page, blocks });
  }

  function moveBlock(idx: number, dir: -1 | 1) {
    if (!page) return;
    const blocks = [...page.blocks];
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    [blocks[idx], blocks[target]] = [blocks[target], blocks[idx]];
    setPage({ ...page, blocks });
  }

  function removeBlock(idx: number) {
    if (!page) return;
    const blocks = page.blocks.filter((_, i) => i !== idx);
    setPage({ ...page, blocks });
  }

  function addBlock(type: LandingPageBlockType) {
    if (!page) return;
    const meta = BLOCK_META[type];
    const newBlock: LandingPageBlock = { type, enabled: true, config: { ...meta.defaultConfig } };
    setPage({ ...page, blocks: [...page.blocks, newBlock] });
    setShowAddDialog(false);
  }

  function updateBlockConfig(idx: number, config: Record<string, any>) {
    if (!page) return;
    const blocks = [...page.blocks];
    blocks[idx] = { ...blocks[idx], config };
    setPage({ ...page, blocks });
  }

  function updateTheme(key: keyof LandingPageTheme, value: string) {
    if (!page) return;
    setPage({ ...page, theme: { ...page.theme, [key]: value } });
  }

  function updateSeo(key: string, value: string | null) {
    if (!page) return;
    setPage({ ...page, seo_overrides: { ...page.seo_overrides, [key]: value } });
  }

  const availableToAdd = BLOCK_ORDER.filter((t) => !page?.blocks.some((b) => b.type === t));

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-400" /></div>;

  if (!page) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Landing Page</h1>
        <Card className="p-8 text-center border-stone-200 mt-6">
          <Layout className="h-10 w-10 mx-auto text-stone-300 mb-3" />
          <p className="text-stone-600 font-medium">No landing page yet</p>
          <p className="text-sm text-stone-400 mt-1 mb-4">Create a customizable customer-facing landing page for your business.</p>
          <Button onClick={async () => {
            if (!tenantId) return;
            const { data: tpl } = await supabase
              .from('landing_page_templates')
              .select('default_blocks, default_theme, default_seo')
              .eq('template_key', 'universal')
              .maybeSingle();
            const { data: newPage, error } = await supabase
              .from('tenant_landing_pages')
              .insert({
                tenant_id: tenantId,
                template_key: 'universal',
                is_published: false,
                blocks: tpl?.default_blocks ?? [],
                theme: tpl?.default_theme ?? {},
                seo_overrides: tpl?.default_seo ?? {},
              })
              .select('*')
              .single();
            if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
            await supabase.from('tenants').update({ landing_page_enabled: true }).eq('id', tenantId);
            setPage(newPage as TenantLandingPage);
            toast({ title: 'Landing page created from Universal template' });
          }}>
            <Plus className="h-4 w-4 mr-1.5" />Create Landing Page
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Landing Page</h1>
          <p className="text-sm text-stone-500 mt-1">Customize the customer-facing page shown at /business/{slug}.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/business/${slug}`} target="_blank">
            <Button variant="outline"><Eye className="h-4 w-4 mr-1.5" />Preview <ExternalLink className="w-3 h-3 ml-1" /></Button>
          </Link>
          <Button
            onClick={() => save(page.blocks, page.theme, page.seo_overrides, !page.is_published)}
            variant={page.is_published ? 'default' : 'outline'}
          >
            {page.is_published ? 'Unpublish' : 'Publish'}
          </Button>
        </div>
      </div>

      <Tabs defaultValue="sections">
        <TabsList>
          <TabsTrigger value="sections">Sections</TabsTrigger>
          <TabsTrigger value="theme">Theme</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
        </TabsList>

        {/* SECTIONS TAB */}
        <TabsContent value="sections" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-stone-500">Toggle, reorder, and edit each section of your landing page.</p>
            <Button variant="outline" size="sm" onClick={() => setShowAddDialog(true)} disabled={availableToAdd.length === 0}>
              <Plus className="h-4 w-4 mr-1.5" />Add Section
            </Button>
          </div>

          <div className="space-y-2">
            {page.blocks.map((block, idx) => {
              const meta = BLOCK_META[block.type];
              if (!meta) return null;
              return (
                <Card key={idx} className={`p-4 border-stone-200 transition-opacity ${block.enabled ? '' : 'opacity-50'}`}>
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-4 w-4 text-stone-300 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-stone-900">{meta.label}</span>
                        {block.enabled && <Badge variant="secondary" className="text-[10px]">On</Badge>}
                      </div>
                      <p className="text-xs text-stone-400 mt-0.5 truncate">{meta.description}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="sm" onClick={() => moveBlock(idx, -1)} disabled={idx === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => moveBlock(idx, 1)} disabled={idx === page.blocks.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => { setEditingBlock(block); updateBlockConfig(idx, block.config); }}>
                        <Layout className="h-3.5 w-3.5" />
                      </Button>
                      <Switch checked={block.enabled} onCheckedChange={() => toggleBlock(idx)} />
                      <Button variant="ghost" size="sm" onClick={() => removeBlock(idx)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={() => save(page.blocks, page.theme, page.seo_overrides, page.is_published)} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
              Save Changes
            </Button>
          </div>
        </TabsContent>

        {/* THEME TAB */}
        <TabsContent value="theme" className="space-y-4 max-w-xl">
          <Card className="p-6 border-stone-200 space-y-5">
            <div>
              <h3 className="font-medium text-stone-900 mb-3">Color Presets</h3>
              <div className="flex flex-wrap gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    onClick={() => { updateTheme('primary_color', preset.primary); updateTheme('accent_color', preset.accent); }}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 hover:border-stone-300 transition text-sm"
                  >
                    <span className="w-4 h-4 rounded-full" style={{ background: preset.primary }} />
                    <span className="w-4 h-4 rounded-full" style={{ background: preset.accent }} />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Primary color</Label>
                <div className="flex items-center gap-2 mt-1.5">
                  <input type="color" value={page.theme.primary_color ?? '#1c1917'} onChange={(e) => updateTheme('primary_color', e.target.value)} className="w-10 h-10 rounded cursor-pointer border border-stone-200" />
                  <Input value={page.theme.primary_color ?? ''} onChange={(e) => updateTheme('primary_color', e.target.value)} className="font-mono text-sm" />
                </div>
              </div>
              <div>
                <Label>Accent color</Label>
                <div className="flex items-center gap-2 mt-1.5">
                  <input type="color" value={page.theme.accent_color ?? '#a8a29e'} onChange={(e) => updateTheme('accent_color', e.target.value)} className="w-10 h-10 rounded cursor-pointer border border-stone-200" />
                  <Input value={page.theme.accent_color ?? ''} onChange={(e) => updateTheme('accent_color', e.target.value)} className="font-mono text-sm" />
                </div>
              </div>
            </div>

            <div>
              <Label>Hero layout</Label>
              <div className="flex gap-2 mt-1.5">
                {(['split', 'centered', 'full_bleed'] as const).map((layout) => (
                  <button
                    key={layout}
                    onClick={() => updateTheme('hero_layout', layout)}
                    className={`px-4 py-2 rounded-lg border text-sm capitalize transition ${(page.theme.hero_layout ?? 'split') === layout ? 'border-stone-900 bg-stone-50' : 'border-stone-200 hover:border-stone-300'}`}
                  >
                    {layout.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label>Button style</Label>
              <div className="flex gap-2 mt-1.5">
                {(['pill', 'rounded', 'square'] as const).map((style) => (
                  <button
                    key={style}
                    onClick={() => updateTheme('button_style', style)}
                    className={`px-4 py-2 border text-sm capitalize transition ${(page.theme.button_style ?? 'pill') === style ? 'border-stone-900 bg-stone-50' : 'border-stone-200 hover:border-stone-300'}`}
                    style={{ borderRadius: style === 'pill' ? '9999px' : style === 'rounded' ? '8px' : '0px' }}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Font family</Label>
                <div className="flex gap-2 mt-1.5">
                  {(['system', 'serif'] as const).map((font) => (
                    <button
                      key={font}
                      onClick={() => updateTheme('font_family', font)}
                      className={`px-4 py-2 rounded-lg border text-sm capitalize transition ${(page.theme.font_family ?? 'system') === font ? 'border-stone-900 bg-stone-50' : 'border-stone-200 hover:border-stone-300'}`}
                      style={{ fontFamily: font === 'serif' ? 'Georgia, serif' : undefined }}
                    >
                      {font}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Spacing</Label>
                <div className="flex gap-2 mt-1.5">
                  {(['compact', 'comfortable', 'spacious'] as const).map((spacing) => (
                    <button
                      key={spacing}
                      onClick={() => updateTheme('spacing', spacing)}
                      className={`px-4 py-2 rounded-lg border text-sm capitalize transition ${(page.theme.spacing ?? 'comfortable') === spacing ? 'border-stone-900 bg-stone-50' : 'border-stone-200 hover:border-stone-300'}`}
                    >
                      {spacing}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <div className="flex justify-end">
            <Button onClick={() => save(page.blocks, page.theme, page.seo_overrides, page.is_published)} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
              Save Theme
            </Button>
          </div>
        </TabsContent>

        {/* SEO TAB */}
        <TabsContent value="seo" className="space-y-4 max-w-xl">
          <Card className="p-6 border-stone-200 space-y-4">
            <div>
              <Label>SEO title</Label>
              <Input
                value={page.seo_overrides.seo_title ?? ''}
                onChange={(e) => updateSeo('seo_title', e.target.value || null)}
                placeholder="Overrides the default browser tab title and search result title"
                className="mt-1.5"
              />
              <p className="text-xs text-stone-400 mt-1">Leave blank to use the default: &quot;{slug} — book online&quot;</p>
            </div>
            <div>
              <Label>SEO description</Label>
              <Textarea
                value={page.seo_overrides.seo_description ?? ''}
                onChange={(e) => updateSeo('seo_description', e.target.value || null)}
                placeholder="A short description shown in search results"
                className="mt-1.5"
                rows={3}
              />
            </div>
            <div>
              <Label>Open Graph image URL</Label>
              <Input
                value={page.seo_overrides.og_image_url ?? ''}
                onChange={(e) => updateSeo('og_image_url', e.target.value || null)}
                placeholder="https://..."
                className="mt-1.5"
              />
              <p className="text-xs text-stone-400 mt-1">The image shown when your page is shared on social media.</p>
            </div>
          </Card>
          <div className="flex justify-end">
            <Button onClick={() => save(page.blocks, page.theme, page.seo_overrides, page.is_published)} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
              Save SEO
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      {/* BLOCK EDIT DIALOG */}
      <Dialog open={!!editingBlock} onOpenChange={(open) => { if (!open) setEditingBlock(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit {editingBlock ? BLOCK_META[editingBlock.type]?.label : ''}</DialogTitle>
          </DialogHeader>
          {editingBlock && (
            <div className="space-y-4 py-2">
              {BLOCK_META[editingBlock.type]?.configurableFields.map((field) => (
                <div key={field.key}>
                  <Label>{field.label}</Label>
                  {field.type === 'text' && (
                    <Input
                      defaultValue={editingBlock.config[field.key] ?? ''}
                      placeholder={field.placeholder}
                      className="mt-1.5"
                      onChange={(e) => { setEditingBlock({ ...editingBlock, config: { ...editingBlock.config, [field.key]: e.target.value } }); }}
                    />
                  )}
                  {field.type === 'textarea' && (
                    <Textarea
                      defaultValue={editingBlock.config[field.key] ?? ''}
                      placeholder={field.placeholder}
                      className="mt-1.5"
                      rows={4}
                      onChange={(e) => { setEditingBlock({ ...editingBlock, config: { ...editingBlock.config, [field.key]: e.target.value } }); }}
                    />
                  )}
                  {field.type === 'number' && (
                    <Input
                      type="number"
                      defaultValue={editingBlock.config[field.key] ?? ''}
                      className="mt-1.5"
                      onChange={(e) => { setEditingBlock({ ...editingBlock, config: { ...editingBlock.config, [field.key]: Number(e.target.value) } }); }}
                    />
                  )}
                  {field.type === 'toggle' && (
                    <Switch
                      checked={editingBlock.config[field.key] ?? false}
                      onCheckedChange={(v) => { setEditingBlock({ ...editingBlock, config: { ...editingBlock.config, [field.key]: v } }); }}
                      className="mt-1.5"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingBlock(null)}>Cancel</Button>
            <Button onClick={() => {
              if (!editingBlock || !page) return;
              const idx = page.blocks.findIndex((b) => b.type === editingBlock.type);
              if (idx >= 0) {
                const blocks = [...page.blocks];
                blocks[idx] = editingBlock;
                setPage({ ...page, blocks });
              }
              setEditingBlock(null);
            }}>Apply</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADD SECTION DIALOG */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add Section</DialogTitle></DialogHeader>
          <div className="space-y-2 py-2 max-h-[60vh] overflow-y-auto">
            {availableToAdd.map((type) => {
              const meta = BLOCK_META[type];
              return (
                <button
                  key={type}
                  onClick={() => addBlock(type)}
                  className="w-full text-left rounded-lg border border-stone-200 p-3 hover:border-stone-300 hover:bg-stone-50 transition"
                >
                  <p className="text-sm font-medium text-stone-900">{meta.label}</p>
                  <p className="text-xs text-stone-400 mt-0.5">{meta.description}</p>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
