import Link from 'next/link';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { Service } from '@/lib/types';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import ServicesClient from './services-client';

export interface ServiceRating {
  avg: number;
  count: number;
}

async function getServices(): Promise<Service[]> {
  const { data } = await supabase.from('services').select('*').order('category').order('name');
  return data ?? [];
}

async function getRatings(): Promise<Record<string, ServiceRating>> {
  const { data } = await supabase.from('reviews').select('service_id, rating');
  const sums: Record<string, { total: number; count: number }> = {};
  (data ?? []).forEach(({ service_id, rating }) => {
    if (!sums[service_id]) sums[service_id] = { total: 0, count: 0 };
    sums[service_id].total += rating;
    sums[service_id].count++;
  });
  const result: Record<string, ServiceRating> = {};
  Object.entries(sums).forEach(([id, { total, count }]) => {
    result[id] = { avg: total / count, count };
  });
  return result;
}

export default async function ServicesPage() {
  const [services, ratings] = await Promise.all([getServices(), getRatings()]);

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Page Header */}
      <div className="relative bg-primary pt-32 pb-16">
        <div className="absolute inset-0 opacity-20">
          <Image
            src="https://images.unsplash.com/photo-1600334129128-685c5582fd35?w=1200&q=60"
            alt=""
            fill
            className="object-cover"
          />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Our Services</p>
          <h1 className="text-3xl sm:text-5xl font-light text-white mb-4">
            Find Your Perfect <span className="font-semibold italic">Treatment</span>
          </h1>
          <p className="text-white/70 text-sm max-w-lg mx-auto leading-relaxed">
            From therapeutic massages to revitalizing facials, each treatment is thoughtfully designed to restore your sense of balance and calm.
          </p>
        </div>
      </div>

      <ServicesClient services={services} ratings={ratings} />

      <Footer />
    </div>
  );
}
