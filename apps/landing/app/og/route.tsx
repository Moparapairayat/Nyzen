import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { FACES, H, RAY_DEEP, RAY_LIGHT, W, bars, rays, type CardDesign } from '../components/NyzenCard';
import { API, DEFAULT_DESIGN, MOCK, cleanCode, fmt, isDesign, type Spot } from '../lib/waitlist';

/**
 * The picture shown when a NyZen link is shared: with a referral code, the sharer's own
 * founding card and place in line; without one, the plain NyZen card. `download=1` serves the
 * same image as a file to save. The card is drawn the way the app draws it.
 */

export const runtime = 'nodejs';

const root = process.cwd();
const cache = new Map<string, Promise<Buffer>>();
const file = (path: string) => {
  if (!cache.has(path)) cache.set(path, readFile(join(/*turbopackIgnore: true*/ root, path)));
  return cache.get(path)!;
};
const dataUri = async (path: string, type: string) => `data:${type};base64,${(await file(path)).toString('base64')}`;

async function lookup(code: string): Promise<Spot | null> {
  if (!code) return null;
  try {
    const res = await fetch(`${API}/waitlist/${code}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
    });
    return res.ok ? ((await res.json()) as Spot) : null;
  } catch {
    return null;
  }
}

/** Preview mode has no backend, so the card is drawn from what the page passes along. */
function previewSpot(url: URL, code: string): Spot | null {
  if (!code) return null;
  const n = Math.max(1, Number(url.searchParams.get('n')) || 847);
  return {
    first_name: url.searchParams.get('name')?.slice(0, 24) || 'Sophia',
    position: Math.max(1, Number(url.searchParams.get('p')) || n),
    joined_as: n,
    founding: n <= 1000,
    total: n,
    referral_code: code,
    referrals: 0,
    places_per_referral: 10,
  };
}

/** The card's artwork as a standalone SVG, the same shapes CardArt draws in the page. */
async function artwork(design: CardDesign): Promise<string> {
  const face = FACES[design];
  let body: string;

  if (face.motif === 'surface' && face.surface) {
    const photo = await dataUri(`public${face.surface}`, 'image/jpeg');
    body =
      `<defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#04140F" stop-opacity="0.42"/>` +
      `<stop offset="0.62" stop-color="#04140F" stop-opacity="0.06"/><stop offset="1" stop-color="#04140F" stop-opacity="0"/></linearGradient>` +
      `<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04140F" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#04140F" stop-opacity="0.46"/></linearGradient></defs>` +
      `<image href="${photo}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>` +
      `<rect width="${W}" height="${H}" fill="url(#s)"/><rect y="${H * 0.52}" width="${W}" height="${H * 0.48}" fill="url(#f)"/>`;
  } else {
    const defs =
      `<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${face.base[0]}"/>` +
      `<stop offset="0.55" stop-color="${face.base[1]}"/><stop offset="1" stop-color="${face.base[2]}"/></linearGradient>` +
      `<linearGradient id="r" gradientUnits="userSpaceOnUse" x1="${W}" y1="0" x2="${W * 0.45}" y2="${H}">` +
      `<stop offset="0" stop-color="${RAY_LIGHT}"/><stop offset="1" stop-color="${RAY_DEEP}"/></linearGradient>` +
      `<radialGradient id="h" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity="0.14"/>` +
      `<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`;
    let motif = '';
    if (face.motif === 'bars') {
      motif = bars(false)
        .map(
          (bar) =>
            `<rect x="${bar.x}" y="${bar.y}" width="${Math.max(1.1, W * 0.0038)}" height="${bar.height}" rx="${W * 0.002}" fill="${bar.on ? face.accent : face.mark}"/>`,
        )
        .join('');
    } else if (face.motif === 'wordmark') {
      // SVG text has no font in the renderer, so Signature's huge name is laid in as the wordmark image instead.
      const mark = await dataUri('public/brand/nyzen-wordmark.png', 'image/png');
      motif = `<image href="${mark}" x="${W * 0.06}" y="${H * 0.5}" width="${W * 0.9}" height="${W * 0.9 * (143 / 486)}" opacity="0.18"/>`;
    } else {
      const sun = rays(false);
      motif =
        `<g opacity="0.94">` +
        sun.lines
          .map(
            (ray) =>
              `<line x1="${ray.x1}" y1="${ray.y1}" x2="${ray.x2}" y2="${ray.y2}" stroke="url(#r)" stroke-width="${sun.stroke}" stroke-linecap="round"/>`,
          )
          .join('') +
        `<circle cx="${sun.cx}" cy="${sun.cy}" r="${sun.heart}" fill="url(#r)"/></g><path d="${sun.starPath}" fill="${face.star}"/>`;
    }
    body =
      defs +
      `<rect width="${W}" height="${H}" fill="url(#b)"/>` +
      `<ellipse cx="${W * 0.18}" cy="${H * 0.05}" rx="${W * 0.75}" ry="${H * 0.85}" fill="url(#h)"/>` +
      motif;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}">${body}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const CONTACTLESS = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M8.5 16.5a6 6 0 0 0 0-9M12 19.5a10 10 0 0 0 0-15M15.5 22a14 14 0 0 0 0-20"/></svg>',
).toString('base64')}`;

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = cleanCode(url.searchParams.get('ref'));
  const requested = url.searchParams.get('c');
  const design: CardDesign = isDesign(requested) ? requested : DEFAULT_DESIGN;
  const face = FACES[design];
  const spot = MOCK ? previewSpot(url, code) : await lookup(code);

  const [art, wordmark, font500, font700, font800] = await Promise.all([
    artwork(design),
    dataUri('public/brand/nyzen-wordmark.png', 'image/png'),
    file('app/og/fonts/jakarta-500.woff'),
    file('app/og/fonts/jakarta-700.woff'),
    file('app/og/fonts/jakarta-800.woff'),
  ]);

  const name = spot?.first_name ? titleCase(spot.first_name) : null;
  const holder = (name ?? 'Your name').toUpperCase();
  const number = spot ? String(spot.joined_as).padStart(4, '0').slice(-4) : '2704';
  const mastercard = design === 'aurora' || design === 'pulse';
  const networkOnTop = !!face.markTop;

  // The card, in the app's proportions: everything measured in hundredths of its height.
  const CH = 330;
  const CW = Math.round((CH * W) / H);
  const u = CH / 100;
  const label = face.label;

  const network = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
      <span style={{ fontSize: 4 * u, letterSpacing: 0.1 * 4 * u, color: label, opacity: 0.85, marginBottom: 1.5 * u }}>
        {spot?.founding ? 'FOUNDER' : 'DEBIT'}
      </span>
      {mastercard ? (
        <div style={{ display: 'flex' }}>
          <div style={{ width: 13 * u, height: 13 * u, borderRadius: 999, background: '#EB001B' }} />
          <div
            style={{
              width: 13 * u,
              height: 13 * u,
              borderRadius: 999,
              background: '#F79E1B',
              opacity: 0.92,
              marginLeft: -5 * u,
            }}
          />
        </div>
      ) : (
        <span style={{ fontSize: 10 * u, fontWeight: 800, lineHeight: 1, transform: 'skewX(-12deg)' }}>VISA</span>
      )}
    </div>
  );

  const dot = (
    <div style={{ width: 1.8 * u, height: 1.8 * u, borderRadius: 999, background: '#fff', marginRight: 1.4 * u }} />
  );

  const card = (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        width: CW,
        height: CH,
        borderRadius: `${CW * 0.047}px / ${CH * 0.075}px`,
        color: '#fff',
        boxShadow: '0 50px 90px rgba(0,0,0,0.6)',
        transform: 'rotate(-7deg)',
      }}
    >
      <img
        src={art}
        width={CW}
        height={CH}
        alt=""
        style={{ position: 'absolute', top: 0, left: 0, borderRadius: `${CW * 0.047}px / ${CH * 0.075}px` }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: CW,
          height: CH,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: `${8.8 * u}px ${10.3 * u}px ${8.3 * u}px`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <img
            src={wordmark}
            width={Math.round(12.75 * u * (486 / 143))}
            height={Math.round(12.75 * u)}
            alt=""
            style={{ flexShrink: 0 }}
          />
          {networkOnTop ? network : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              position: 'relative',
              display: 'flex',
              width: 20 * u,
              height: 15.5 * u,
              borderRadius: 3 * u,
              background: 'linear-gradient(135deg, #e9ebee, #b9bec4 55%, #dadde1)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: '33%',
                height: 1,
                background: 'rgba(90,96,104,0.45)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: '66%',
                height: 1,
                background: 'rgba(90,96,104,0.45)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: '45%',
                width: 1,
                background: 'rgba(90,96,104,0.45)',
              }}
            />
          </div>
          <img src={CONTACTLESS} width={10 * u} height={10 * u} alt="" style={{ marginLeft: 4.8 * u, opacity: 0.85 }} />
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            fontSize: 8.5 * u,
            fontWeight: 700,
            letterSpacing: 0.16 * 8.5 * u,
          }}
        >
          {dot}
          {dot}
          {dot}
          {dot}
          <span style={{ marginLeft: 2 * u }}>{number}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 4 * u, letterSpacing: 0.4 * u, color: label, opacity: 0.85 }}>CARD HOLDER</span>
            <span style={{ fontSize: 5.8 * u, fontWeight: 700, letterSpacing: 0.3 * u, marginTop: 0.8 * u }}>
              {holder}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 4 * u, letterSpacing: 0.4 * u, color: label, opacity: 0.85 }}>VALID THRU</span>
            <span style={{ fontSize: 5.8 * u, fontWeight: 700, letterSpacing: 0.3 * u, marginTop: 0.8 * u }}>
              09/29
            </span>
          </div>
          {networkOnTop ? <div style={{ display: 'flex', width: 13 * u }} /> : network}
        </div>
      </div>
    </div>
  );

  const image = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 84px',
        background: 'radial-gradient(ellipse 60% 90% at 78% 50%, #0b5a4f 0%, #021a17 58%, #010c0b 100%)',
        color: '#fff',
        fontFamily: 'Jakarta',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', width: 470 }}>
        <img src={wordmark} height={40} width={Math.round(40 * (486 / 143))} alt="" />
        <div
          style={{
            display: 'flex',
            marginTop: 44,
            fontSize: 58,
            fontWeight: 800,
            lineHeight: 1.04,
            letterSpacing: -2,
          }}
        >
          {spot ? `${name ?? 'A friend'} saved a spot on NyZen.` : 'Money, without the noise.'}
        </div>
        {spot ? (
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 26 }}>
            {spot.founding ? (
              <span
                style={{
                  display: 'flex',
                  padding: '8px 16px',
                  borderRadius: 999,
                  background: 'rgba(246,231,191,0.14)',
                  color: '#F6E7BF',
                  fontSize: 22,
                  fontWeight: 700,
                  marginRight: 14,
                }}
              >
                Founding member
              </span>
            ) : null}
            <span style={{ fontSize: 24, fontWeight: 700, color: '#5eead4' }}>#{fmt(spot.position)} in line</span>
          </div>
        ) : null}
        <div style={{ display: 'flex', marginTop: 30, fontSize: 24, fontWeight: 500, color: 'rgba(255,255,255,0.68)' }}>
          {spot ? 'Join with my link and we both move up.' : 'Send, spend, convert and get paid. Join at nyzen.one'}
        </div>
      </div>
      {card}
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Jakarta', data: font500, weight: 500, style: 'normal' },
        { name: 'Jakarta', data: font700, weight: 700, style: 'normal' },
        { name: 'Jakarta', data: font800, weight: 800, style: 'normal' },
      ],
    },
  );

  if (url.searchParams.get('download') === '1') {
    image.headers.set('Content-Disposition', `attachment; filename="nyzen-${code || 'card'}.png"`);
  }
  image.headers.set('Cache-Control', 'public, max-age=300, s-maxage=300');
  return image;
}
