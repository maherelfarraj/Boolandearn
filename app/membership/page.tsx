import Image from 'next/image';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import MembershipClient from './membership-client';

export default function MembershipPage() {
  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Page Header */}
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
          <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Membership</p>
          <h1 className="text-3xl sm:text-5xl font-light text-white mb-4">
            Elevate Your <span className="font-semibold italic">Wellness Journey</span>
          </h1>
          <p className="text-white/70 text-sm max-w-lg mx-auto leading-relaxed">
            Join a membership tier and enjoy exclusive discounts, priority booking, and complimentary sessions — every single month.
          </p>
        </div>
      </div>

      <section className="py-16 bg-background">
        <MembershipClient />
      </section>

      <Footer />
    </div>
  );
}
