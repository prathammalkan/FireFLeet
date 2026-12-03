import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { ThemeSync } from "@/components/ui/ThemeSync";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
  display: "swap",
  preload: true,
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://fire-f-leet.vercel.app";

const SOFTWARE_APP_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "FireFleet",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web, iOS, Android",
  description:
    "Track daily expenses and calculate your safe-to-spend pace with integer-cent precision. Part of the NisFlow Finance ecosystem.",
  url: APP_URL,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
  isPartOf: {
    "@type": "Organization",
    name: "NisFlow Finance",
  },
};

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: "FireFleet — Plan Your Wealth",
  description:
    "Track expenses, manage your daily safe-to-spend pace, and stay on budget. Part of the NisFlow Finance ecosystem.",
  alternates: {
    canonical: "/",
  },
  manifest: "/manifest.json",
  openGraph: {
    type: "website",
    url: APP_URL,
    siteName: "FireFleet",
    title: "FireFleet — Plan Your Wealth",
    description:
      "Daily safe-to-spend budget tracker with integer-cent accuracy and instant cloud sync. Part of the NisFlow Finance ecosystem.",
    images: [
      {
        url: "/icons/icon-512x512.png",
        width: 512,
        height: 512,
        alt: "FireFleet App Icon",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "FireFleet — Plan Your Wealth",
    description:
      "Daily safe-to-spend budget tracker with integer-cent accuracy. Part of the NisFlow Finance ecosystem.",
    images: ["/icons/icon-512x512.png"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FireFleet",
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
    "format-detection": "telephone=no,date=no,address=no,email=no", // prevent iOS auto-linking
  },
  icons: {
    apple: [{ url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" }],
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#f97316",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // NOTE: no maximumScale or userScalable — accessibility requirement
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <body className="bg-[#0a0a0f] text-white antialiased overscroll-none">
        <script type="application/ld+json">{JSON.stringify(SOFTWARE_APP_JSON_LD)}</script>
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
