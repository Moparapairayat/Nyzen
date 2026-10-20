import { FAQS } from '../lib/faq';
import { SITE } from '../lib/waitlist';

/**
 * Tells search engines what NyZen is: the company, the app, the site, and the FAQ, which can
 * show as questions and answers right in the results.
 */
export function StructuredData() {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE}/#organization`,
        name: 'NyZen',
        url: SITE,
        logo: `${SITE}/icon.png`,
        email: 'hello@nyzen.one',
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        name: 'NyZen',
        url: SITE,
        inLanguage: 'en',
        publisher: { '@id': `${SITE}/#organization` },
      },
      {
        '@type': 'MobileApplication',
        name: 'NyZen',
        operatingSystem: 'iOS, Android',
        applicationCategory: 'FinanceApplication',
        description:
          'A wallet for dollars and USDT with your own account details to get paid from abroad, transfers home to bKash, Nagad and banks in Bangladesh, and virtual Visa and Mastercard cards.',
        url: SITE,
        publisher: { '@id': `${SITE}/#organization` },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // Plain JSON, with "<" escaped so text can never close the script tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
