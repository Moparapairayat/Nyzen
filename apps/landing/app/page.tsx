import type { Metadata } from 'next';
import { Cards } from './components/Cards';
import { Closing } from './components/Closing';
import { Contact } from './components/Contact';
import { Faq } from './components/Faq';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { GetPaid } from './components/GetPaid';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { Kinetic } from './components/Kinetic';
import { PointerGlow } from './components/PointerGlow';
import { Pricing } from './components/Pricing';
import { RefInvite } from './components/RefInvite';
import { ScrollFx } from './components/ScrollFx';
import { Security } from './components/Security';
import { Services } from './components/Services';
import { Steps } from './components/Steps';
import { StructuredData } from './components/StructuredData';
import { Tour } from './components/Tour';
import { DEFAULT_DESIGN, cleanCode, isDesign } from './lib/waitlist';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** A shared referral link previews as the sharer's own founding card. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const params = await searchParams;
  const ref = cleanCode(typeof params.ref === 'string' ? params.ref : null);
  if (!ref) return {};
  const c = typeof params.c === 'string' && isDesign(params.c) ? params.c : DEFAULT_DESIGN;
  const image = { url: `/og?ref=${ref}&c=${c}`, width: 1200, height: 630 };
  const title = 'Join me on NyZen';
  const description = 'I saved a spot on the NyZen waitlist. Join with my link and we both move up the line.';
  return {
    // Every invite link is the same page; keep them out of search and point to the real one.
    alternates: { canonical: '/' },
    robots: { index: false, follow: true },
    openGraph: { title, description, type: 'website', url: '/', siteName: 'NyZen', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}

export default function Page() {
  return (
    <>
      <StructuredData />
      <PointerGlow />
      <RefInvite />
      <ScrollFx />
      <Header />
      <div className="page-content">
      <main>
        <Hero />
        <Kinetic />
        <Tour />
        <Features />
        <Services />
        <Cards />
        <GetPaid />
        <Security />
        <Pricing />
        <Steps />
        <Faq />
        <Contact />
      </main>
      <Closing />
      </div>
      <Footer />
    </>
  );
}
