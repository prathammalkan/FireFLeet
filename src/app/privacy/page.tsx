import type { Metadata } from 'next';
import { Shield } from 'lucide-react';
import { AuthConditionalNav, BackButton } from '@/components/ui/LegalPageChrome';

export const metadata: Metadata = {
  title: 'Privacy Policy — FireFleet',
  description:
    'Learn how FireFleet collects, encrypts, caches, and deletes your personal finance data under the Indian IT Act 2000 and DPDP Act 2023.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPolicy() {
  const navBottom = 'calc(64px + env(safe-area-inset-bottom, 0px))';

  return (
    <div
      className="page-root overflow-y-auto scroll-container"
      style={{ paddingBottom: `calc(${navBottom} + 24px)` }}
    >
      <div
        className="max-w-md mx-auto px-5 pb-6"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
      >
        <header className="flex items-center gap-3 mb-6">
          <BackButton />
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 text-[#f97316]" />
            <h1 className="text-xl font-black text-white">Privacy Policy</h1>
          </div>
        </header>

        <div className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl p-5 space-y-6">
          <p className="text-sm text-[#9ca3af] leading-relaxed">
            Last updated: December 2026
          </p>

          <section>
            <h2 className="text-base font-bold text-white mb-2">1. Information We Collect</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              We collect only the information you explicitly provide to operate FireFleet: your email address (for authentication), expense amounts, categories, optional notes, budget periods, and display preferences. We do not collect bank credentials, SMS logs, or advertising identifiers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">2. How Data is Stored</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              Your data is stored securely using Supabase cloud infrastructure with strict Row Level Security (RLS) so only your authenticated session can access your rows. All data is encrypted in transit and at rest. We do not sell your personal data under any circumstances.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">3. Third-Party Services</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              We use trusted third-party services to operate our application, including Google OAuth for authentication, Supabase for database and authentication services, and Vercel for hosting.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">4. Your Rights &amp; Consent Withdrawal</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              You have the right to access, export, modify, or erase your personal data and withdraw consent at any time. You can export your history as CSV, clear all budgets and transactions via <strong>Settings &rarr; Reset all data</strong>, or permanently delete your account and authentication profile via <strong>Settings &rarr; Delete account permanently</strong> (or by emailing{' '}
              <a href="mailto:firefleet.app@gmail.com" className="text-[#f97316] underline">
                firefleet.app@gmail.com
              </a>
              ).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">5. Cookies, Local Storage &amp; Android Offline Vault</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              We use local storage strictly for essential UI preferences (such as theme and onboarding state) and an account-isolated IndexedDB cache or on-device Android SQLite database for offline-first operation. Biometric app lock checks run purely on-device via Android BiometricPrompt—biometric templates never leave your phone. All cloud-cached data and local UI keys are automatically cleared when you sign out, reset your data, or delete your account. We do not use tracking cookies.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">6. Data Retention</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              We retain your expense data for as long as your account is active. When you delete your account via Settings or submit a deletion request, all associated financial and personal records are permanently deleted from active servers immediately (and any backup snapshots rotate out within 30 days).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">7. Children&apos;s Privacy (DPDP Act 2023)</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              In accordance with India&apos;s Digital Personal Data Protection (DPDP) Act, 2023, FireFleet is intended for users aged 18 and above. Individuals under the age of 18 may only use the service with verifiable parental or legal guardian consent. We do not knowingly process personal data of minors without verifiable parental consent, and any such data identified will be promptly deleted.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">8. Indian IT Act 2000 &amp; DPDP Act 2023 Compliance</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              This policy is published in accordance with Rule 3(1) of the Information Technology (Intermediary Guidelines) Rules, 2011, under the Information Technology Act, 2000, and complies with the Digital Personal Data Protection (DPDP) Act, 2023 regarding itemized notice, purpose limitation, and data principal rights.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">9. Contact Us</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              If you have any questions about this Privacy Policy, please contact us at:{' '}
              <a href="mailto:firefleet.app@gmail.com" className="text-[#f97316] underline">
                firefleet.app@gmail.com
              </a>
            </p>
          </section>
        </div>
      </div>
      <AuthConditionalNav />
    </div>
  );
}
