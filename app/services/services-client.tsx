'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Service, ServiceCategory } from '@/lib/types';
import type { ServiceRating } from './page';
import { Button } from '@/components/ui/button';
import { Clock, ArrowRight, Star } from 'lucide-react';

const categories: Array<ServiceCategory | 'All'> = ['All', 'Body', 'Face', 'Wellness'];

export default function ServicesClient({ services, ratings }: { services: Service[]; ratings: Record<string, ServiceRating> }) {
  const [active, setActive] = useState<ServiceCategory | 'All'>('All');

  const filtered = active === 'All' ? services : services.filter((s) => s.category === active);

  return (
    <section className="py-14 bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Filter Tabs */}
        <div className="flex items-center gap-2 mb-10 flex-wrap">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActive(cat)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition-all ${
                active === cat
                  ? 'bg-accent text-accent-foreground shadow-sm'
                  : 'bg-secondary text-muted-foreground hover:bg-accent/10 hover:text-accent'
              }`}
            >
              {cat}
              {cat !== 'All' && (
                <span className="ml-1.5 text-xs opacity-70">
                  ({services.filter((s) => s.category === cat).length})
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((service) => (
            <ServiceDetailCard key={service.id} service={service} rating={ratings[service.id]} />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="text-center py-20 text-muted-foreground">No treatments found.</div>
        )}
      </div>
    </section>
  );
}

function ServiceDetailCard({ service, rating }: { service: Service; rating?: ServiceRating }) {
  const categoryColors: Record<ServiceCategory, string> = {
    Body: 'bg-amber-50 text-amber-800 border-amber-200',
    Face: 'bg-rose-50 text-rose-800 border-rose-200',
    Wellness: 'bg-teal-50 text-teal-800 border-teal-200',
  };

  return (
    <div className="group bg-card rounded-2xl overflow-hidden border border-border hover:shadow-xl hover:border-accent/20 transition-all duration-300 flex flex-col">
      <div className="relative h-52 overflow-hidden">
        <Image
          src={service.image_url ?? 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=600&q=80'}
          alt={service.name}
          fill
          className="object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
        <span className={`absolute top-3 left-3 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${categoryColors[service.category as ServiceCategory]}`}>
          {service.category}
        </span>
        {rating && (
          <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-black/50 backdrop-blur-sm text-white text-xs font-medium px-2 py-1 rounded-full">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            {rating.avg.toFixed(1)}
            <span className="opacity-70">({rating.count})</span>
          </div>
        )}
      </div>

      <div className="p-6 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="font-semibold text-foreground text-lg leading-snug">{service.name}</h3>
          <span className="text-lg font-bold text-accent shrink-0">${service.price}</span>
        </div>

        <p className="text-sm text-muted-foreground leading-relaxed mb-4 flex-1">{service.description}</p>

        <div className="flex items-center justify-between pt-4 border-t border-border">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5" />
            <span>{service.duration_minutes} minutes</span>
          </div>
          <Button asChild size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90 h-8 text-xs">
            <Link href={`/booking?service=${service.id}`}>
              Book Now
              <ArrowRight className="ml-1 w-3 h-3" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
