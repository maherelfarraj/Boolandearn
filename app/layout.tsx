import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { AuthProvider } from '@/context/auth-context';
import { Toaster } from '@/components/ui/toaster';

const inter = Inter({ subsets: ['latin'], weight: ['300', '400', '500', '600'] });

export const metadata: Metadata = {
  metadataBase: new URL('https://bookandearn.com'),
  title: {
    default: 'Book&Earn — Bookings, Memberships & Loyalty for Wellness Businesses',
    template: '%s | Book&Earn',
  },
  description:
    'The all-in-one platform for spas, clinics, and studios: online booking, memberships, gift cards, POS, and a rewards program that keeps clients coming back.',
  keywords: ['spa booking software', 'wellness CRM', 'salon POS', 'loyalty program', 'membership management', 'clinic scheduling'],
  openGraph: {
    type: 'website',
    title: 'Book&Earn — Bookings, Memberships & Loyalty for Wellness Businesses',
    description:
      'The all-in-one platform for spas, clinics, and studios: online booking, memberships, gift cards, POS, and a rewards program that keeps clients coming back.',
    siteName: 'Book&Earn',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Book&Earn — Bookings, Memberships & Loyalty',
    description: 'The all-in-one platform for wellness businesses.',
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <AuthProvider>
          {children}
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  );
}
