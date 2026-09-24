import type { MetadataRoute } from 'next';
import { SITE } from './lib/waitlist';

export default function robots(): MetadataRoute.Robots {
  return {
    // /og stays open: X and other link-preview bots honour robots.txt and need it for share images.
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
