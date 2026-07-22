import type { LandingPageBlockType } from '@/lib/types';

export interface BlockMeta {
  type: LandingPageBlockType;
  label: string;
  description: string;
  defaultConfig: Record<string, any>;
  configurableFields: BlockField[];
}

export interface BlockField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'toggle' | 'image';
  placeholder?: string;
}

export const BLOCK_META: Record<LandingPageBlockType, BlockMeta> = {
  hero: {
    type: 'hero',
    label: 'Hero',
    description: 'The main banner at the top of the page with a headline and call-to-action.',
    defaultConfig: { headline: '', subheadline: '', show_rating: true },
    configurableFields: [
      { key: 'headline', label: 'Headline', type: 'text', placeholder: 'A visit worth coming back for.' },
      { key: 'subheadline', label: 'Subheadline', type: 'text', placeholder: 'Browse services, pick a time, and we will take care of the rest.' },
      { key: 'show_rating', label: 'Show star rating', type: 'toggle' },
    ],
  },
  services_grid: {
    type: 'services_grid',
    label: 'Services Grid',
    description: 'A grid of all bookable services, filterable by category.',
    defaultConfig: { show_categories: true, max_items: 12 },
    configurableFields: [
      { key: 'show_categories', label: 'Show category filters', type: 'toggle' },
      { key: 'max_items', label: 'Max items to show', type: 'number' },
    ],
  },
  featured_services: {
    type: 'featured_services',
    label: 'Featured Services',
    description: 'A curated selection of services you want to highlight.',
    defaultConfig: { headline: 'Popular treatments.', service_ids: [] },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
    ],
  },
  team: {
    type: 'team',
    label: 'Team',
    description: 'Profile cards for your staff members.',
    defaultConfig: { headline: 'Meet your practitioners.', max_items: 8 },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
      { key: 'max_items', label: 'Max items to show', type: 'number' },
    ],
  },
  testimonials: {
    type: 'testimonials',
    label: 'Testimonials',
    description: 'Customer reviews displayed in a carousel.',
    defaultConfig: { headline: 'Loved by our clients.', max_items: 6 },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
      { key: 'max_items', label: 'Max items to show', type: 'number' },
    ],
  },
  gallery: {
    type: 'gallery',
    label: 'Gallery',
    description: 'A photo gallery pulled from your portfolio.',
    defaultConfig: { headline: 'Recent work.', max_items: 12 },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
      { key: 'max_items', label: 'Max items to show', type: 'number' },
    ],
  },
  about: {
    type: 'about',
    label: 'About',
    description: 'A text section telling your business story.',
    defaultConfig: { headline: 'About us.', body: '' },
    configurableFields: [
      { key: 'headline', label: 'Headline', type: 'text' },
      { key: 'body', label: 'Body text', type: 'textarea' },
    ],
  },
  gift_card_banner: {
    type: 'gift_card_banner',
    label: 'Gift Card Banner',
    description: 'A promotional banner linking to gift card purchase.',
    defaultConfig: { headline: 'Give the gift of a great visit.', subheadline: 'Instant delivery. Redeemable at checkout for any service.' },
    configurableFields: [
      { key: 'headline', label: 'Headline', type: 'text' },
      { key: 'subheadline', label: 'Subheadline', type: 'text' },
    ],
  },
  cta_banner: {
    type: 'cta_banner',
    label: 'Call to Action Banner',
    description: 'A bold banner with a single call-to-action button.',
    defaultConfig: { headline: 'Ready to get started?', subheadline: 'Book your first session today.' },
    configurableFields: [
      { key: 'headline', label: 'Headline', type: 'text' },
      { key: 'subheadline', label: 'Subheadline', type: 'text' },
    ],
  },
  contact: {
    type: 'contact',
    label: 'Contact & Locations',
    description: 'Branch locations with addresses and contact details.',
    defaultConfig: { headline: 'Find your closest location.' },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
    ],
  },
  faq: {
    type: 'faq',
    label: 'FAQ',
    description: 'Frequently asked questions in an accordion.',
    defaultConfig: { headline: 'Questions? We have answers.', items: [] },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
    ],
  },
  hours: {
    type: 'hours',
    label: 'Opening Hours',
    description: 'Your business operating hours.',
    defaultConfig: { headline: 'Opening hours.' },
    configurableFields: [
      { key: 'headline', label: 'Section headline', type: 'text' },
    ],
  },
};

export const BLOCK_ORDER: LandingPageBlockType[] = [
  'hero',
  'services_grid',
  'featured_services',
  'about',
  'gallery',
  'gift_card_banner',
  'cta_banner',
  'team',
  'testimonials',
  'faq',
  'hours',
  'contact',
];

export const THEME_PRESETS: { label: string; value: string; primary: string; accent: string }[] = [
  { label: 'Stone', value: 'stone', primary: '#1c1917', accent: '#a8a29e' },
  { label: 'Ocean', value: 'ocean', primary: '#1e3a5f', accent: '#60a5fa' },
  { label: 'Forest', value: 'forest', primary: '#14532d', accent: '#86efac' },
  { label: 'Sunset', value: 'sunset', primary: '#7c2d12', accent: '#fb923c' },
  { label: 'Rose', value: 'rose', primary: '#881337', accent: '#fda4af' },
  { label: 'Slate', value: 'slate', primary: '#0f172a', accent: '#64748b' },
];
