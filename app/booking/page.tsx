import { supabase } from '@/lib/supabase';
import { Service } from '@/lib/types';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import BookingClient from './booking-client';

async function getServices(): Promise<Service[]> {
  const { data } = await supabase.from('services').select('*').eq('is_active', true).order('category').order('name');
  return data ?? [];
}

export default async function BookingPage() {
  const services = await getServices();
  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="pt-24 pb-16 bg-background min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-2">Online Booking</p>
            <h1 className="text-3xl sm:text-4xl font-light text-foreground">
              Reserve Your <span className="font-semibold">Treatment</span>
            </h1>
          </div>
          <BookingClient services={services} />
        </div>
      </div>
      <Footer />
    </div>
  );
}
