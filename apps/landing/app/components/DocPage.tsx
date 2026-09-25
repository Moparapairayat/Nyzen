import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate } from '../lib/company';
import { Footer } from './Footer';
import { Header } from './Header';

export type DocSection = { id: string; title: string; body: ReactNode };

type DocPageProps = {
  eyebrow: string;
  title: string;
  intro: ReactNode;
  /** ISO date the text last changed. */
  updated?: string;
  /** Long documents read as numbered sections with a contents list beside them. */
  sections?: DocSection[];
  children?: ReactNode;
  /** Where "back" goes, e.g. the legal index for a policy. */
  back?: { href: string; label: string };
};

/**
 * The frame every page other than the home page shares: the site header, a dark band with the
 * page's title, then the text on paper, with a contents list for long documents.
 */
export function DocPage({ eyebrow, title, intro, updated, sections, children, back }: DocPageProps) {
  return (
    <>
      <Header />
      <div className="page-content">
        <header className="doc-hero">
          <div className="container doc-hero-inner">
            {back ? (
              <Link className="doc-back" href={back.href}>
                ← {back.label}
              </Link>
            ) : null}
            <span className="eyebrow eyebrow-dark">{eyebrow}</span>
            <h1 className="doc-title">{title}</h1>
            <div className="doc-intro">{intro}</div>
            {updated ? <p className="doc-updated">Last updated {formatDate(updated)}</p> : null}
          </div>
        </header>

        <main className="doc-body">
          <div className={`container ${sections?.length ? 'doc-layout' : 'doc-single'}`}>
            {sections?.length ? (
              <nav className="doc-toc" aria-label="On this page">
                <b>On this page</b>
                <ol>
                  {sections.map((section) => (
                    <li key={section.id}>
                      <a href={`#${section.id}`}>{section.title}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : null}
            <article className="doc-article">
              {children}
              {sections?.map((section, index) => (
                <section key={section.id} id={section.id} className="doc-section">
                  <h2>
                    <span className="doc-num">{String(index + 1).padStart(2, '0')}</span>
                    {section.title}
                  </h2>
                  {section.body}
                </section>
              ))}
            </article>
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
}

/** A highlighted note inside a document: what matters most, said once. */
export function DocNote({ tone = 'info', title, children }: { tone?: 'info' | 'warn'; title?: string; children: ReactNode }) {
  return (
    <div className={`doc-note ${tone === 'warn' ? 'is-warn' : ''}`} role="note">
      {title ? <b>{title}</b> : null}
      <div>{children}</div>
    </div>
  );
}

/** A plain table for fees, partners and the like; it scrolls sideways on a phone. */
export function DocTable({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption?: string }) {
  return (
    <div className="doc-table-wrap">
      {/* Four columns or more scroll sideways on a phone; fewer fit its width. */}
      <table className={`doc-table ${head.length > 3 ? 'is-wide' : ''}`}>
        {caption ? <caption>{caption}</caption> : null}
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
