'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Navigation } from '@/components/ui/Navigation';
import { useAuth } from '@/hooks/useAuth';

export function BackButton({ fallbackHref = '/welcome' }: { fallbackHref?: string }) {
  const router = useRouter();

  function handleBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      className="w-9 h-9 rounded-xl bg-[#13131a] border border-[#1f1f2e] flex items-center justify-center text-[#9ca3af] active:text-white transition-colors"
      aria-label="Back"
    >
      <ArrowLeft className="w-5 h-5" />
    </button>
  );
}

/**
 * Renders the bottom app navigation only for signed-in users.
 * Logged-out visitors see clean public links instead of auth-gated tabs.
 */
export function AuthConditionalNav() {
  const { user, loading } = useAuth();

  if (!loading && user) {
    return <Navigation />;
  }

  return (
    <footer className="px-5 pt-4 pb-8 text-center text-xs text-[#9ca3af]">
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link href="/welcome" className="hover:text-white transition-colors">
          About FireFleet
        </Link>
        <Link href="/privacy" className="hover:text-white transition-colors">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-white transition-colors">
          Terms
        </Link>
        <Link href="/legal" className="hover:text-white transition-colors">
          Legal
        </Link>
        <Link href="/auth" className="text-[#f97316] font-semibold hover:opacity-80">
          Sign In
        </Link>
      </div>
    </footer>
  );
}
