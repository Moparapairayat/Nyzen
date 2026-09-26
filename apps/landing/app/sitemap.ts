import type { MetadataRoute } from 'next';
import { SITE } from './lib/waitlist';

// Every page worth finding in search. Payment links and statement checks are private and left out.
const PAGES: Array<{ path: string; priority: number; changeFrequency: 'weekly' | 'monthly' }> = [
  { path: '', priority: 1, changeFrequency: 'weekly' },
  { path: '/fees', priority: 0.8, changeFrequency: 'monthly' },
  { path: '/help', priority: 0.7, changeFrequency: 'monthly' },
  { path: '/security', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/contact', priority: 0.6, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/privacy', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/legal', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/legal/card-terms', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/legal/licensing', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/legal/complaints', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/legal/kyc-aml', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/referral-terms', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/delete-account', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/verify/statement', priority: 0.3, changeFrequency: 'monthly' },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((page) => ({
    url: `${SITE}${page.path}`,
    lastModified: new Date(),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
