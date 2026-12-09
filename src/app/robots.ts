import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://fire-f-leet.vercel.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/welcome', '/onboarding', '/privacy', '/terms', '/legal'],
        disallow: ['/api/', '/auth/', '/history', '/analytics', '/settings', '/setup'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
