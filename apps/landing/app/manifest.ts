import type { MetadataRoute } from 'next';

/** Lets phones add the site to the home screen with NyZen's name, icon and colours. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NyZen — Dollar & USDT wallet and virtual cards',
    short_name: 'NyZen',
    description: 'Hold dollars and USDT, get paid from abroad and spend with virtual cards.',
    start_url: '/',
    display: 'standalone',
    background_color: '#021A17',
    theme_color: '#021A17',
    categories: ['finance'],
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
