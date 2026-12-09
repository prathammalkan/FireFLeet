import type { Metadata } from 'next';
import { Scale } from 'lucide-react';
import { AuthConditionalNav, BackButton } from '@/components/ui/LegalPageChrome';

export const metadata: Metadata = {
  title: 'Licenses & Legal — FireFleet',
  description:
    'Open source licenses, regulatory compliance disclosures (India IT Act 2000 & DPDP Act 2023), and Grievance Officer contact details for FireFleet.',
  alternates: { canonical: '/legal' },
};

export default function LegalLicenses() {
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
            <Scale className="w-6 h-6 text-[#f97316]" />
            <h1 className="text-xl font-black text-white">Licenses &amp; Legal</h1>
          </div>
        </header>

        <div className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl p-5 space-y-6">
          <p className="text-sm text-[#9ca3af] leading-relaxed">
            Last updated: December 2026
          </p>

          <section>
            <h2 className="text-base font-bold text-white mb-2">1. Open Source Licenses</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              FireFleet is built using various open source technologies. Most dependencies, including React, Next.js, and Tailwind CSS, are licensed under the MIT License. We are grateful to the open source community for their contributions.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">2. Regulatory Compliance Overview</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              We strive to maintain compliance with relevant digital data protection laws, including the Indian Information Technology Act, 2000, and the Digital Personal Data Protection (DPDP) Act, 2023. Our data practices are designed to ensure user privacy and security.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">3. Data Processing Agreement Summary</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              When using third-party subprocessors like Supabase and Vercel, data processing is governed by strict agreements that ensure they only process data in accordance with our instructions and maintain appropriate security measures.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-white mb-2">4. Grievance Officer</h2>
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              In accordance with the Information Technology Act, 2000 and rules made thereunder (including Rule 5(9)), as well as the Digital Personal Data Protection Act, 2023, the name and contact details of the Grievance Officer are provided below:
              <br /><br />
              <strong>Name:</strong> Pratham Malkan<br />
              <strong>Designation:</strong> Grievance Officer, FireFleet (NisFlow Finance Ecosystem)<br />
              <strong>City:</strong> Bengaluru, Karnataka, India<br />
              <strong>Email:</strong>{' '}
              <a href="mailto:firefleet.app@gmail.com" className="text-[#f97316] underline">
                firefleet.app@gmail.com
              </a>
              <br />
              <strong>Note:</strong> Please include &quot;Grievance Officer&quot; in the subject line of your email for prompt attention within statutory timelines.
            </p>
          </section>
        </div>
      </div>
      <AuthConditionalNav />
    </div>
  );
}
