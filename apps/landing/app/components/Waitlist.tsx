'use client';

import { useEffect, useRef, useState, type FormEvent, useSyncExternalStore } from 'react';
import {
  DEFAULT_DESIGN,
  DESIGN_KEY,
  PULSE_UNLOCK,
  REF_KEY,
  STORE_KEY,
  TIERS,
  WAITLIST_DESIGNS,
  cleanCode,
  fetchSpot,
  fetchStats,
  fmt,
  joinWaitlist,
  MOCK,
  resetPreview,
  isDesign,
  readStore,
  shareUrl,
  writeStore,
  type Spot,
  type Stats,
} from '../lib/waitlist';
import { IconArrow, IconCheck, IconLink, IconSparkle } from './icons';
import { NyzenCard, type CardDesign } from './NyzenCard';

// The card design someone picked, kept in the browser so it survives a reload.
const designListeners = new Set<() => void>();
const subscribeDesign = (listener: () => void) => {
  designListeners.add(listener);
  return () => {
    designListeners.delete(listener);
  };
};
const readDesign = (): CardDesign => {
  const saved = readStore(DESIGN_KEY);
  return isDesign(saved) ? saved : DEFAULT_DESIGN;
};

/** Counts up to a number once, so the live figures arrive with a little life. */
function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now();
    const from = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 1200);
      setValue(Math.round(from + (target - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

/** The line as it is right now: faces, today's joins, and founding spots running out. */
function LiveLine({ stats }: { stats: Stats }) {
  const total = useCountUp(stats.total);
  const left = useCountUp(stats.founding_left);
  const taken = stats.founding_spots - stats.founding_left;
  // A handful of people in line reads as empty, so the count only shows once the line is real.
  const showCount = stats.total >= 100;

  return (
    <div className="wl-live">
      {showCount && (
        <div className="wl-live-row">
          <span className="wl-faces" aria-hidden>
            {stats.recent.map((initial, index) => (
              <i key={index} className={`f${index}`}>
                {initial}
              </i>
            ))}
          </span>
          <span>
            <b>{fmt(total)}</b> people waiting
            {stats.today > 0 && (
              <>
                {' '}
                · <span className="wl-today">+{fmt(stats.today)} today</span>
              </>
            )}
          </span>
        </div>
      )}
      {stats.founding_left > 0 && (
        <div className="wl-founding-meter">
          <div className="wl-meter-top">
            <span>
              <IconSparkle size={13} /> Founding member spots
            </span>
            <b>{fmt(left)} left</b>
          </div>
          <span className="wl-meter">
            <i style={{ width: `${Math.max(2, (taken / stats.founding_spots) * 100)}%` }} />
          </span>
        </div>
      )}
    </div>
  );
}

/** Rungs earned by bringing friends, with the next one called out. */
function Ladder({ referrals }: { referrals: number }) {
  const next = TIERS.find((tier) => referrals < tier.friends);
  const last = TIERS[TIERS.length - 1].friends;
  return (
    <div className="wl-ladder">
      <div className="wl-ladder-head">
        <b>Bring friends, unlock more</b>
        <span>{next ? `${next.friends - referrals} more to ${next.title}` : 'Everything unlocked'}</span>
      </div>
      <span className="wl-ladder-bar" aria-hidden>
        <i style={{ width: `${Math.min(100, (referrals / last) * 100)}%` }} />
      </span>
      <ol className="wl-tiers">
        {TIERS.map((tier) => {
          const done = referrals >= tier.friends;
          return (
            <li key={tier.friends} className={done ? 'is-done' : next === tier ? 'is-next' : ''}>
              <span className="wl-tier-dot">{done ? <IconCheck size={12} /> : tier.friends}</span>
              <span>
                <b>{tier.title}</b>
                <small>{tier.body}</small>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function JoinedCard({ spot, onDesign, design }: { spot: Spot; design: CardDesign; onDesign: (d: CardDesign) => void }) {
  const [copied, setCopied] = useState(false);
  const tilt = useRef<HTMLDivElement>(null);
  const link = shareUrl(spot.referral_code, design);
  const shareText = `I'm on the NyZen waitlist, the calm way to send, spend and get paid. Join with my link and we both move up: ${link}`;
  const holder = (spot.first_name ?? 'Founding member').toUpperCase();
  const number = String(spot.joined_as).padStart(4, '0').slice(-4);
  const pulseLocked = spot.referrals < PULSE_UNLOCK;
  const imageUrl = `/og?ref=${spot.referral_code}&c=${design}&download=1${
    MOCK ? `&name=${encodeURIComponent(spot.first_name ?? '')}&n=${spot.joined_as}&p=${spot.position}` : ''
  }`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the link is still on screen to copy by hand.
    }
  };

  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: 'NyZen', text: shareText, url: link }).catch(() => undefined);
    } else {
      copy();
    }
  };

  // The card leans toward the pointer, like holding it up to the light.
  const onMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const el = tilt.current;
    if (!el || event.pointerType !== 'mouse') return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--rx', `${(-y * 14).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(x * 18).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(1)}%`);
  };
  const onLeave = () => {
    tilt.current?.style.setProperty('--rx', '0deg');
    tilt.current?.style.setProperty('--ry', '0deg');
  };

  return (
    <div className="wl-joined" role="status">
      <div className="wl-card-side">
        <div className="wl-tilt" ref={tilt} onPointerMove={onMove} onPointerLeave={onLeave}>
          <NyzenCard
            key={design}
            design={design}
            holder={holder}
            last4={number}
            kind={spot.founding ? 'Founder' : 'Debit'}
            network={design === 'aurora' || design === 'pulse' ? 'mastercard' : 'visa'}
            className="wl-my-card"
          />
          <span className="wl-card-glare" aria-hidden />
        </div>

        <div className="wl-designs" role="radiogroup" aria-label="Card design">
          {WAITLIST_DESIGNS.map((d) => {
            const locked = d === 'pulse' && pulseLocked;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={design === d}
                aria-label={locked ? `${d}, unlocks with ${PULSE_UNLOCK} friends` : d}
                className={`wl-swatch s-${d}${design === d ? ' is-on' : ''}${locked ? ' is-locked' : ''}`}
                disabled={locked}
                onClick={() => onDesign(d)}
              >
                {locked && <span className="wl-lock">{PULSE_UNLOCK}</span>}
              </button>
            );
          })}
        </div>
        <a className="wl-save" href={imageUrl} download={`nyzen-${spot.referral_code}.png`}>
          Save my card image
        </a>
      </div>

      <div className="wl-info-side">
        <span className="wl-badge">
          <IconCheck size={14} />
          {spot.already_joined ? 'Welcome back, you’re already in' : 'You’re on the list'}
        </span>
        {spot.founding && (
          <span className="wl-badge gold">
            <IconSparkle size={13} /> Founding member · first virtual card free
          </span>
        )}

        <div className="wl-place">
          <p className="wl-label">Your place in line</p>
          <p className="wl-position">
            <span>#</span>
            {fmt(spot.position)}
          </p>
          <p className="wl-meta">
            of {fmt(spot.total)} {spot.total === 1 ? 'person' : 'people'} waiting
            {spot.referrals > 0 && (
              <>
                {' '}
                · <b>{spot.referrals}</b> {spot.referrals === 1 ? 'friend' : 'friends'} joined with your link
              </>
            )}
          </p>
        </div>

        <Ladder referrals={spot.referrals} />

        <div className="wl-link">
          <IconLink size={16} />
          <span className="wl-link-text">{link.replace(/^https?:\/\//, '')}</span>
          <button type="button" className="wl-copy" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="wl-share">
          <a
            className="wl-share-btn wa"
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
          <a
            className="wl-share-btn"
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`}
            target="_blank"
            rel="noreferrer"
          >
            Facebook
          </a>
          <a
            className="wl-share-btn"
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noreferrer"
          >
            X
          </a>
          <button type="button" className="wl-share-btn" onClick={share}>
            More
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The launch waitlist: a live line and founding spots running out, a one-step form that knows
 * who invited you, then your own founding card, your place in line and a ladder of rewards for
 * bringing friends. Returning visitors land straight on their card.
 */
export function Waitlist() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [spot, setSpot] = useState<Spot | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [inviter, setInviter] = useState<string | null>(null);
  // The chosen design lives in the browser; the server renders the default.
  const design = useSyncExternalStore(subscribeDesign, readDesign, () => DEFAULT_DESIGN);
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // A friend's link is remembered, so it still counts if they come back and join later.
    const ref = cleanCode(params.get('ref'));
    if (ref) writeStore(REF_KEY, ref);

    const invitedBy = cleanCode(readStore(REF_KEY));
    const mine = cleanCode(readStore(STORE_KEY));
    if (mine) fetchSpot(mine).then((data) => data && setSpot(data));
    if (invitedBy && invitedBy !== mine) {
      fetchSpot(invitedBy).then((data) => data?.first_name && setInviter(data.first_name));
    }
    fetchStats().then((data) => data && setStats(data));
  }, []);

  const pickDesign = (next: CardDesign) => {
    writeStore(DESIGN_KEY, next);
    designListeners.forEach((listener) => listener());
  };

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (status === 'sending') return;
    setStatus('sending');
    setError('');
    try {
      const { status: code, data } = await joinWaitlist({
        name: name.trim() || undefined,
        email: email.trim(),
        ref: cleanCode(readStore(REF_KEY)) || undefined,
        source: 'landing',
      });
      if (!data) {
        throw new Error(
          code === 422
            ? 'That email doesn’t look right. Check it and try again.'
            : code === 429
              ? 'Too many tries. Give it a minute and try again.'
              : 'Something went wrong on our side. Please try again.',
        );
      }
      writeStore(STORE_KEY, data.referral_code);
      setSpot(data);
      setStatus('idle');
    } catch (err) {
      setStatus('error');
      setError(
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : 'We couldn’t reach NyZen. Check your connection and try again.',
      );
    }
  };

  const startOver = () => {
    resetPreview();
    setSpot(null);
    setEmail('');
    setName('');
  };

  if (spot)
    return (
      <>
        <JoinedCard spot={spot} design={design} onDesign={pickDesign} />
        {MOCK && (
          <p className="wl-preview-note">
            Preview mode, nothing was sent or saved.{' '}
            <button type="button" onClick={startOver}>
              Try the form again
            </button>
          </p>
        )}
      </>
    );

  return (
    <div className="wl-wrap">
      {inviter && (
        <p className="wl-invited">
          <span className="wl-invited-face" aria-hidden>
            {inviter.charAt(0)}
          </span>
          <span>
            <b>{inviter}</b> invited you. Join now and you both move up the line.
          </span>
        </p>
      )}

      <form className="wl-form" onSubmit={join} noValidate>
        <div className={`wl-field${status === 'error' ? ' has-error' : ''}`}>
          <label htmlFor="wl-name" className="sr-only">
            First name
          </label>
          <input
            id="wl-name"
            className="wl-name"
            type="text"
            autoComplete="given-name"
            placeholder="First name"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <span className="wl-divider" aria-hidden />
          <label htmlFor="wl-email" className="sr-only">
            Email address
          </label>
          <input
            id="wl-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            aria-invalid={status === 'error'}
            aria-describedby={error ? 'wl-error' : 'wl-hint'}
          />
          <button type="submit" className="wl-submit" disabled={status === 'sending' || !email.trim()}>
            {status === 'sending' ? <span className="wl-spinner" aria-hidden /> : null}
            <span>{status === 'sending' ? 'Joining' : 'Join the waitlist'}</span>
            {status !== 'sending' && <IconArrow size={16} />}
          </button>
        </div>
        {error ? (
          <p id="wl-error" className="wl-error" role="alert">
            {error}
          </p>
        ) : (
          <p id="wl-hint" className="wl-hint">
            Your name goes on your founding card. No spam, just one email when your spot opens.
          </p>
        )}
      </form>

      {stats && <LiveLine stats={stats} />}
    </div>
  );
}
