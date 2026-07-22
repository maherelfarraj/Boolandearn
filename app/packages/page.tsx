import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import PackagesClient from './packages-client';

interface ServicePackageWithService {
  id: string;
  name: string;
  session_count: number;
  price: number;
  is_active: boolean;
  service: {
    id: string;
    name: string;
    price: number;
    duration_minutes: number;
    category: string;
  } | null;
}

async function getPackages(): Promise<ServicePackageWithService[]> {
  const { data } = await supabase
    .from('service_packages')
    .select('id, name, session_count, price, is_active, service:services(id, name, price, duration_minutes, category)')
    .eq('is_active', true)
    .order('price', { ascending: true });
  return (data ?? []).map((p) => ({
    ...p,
    price: Number(p.price),
    service: Array.isArray(p.service) ? p.service[0] ?? null : p.service,
  })) as ServicePackageWithService[];
}

export default async function PackagesPage() {
  const packages = await getPackages();

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Header */}
      <div className="relative bg-primary pt-32 pb-16">
        <div className="absolute inset-0 opacity-20">
          <Image
            src="https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=1200&q=60"
            alt=""
            fill
            className="object-cover"
          />
        </div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Save More</p>
          <h1 className="text-3xl sm:text-5xl font-light text-white mb-4">
            Treatment <span className="font-semibold italic">Packages</span>
          </h1>
          <p className="text-white/70 text-sm max-w-lg mx-auto leading-relaxed">
            Commit to your wellbeing and save with our pre-paid session bundles. Purchase once and book at your convenience.
          </p>
        </div>
      </div>

      <PackagesClient packages={packages} />

      <Footer />
    </div>
  );
}
