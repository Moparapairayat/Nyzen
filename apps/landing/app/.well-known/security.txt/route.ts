import { COMPANY } from '../../lib/company';

/**
 * Where security researchers look first (RFC 9116): who to write to, and the rules. It must carry
 * an expiry, so it is always a year from now.
 */
export function GET() {
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const body = [
    `Contact: mailto:${COMPANY.emails.security}`,
    `Expires: ${expires}`,
    'Preferred-Languages: en, bn',
    `Canonical: ${COMPANY.site}/.well-known/security.txt`,
    `Policy: ${COMPANY.site}/security#report`,
    '',
  ].join('\n');

  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}
