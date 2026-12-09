'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './useAuth';

/**
 * Client-side access gate for protected pages.
 * Allows both authenticated cloud sessions and explicit offline Guest Mode.
 */
export function useRequireAuth() {
  const { user, loading, isGuest, hasAccess, authMode, effectiveIdentityId } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!hasAccess) {
      const onboarded = typeof window !== 'undefined' && localStorage.getItem('ff-onboarded');
      router.replace(onboarded ? '/auth?reauth=1' : '/onboarding');
    }
  }, [hasAccess, loading, router]);

  return { user, loading, isGuest, hasAccess, authMode, effectiveIdentityId };
}
