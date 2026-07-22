import Link from 'next/link';
import { Leaf, Mail, Phone, Instagram, Linkedin, Twitter } from 'lucide-react';
import { Separator } from '@/components/ui/separator';

export default function Footer() {
  return (
    <footer className="bg-primary text-primary-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand */}
          <div className="lg:col-span-1">
            <Link href="/" className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center">
                <Leaf className="w-4 h-4 text-accent" />
              </div>
              <span className="text-xl font-semibold text-white">Book&amp;Earn</span>
            </Link>
            <p className="text-sm text-primary-foreground/70 leading-relaxed mb-6">
              The all-in-one booking, membership, and loyalty platform built for wellness centers, spas, and clinics.
            </p>
            <div className="flex items-center gap-3">
              <a href="#" aria-label="Instagram" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-accent/30 transition-colors">
                <Instagram className="w-4 h-4" />
              </a>
              <a href="#" aria-label="LinkedIn" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-accent/30 transition-colors">
                <Linkedin className="w-4 h-4" />
              </a>
              <a href="#" aria-label="Twitter" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-accent/30 transition-colors">
                <Twitter className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Product */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-widest text-accent mb-4">Product</h3>
            <ul className="space-y-3">
              {[
                { href: '/#features', label: 'Features' },
                { href: '/#pricing', label: 'Pricing' },
                { href: '/#demo', label: 'Live Demo' },
                { href: '/booking', label: 'Try Booking Flow' },
                { href: '/admin', label: 'Admin Panel' },
              ].map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-primary-foreground/70 hover:text-accent transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Solutions */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-widest text-accent mb-4">Solutions</h3>
            <ul className="space-y-3">
              {[
                'Day Spas',
                'Beauty Clinics',
                'Wellness Centers',
                'Massage Studios',
                'Med Spas',
                'Multi-Location Chains',
              ].map((item) => (
                <li key={item}>
                  <Link href="/#features" className="text-sm text-primary-foreground/70 hover:text-accent transition-colors">
                    {item}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-widest text-accent mb-4">Get in Touch</h3>
            <ul className="space-y-4">
              <li className="flex items-center gap-3">
                <Mail className="w-4 h-4 text-accent shrink-0" />
                <a href="mailto:hello@bookandearn.com" className="text-sm text-primary-foreground/70 hover:text-accent transition-colors">
                  hello@bookandearn.com
                </a>
              </li>
              <li className="flex items-center gap-3">
                <Phone className="w-4 h-4 text-accent shrink-0" />
                <span className="text-sm text-primary-foreground/70">+1 (800) 555-0192</span>
              </li>
              <li>
                <Link
                  href="/#demo"
                  className="inline-flex items-center gap-2 mt-2 text-sm font-medium text-accent hover:text-accent/80 transition-colors"
                >
                  Request a Demo &rarr;
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="my-10 bg-white/10" />

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-primary-foreground/50">
          <p>&copy; {new Date().getFullYear()} Book&amp;Earn. All rights reserved. bookandearn.com</p>
          <div className="flex items-center gap-6">
            <a href="#" className="hover:text-accent transition-colors">Privacy Policy</a>
            <a href="#" className="hover:text-accent transition-colors">Terms of Service</a>
            <a href="#" className="hover:text-accent transition-colors">Security</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
