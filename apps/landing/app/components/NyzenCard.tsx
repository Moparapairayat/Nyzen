import Image from 'next/image';
import { useId } from 'react';

/**
 * The NyZen card exactly as the app draws it (CardFace + VirtualCardView): the champagne-gold
 * sunburst on a deep matte base, the house name run huge across Signature, an equaliser on Pulse,
 * and printed finishes on Marble and Aurora. Text sits on top in the same places and proportions.
 */

export type CardDesign = 'jade' | 'burgundy' | 'signature' | 'pulse' | 'marble' | 'aurora';

type Face = {
  base: [string, string, string];
  star: string;
  motif?: 'wordmark' | 'bars' | 'surface';
  surface?: string;
  mark?: string;
  accent?: string;
  markTop?: boolean;
  label: string;
  shadow: number;
};

export const FACES: Record<CardDesign, Face> = {
  jade: { base: ['#0E4A40', '#0B3D35', '#062A24'], star: '#0B3D35', label: '#F6E7BF', shadow: 0.35 },
  burgundy: { base: ['#5C2130', '#471926', '#2C0E17'], star: '#471926', label: '#F6E7BF', shadow: 0.35 },
  signature: {
    base: ['#14401F', '#11361A', '#0C2713'],
    star: '#11361A',
    motif: 'wordmark',
    mark: '#215F2C',
    markTop: true,
    label: 'rgba(255,255,255,0.74)',
    shadow: 0.35,
  },
  pulse: {
    base: ['#15191B', '#0E1214', '#080B0C'],
    star: '#0E1214',
    motif: 'bars',
    mark: 'rgba(255,255,255,0.3)',
    accent: '#C8F04B',
    markTop: true,
    label: 'rgba(255,255,255,0.72)',
    shadow: 0.35,
  },
  marble: {
    base: ['#0E5A4C', '#0B3B33', '#072A24'],
    star: '#0B3B33',
    motif: 'surface',
    surface: '/brand/marble.jpg',
    label: '#FFFFFF',
    shadow: 0.62,
  },
  aurora: {
    base: ['#0E9E60', '#2AA9B4', '#EC3E94'],
    star: '#2AA9B4',
    motif: 'surface',
    surface: '/brand/aurora.jpg',
    label: '#FFFFFF',
    shadow: 0.55,
  },
};

// Champagne gold, lighter where the light catches the card.
export const RAY_LIGHT = '#F6E7BF';
export const RAY_DEEP = '#D2AE63';

// Server and browser can differ in the last digits of sin/cos; rounding keeps the SVG identical on both.
const r2 = (value: number) => Math.round(value * 100) / 100;

// The artwork is drawn on a fixed card and scaled by the browser.
export const W = 320;
export const H = 202;

export function rays(compact: boolean) {
  const unit = H;
  const cx = W * (compact ? 0.86 : 0.78);
  const cy = H * (compact ? 0.5 : 0.46);
  const clearLeft = W * (compact ? 0.6 : 0.5);
  const clearBottom = H * 0.7;
  const inner = unit * 0.19;
  const lines = Array.from({ length: 20 }, (_, index) => {
    const angle = (index / 20) * Math.PI * 2 - Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let length = index % 2 === 0 ? unit * 0.8 : unit * 0.52;
    if (cos < 0) length = Math.min(length, (cx - clearLeft) / -cos);
    if (sin > 0) length = Math.min(length, (clearBottom - cy) / sin);
    const reach = Math.max(length, inner);
    return {
      x1: r2(cx + cos * inner),
      y1: r2(cy + sin * inner),
      x2: r2(cx + cos * reach),
      y2: r2(cy + sin * reach),
    };
  });
  const star = r2(unit * 0.15);
  const starPath =
    `M ${cx} ${cy - star} Q ${cx} ${cy} ${cx + star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy + star} Q ${cx} ${cy} ${cx - star} ${cy} ` +
    `Q ${cx} ${cy} ${cx} ${cy - star} Z`;
  return { lines, cx: r2(cx), cy: r2(cy), heart: r2(unit * 0.2), stroke: r2(unit * 0.052), starPath };
}

export function bars(compact: boolean) {
  const count = compact ? 44 : 72;
  const pad = W * 0.06;
  const step = (W - pad * 2) / (count - 1);
  const lit = new Set(compact ? [10, 17, 22, 27, 33] : [16, 27, 35, 44, 52, 61]);
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    const floor = (0.6 + 0.07 * Math.sin(2.1 * t + 1.2)) * H;
    const wave = 0.12 + 0.2 * Math.sin(3.6 * t + 0.6) + 0.16 * Math.sin(7.7 * t + 2.2) + 0.18 * t;
    const on = lit.has(index);
    const length = Math.max(H * 0.05, wave * H) * (on ? 1.12 : 1);
    return { x: r2(pad + index * step), y: r2(floor - length), height: r2(length), on };
  });
}

