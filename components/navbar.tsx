'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, Leaf, LogOut, LayoutDashboard, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/context/auth-context';
import AuthModal from '@/components/auth-modal';
import { cn } from '@/lib/utils';

const navLinks = [
  { href: '/', label: 'Home' },
  { href: '/directory', label: 'Directory' },
  { href: '/#features', label: 'Features' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/#demo', label: 'Get Demo' },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const { user, profile, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isTransparent = pathname === '/';

  function openLogin() {
    setAuthTab('login');
    setAuthModalOpen(true);
  }

  function openSignup() {
    setAuthTab('signup');
    setAuthModalOpen(true);
  }

  async function handleSignOut() {
    await signOut();
    router.push('/');
  }

  return (
    <>
      <header
        className={cn(
          'fixed top-0 left-0 right-0 z-50 transition-all duration-300',
          isTransparent
            ? 'bg-transparent'
            : 'bg-[hsl(36_40%_97%)] border-b border-border shadow-sm'
        )}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 lg:h-20">
            {/* Logo */}
            <Link href="/" className="flex items-center gap-2 group">
              <div className={cn(
                'w-8 h-8 rounded-full flex items-center justify-center transition-colors',
                isTransparent ? 'bg-white/20' : 'bg-accent/10'
              )}>
                <Leaf className={cn('w-4 h-4', isTransparent ? 'text-white' : 'text-accent')} />
              </div>
              <span className={cn(
                'text-xl font-semibold tracking-wide',
                isTransparent ? 'text-white' : 'text-primary'
              )}>
                Book&amp;Earn
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden lg:flex items-center gap-8">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'text-sm font-medium transition-colors',
                    pathname === link.href
                      ? isTransparent ? 'text-white' : 'text-accent'
                      : isTransparent
                        ? 'text-white/80 hover:text-white'
                        : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            {/* Desktop Auth */}
            <div className="hidden lg:flex items-center gap-3">
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      className={cn(
                        'flex items-center gap-2',
                        isTransparent ? 'text-white hover:bg-white/10 hover:text-white' : ''
                      )}
                    >
                      <div className={cn(
                        'w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold',
                        isTransparent ? 'bg-white/20 text-white' : 'bg-accent/20 text-accent'
                      )}>
                        {(profile?.full_name ?? 'U')[0].toUpperCase()}
                      </div>
                      <span className="text-sm">{profile?.full_name?.split(' ')[0] ?? 'Account'}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => router.push('/dashboard')}>
                      <LayoutDashboard className="w-4 h-4 mr-2" />
                      Dashboard
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push('/assistant')}>
                      <Sparkles className="w-4 h-4 mr-2" />
                      Claude Assistant
                    </DropdownMenuItem>
                    {profile?.is_admin && (
                      <DropdownMenuItem onClick={() => router.push('/admin')}>
                        <ShieldCheck className="w-4 h-4 mr-2" />
                        Admin Panel
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
                      <LogOut className="w-4 h-4 mr-2" />
                      Sign Out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={openLogin}
                    className={isTransparent ? 'text-white hover:bg-white/10 hover:text-white' : ''}
                  >
                    Sign In
                  </Button>
                  <Button
                    asChild
                    size="sm"
                    className={isTransparent
                      ? 'bg-white text-primary hover:bg-white/90'
                      : 'bg-accent text-accent-foreground hover:bg-accent/90'
                    }
                  >
                    <Link href="/#demo">Book a Demo</Link>
                  </Button>
                </>
              )}
            </div>

            {/* Mobile toggle */}
            <button
              className={cn(
                'lg:hidden p-2 rounded-md transition-colors',
                isTransparent ? 'text-white hover:bg-white/10' : 'text-foreground hover:bg-muted'
              )}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="lg:hidden bg-[hsl(36_40%_97%)] border-t border-border">
            <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col gap-1">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'px-3 py-2 rounded-md text-sm font-medium transition-colors',
                    pathname === link.href
                      ? 'bg-accent/10 text-accent'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  )}
                >
                  {link.label}
                </Link>
              ))}
              <div className="pt-3 border-t border-border mt-2 flex flex-col gap-2">
                {user ? (
                  <>
                    <Link
                      href="/dashboard"
                      onClick={() => setMobileOpen(false)}
                      className="px-3 py-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted flex items-center gap-2"
                    >
                      <LayoutDashboard className="w-4 h-4" />
                      Dashboard
                    </Link>
                    <Link
                      href="/assistant"
                      onClick={() => setMobileOpen(false)}
                      className="px-3 py-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted flex items-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      Claude Assistant
                    </Link>
                    {profile?.is_admin && (
                      <Link
                        href="/admin"
                        onClick={() => setMobileOpen(false)}
                        className="px-3 py-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted flex items-center gap-2"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Admin Panel
                      </Link>
                    )}
                    <button
                      onClick={() => { handleSignOut(); setMobileOpen(false); }}
                      className="px-3 py-2 rounded-md text-sm font-medium text-destructive hover:bg-destructive/10 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => { openLogin(); setMobileOpen(false); }} className="justify-start">
                      Sign In
                    </Button>
                    <Button asChild size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90 justify-start">
                      <Link href="/#demo" onClick={() => setMobileOpen(false)}>Book a Demo</Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <AuthModal open={authModalOpen} onOpenChange={setAuthModalOpen} defaultTab={authTab} />
    </>
  );
}
