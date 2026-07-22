'use client';

import Link from 'next/link';
import { XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function CheckoutCancelPage() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto">
          <XCircle className="w-8 h-8 text-red-600" />
        </div>
        <h1 className="text-2xl font-semibold text-foreground mt-6">Checkout cancelled</h1>
        <p className="text-sm text-muted-foreground mt-2">Your payment was not completed. You can try again at any time.</p>
        <div className="flex gap-3 mt-6">
          <Button variant="outline" asChild className="flex-1">
            <Link href="/">Go home</Link>
          </Button>
          <Button asChild className="flex-1">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
