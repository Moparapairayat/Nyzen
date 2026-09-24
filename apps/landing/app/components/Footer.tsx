import Image from 'next/image';
import { IconMail } from './icons';

// Links start from the home page so they work from any page on the site.
const COLUMNS = [
  {
    title: 'Product',
    links: [
      ['Features', '/#features'],
      ['All services', '/#services'],
      ['Cards', '/#cards'],
      ['Get paid', '/#get-paid'],
      ['Pricing', '/#pricing'],
    ],
  },
  {
    title: 'Company',
    links: [
      ['Security', '/#security'],
      ['Contact', '/#contact'],
      ['FAQ', '/#faq'],
    ],
  },
];

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Image src="/brand/nyzen-wordmark.png" alt="NyZen" width={486} height={143} />
          <p>A calmer way to move through money.</p>
          <a className="footer-mail" href="mailto:hello@nyzen.app">
            <IconMail size={16} /> hello@nyzen.app
          </a>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title} className="footer-col">
            <b>{column.title}</b>
            {column.links.map(([label, href]) => (
              <a key={label} href={href}>
                {label}
              </a>
            ))}
          </div>
        ))}
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} NyZen. All rights reserved.</span>
        <span>Rates and fees shown on this site are examples or current list prices. The app shows the exact figures before you confirm.</span>
      </div>
      <div className="footer-giant" aria-hidden>
        nyzen
      </div>
    </footer>
  );
}
