'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, CloudOff } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth } from '@/hooks/useAuth';

const SLIDES = [
  {
    emoji: '🔥',
    title: 'One Daily Number',
    subtitle: 'Turn any monthly, weekly, or trip budget into a live safe-to-spend number for today.',
    color: '#f97316',
  },
  {
    emoji: '🧮',
    title: 'Log in 2 Seconds',
    subtitle: 'Calculator keypad right on home, smart most-used tags, and instant math like 120+45.',
    color: '#3b82f6',
  },
  {
    emoji: '🛡️',
    title: 'Offline-First Privacy',
    subtitle: 'Start immediately on your device with zero account required — or enable encrypted cloud sync anytime.',
    color: '#22c55e',
  },
];

export function OnboardingFlow() {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const router = useRouter();
  const setIsOnboarded = useStore((s) => s.setIsOnboarded);
  const { enterGuestMode } = useAuth();

  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  async function startOffline() {
    localStorage.setItem('ff-onboarded', '1');
    setIsOnboarded(true);
    await enterGuestMode();
    router.replace('/setup');
  }

  function next() {
    if (isLast) {
      void startOffline();
    } else {
      setDir(1);
      setIndex((i) => i + 1);
    }
  }

  function goToCloudAuth() {
    localStorage.setItem('ff-onboarded', '1');
    setIsOnboarded(true);
    router.replace('/auth');
  }

  return (
    <div
      className="page-root-full flex flex-col overflow-hidden"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="flex items-center justify-between px-5 pt-4">
        <Link
          href="/welcome"
          className="text-[#9ca3af] text-xs font-medium px-2 py-1.5 hover:text-white transition-colors"
        >
          NisFlow Ecosystem
        </Link>
        <button
          type="button"
          onClick={() => void startOffline()}
          className="text-[#9ca3af] text-sm font-medium px-3 py-1.5 active:opacity-60 transition-opacity"
        >
          Skip
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-8 overflow-hidden">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={index}
            custom={dir}
            initial={{ opacity: 0, x: dir * 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -50 }}
            transition={{ duration: 0.26, ease: [0.25, 0.46, 0.45, 0.94] }}
            className="flex flex-col items-center text-center"
          >
            <div
              className="w-44 h-44 rounded-[36px] flex items-center justify-center mb-10"
              style={{
                background: `radial-gradient(circle at 40% 40%, ${slide.color}30, ${slide.color}10)`,
                border: `1px solid ${slide.color}30`,
              }}
            >
              <span className="text-8xl leading-none">{slide.emoji}</span>
            </div>

            <h1 className="text-3xl font-black text-white mb-4 leading-tight">{slide.title}</h1>
            <p className="text-[#9ca3af] text-base leading-relaxed max-w-[290px]">
              {slide.subtitle}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <div
        className="px-6 pb-8 flex flex-col gap-3"
        style={{ paddingBottom: 'max(32px, env(safe-area-inset-bottom, 32px))' }}
      >
        <div className="flex justify-center gap-2 mb-3">
          {SLIDES.map((_, i) => (
            <div
              key={i}
              className="h-2 rounded-full transition-all duration-300"
              style={{
                width: i === index ? 24 : 8,
                background: i === index ? '#f97316' : '#1f1f2e',
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={next}
          className="w-full h-14 rounded-2xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-bold text-base flex items-center justify-center gap-2 active:opacity-85 transition-opacity"
        >
          {isLast ? (
            <>
              <CloudOff className="w-4 h-4" />
              Start Offline (No Account)
            </>
          ) : (
            <>
              Next
              <ChevronRight className="w-5 h-5" />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={goToCloudAuth}
          className="w-full h-12 rounded-2xl bg-[#13131a] border border-[#1f1f2e] text-[#9ca3af] font-semibold text-sm flex items-center justify-center active:opacity-75"
        >
          Already have an account? Sign in for Cloud Sync
        </button>
      </div>
    </div>
  );
}