/** Only the artwork, like the app's CardFace. */
export function CardArt({ design, compact = false }: { design: CardDesign; compact?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const face = FACES[design];

  if (face.motif === 'surface') {
    return (
      <svg className="nz-card-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
        <defs>
          <linearGradient id={`side${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#04140F" stopOpacity={0.42} />
            <stop offset="0.62" stopColor="#04140F" stopOpacity={0.06} />
            <stop offset="1" stopColor="#04140F" stopOpacity={0} />
          </linearGradient>
          <linearGradient id={`foot${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#04140F" stopOpacity={0} />
            <stop offset="1" stopColor="#04140F" stopOpacity={0.46} />
          </linearGradient>
        </defs>
        <image href={face.surface} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
        <rect x={0} y={0} width={W} height={H} fill={`url(#side${uid})`} />
        <rect x={0} y={H * 0.52} width={W} height={H * 0.48} fill={`url(#foot${uid})`} />
      </svg>
    );
  }

  const sun = rays(compact);
  return (
    <svg className="nz-card-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`base${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={face.base[0]} />
          <stop offset="0.55" stopColor={face.base[1]} />
          <stop offset="1" stopColor={face.base[2]} />
        </linearGradient>
        <linearGradient id={`ray${uid}`} gradientUnits="userSpaceOnUse" x1={W} y1={0} x2={W * 0.45} y2={H}>
          <stop offset="0" stopColor={RAY_LIGHT} />
          <stop offset="1" stopColor={RAY_DEEP} />
        </linearGradient>
        <radialGradient id={`sheen${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill={`url(#base${uid})`} />
      <ellipse cx={W * 0.18} cy={H * 0.05} rx={W * 0.75} ry={H * 0.85} fill={`url(#sheen${uid})`} />

      {face.motif === 'wordmark' ? (
        <text
          x={W * 0.1}
          y={H * 1.12}
          fill={face.mark}
          opacity={0.62}
          fontWeight={700}
          fontSize={H * 0.62}
          textLength={W * 0.84}
          lengthAdjust="spacingAndGlyphs"
          style={{ fontFamily: 'var(--font-sans), system-ui, sans-serif' }}
        >
          nyzen
        </text>
      ) : null}

      {face.motif === 'bars'
        ? bars(compact).map((bar, index) => (
            <rect
              key={index}
              x={bar.x}
              y={bar.y}
              width={Math.max(1.1, W * 0.0038)}
              height={bar.height}
              rx={W * 0.002}
              fill={bar.on ? face.accent : face.mark}
            />
          ))
        : null}

      {face.motif ? null : (
        <>
          <g opacity={0.94}>
            {sun.lines.map((ray, index) => (
              <line
                key={index}
                x1={ray.x1}
                y1={ray.y1}
                x2={ray.x2}
                y2={ray.y2}
                stroke={`url(#ray${uid})`}
                strokeWidth={sun.stroke}
                strokeLinecap="round"
              />
            ))}
            <circle cx={sun.cx} cy={sun.cy} r={sun.heart} fill={`url(#ray${uid})`} />
          </g>
          <path d={sun.starPath} fill={face.star} />
        </>
      )}
    </svg>
  );
}

type NyzenCardProps = {
  design: CardDesign;
  holder?: string;
  last4?: string;
  validThru?: string;
  network?: 'visa' | 'mastercard';
  kind?: string;
  className?: string;
};

/** A whole NyZen card, laid out like the app's VirtualCardView. */
export function NyzenCard({
  design,
  holder = 'AYESHA RAHMAN',
  last4 = '2704',
  validThru = '09/29',
  network = 'visa',
  kind = 'Debit',
  className,
}: NyzenCardProps) {
  const face = FACES[design];
  const style = {
    '--nz-label': face.label,
    '--nz-shadow': `rgba(0,0,0,${face.shadow})`,
    '--nz-blur': face.shadow > 0.5 ? '5px' : '3px',
  } as React.CSSProperties;

  const networkMark = (
    <span className="nz-network">
      <small>{kind.toUpperCase()}</small>
      {network === 'mastercard' ? (
        <span className="nz-mc">
          <i />
          <i />
        </span>
      ) : (
        <b className="nz-visa">VISA</b>
      )}
    </span>
  );

  return (
    <div className={`nz-card ${className ?? ''}`} style={style}>
      <CardArt design={design} />
      <div className="nz-content">
        <div className="nz-top">
          <Image className="nz-wordmark" src="/brand/nyzen-wordmark.png" alt="NyZen" width={486} height={143} />
          {face.markTop ? networkMark : null}
        </div>
        <div className="nz-chip-row">
          <span className="nz-chip">
            <i className="h1" />
            <i className="h2" />
            <i className="v" />
          </span>
          <svg className="nz-contactless" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
            <path d="M8.5 16.5a6 6 0 0 0 0-9M12 19.5a10 10 0 0 0 0-15M15.5 22a14 14 0 0 0 0-20" />
          </svg>
        </div>
        <span className="nz-number">••••&nbsp;&nbsp;{last4}</span>
        <div className="nz-bottom">
          <span className="nz-holder">
            <small>CARD HOLDER</small>
            <b>{holder}</b>
          </span>
          <span>
            <small>VALID THRU</small>
            <b>{validThru}</b>
          </span>
          {face.markTop ? null : networkMark}
        </div>
      </div>
    </div>
  );
}
