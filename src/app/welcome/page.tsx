import type { Metadata } from 'next';
import Link from 'next/link';
import { Flame, ShieldCheck, Zap, BarChart3, ArrowRight, Layers } from 'lucide-react';

export const metadata: Metadata = {
  title: 'FireFleet — Daily Safe-to-Spend Engine | NisFlow Finance',
  description:
    'Discover FireFleet: instant expense logging, integer-cent daily safe-to-spend pace, and Supabase RLS privacy — part of the NisFlow Finance ecosystem.',
  alternates: { canonical: '/welcome' },
};

const HIGHLIGHTS = [
  {
    icon: Zap,
    title: 'Daily Safe-to-Spend Pace',
    description:
      'Know what you can safely spend today with integer-cent arithmetic across weekly, monthly, or custom cycles.',
  },
  {
    icon: BarChart3,
    title: 'Instant Mobile Entry & Charts',
    description:
      'Log expenses in seconds with a custom numpad, category breakdown, 7-day pace chart, and 5-second swipe undo.',
  },
  {
    icon: ShieldCheck,
    title: 'Privacy & DPDP-Aligned Controls',
    description:
      'Row Level Security per account, account-isolated device caching, instant CSV export, and self-serve account deletion.',
  },
];

export default function WelcomePage() {
  return (
    <main className="page-root-full px-5 py-8">
      <div className="max-w-md mx-auto flex flex-col gap-6">
        {/* NisFlow Finance Ecosystem Banner */}
        <div className="rounded-2xl bg-[#f97316]/10 border border-[#f97316]/30 px-4 py-3 flex items-start gap-3">
          <Layers className="w-5 h-5 text-[#f97316] shrink-0 mt-0.5" />
          <p className="text-xs text-[#9ca3af] leading-relaxed">
            <strong className="text-white">NisFlow Finance Ecosystem:</strong> FireFleet&apos;s daily safe-to-spend engine is part of the NisFlow Finance ecosystem, built as a fast daily-expense companion.
          </p>
        </div>

        {/* Hero */}
        <header className="text-center pt-2">
          <div className="w-20 h-20 rounded-[28px] bg-gradient-to-br from-[#f97316] to-[#ea580c] mx-auto mb-5 flex items-center justify-center shadow-2xl shadow-orange-500/30">
            <Flame className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">
            Spend Smarter Every Day
          </h1>
          <p className="text-sm text-[#9ca3af] mt-2 leading-relaxed">
            FireFleet turns your budget into one clear daily safe-to-spend number — backed by instant cloud sync and strict account isolation.
          </p>
        </header>

        {/* CTAs */}
        <div className="flex flex-col gap-3">
          <Link
            href="/auth"
            className="w-full h-14 rounded-2xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-bold text-base flex items-center justify-center gap-2 active:opacity-85 transition-opacity"
          >
            Get Started <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/onboarding"
            className="w-full h-12 rounded-2xl bg-[#13131a] border border-[#1f1f2e] text-white font-semibold text-sm flex items-center justify-center active:bg-[#1a1a24] transition-colors"
          >
            Take Quick Tour
          </Link>
        </div>

        {/* Features */}
        <section aria-label="Key features" className="flex flex-col gap-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl p-4 flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#f97316]/12 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[#f97316]" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">{item.title}</h2>
                  <p className="text-xs text-[#9ca3af] mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Public Legal Footer */}
        <footer className="pt-2 pb-6 text-center text-xs text-[#9ca3af]">
          <p className="mb-3">
            FireFleet is a personal expense tracker — not a bank, NBFC, or financial advisor.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/privacy" className="hover:text-white underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white underline">
              Terms of Service
            </Link>
            <Link href="/legal" className="hover:text-white underline">
              Licenses &amp; Legal
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
