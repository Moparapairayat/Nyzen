import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconBell, IconCheck, IconEyeOff, IconFingerprint, IconSnow } from './icons';

const ITEMS = [
  {
    icon: <IconFingerprint />,
    title: 'PIN or fingerprint for every payment',
    body: 'Your PIN stays locked in your phone’s secure storage. A touch unlocks it; your fingerprint never leaves the phone.',
    wide: true,
  },
  {
    icon: <IconEyeOff />,
    title: 'Card details stay covered',
    body: 'Numbers and CVV show only when you ask, and hide themselves again a minute later.',
  },
  {
    icon: <IconSnow />,
    title: 'Lost a card? One minute',
    body: 'Freeze it, move the balance to safety, cancel it and get a new number, in that order.',
  },
  {
    icon: <IconBell />,
    title: 'Alerts that mean something',
    body: 'Large payments, low balance and new sign-ins, with quiet hours so nights stay quiet.',
    wide: true,
  },
];

export function Security() {
  return (
    <section className="section section-dark security" id="security">
      <div className="section-glow alt" aria-hidden />
      <div className="container security-layout">
        <div className="security-intro">
          <SectionHead
            index="05"
            label="Security"
            dark
            title={
              <>
                Calm, because <em>it’s careful.</em>
              </>
            }
            sub="Every payment asks for you, every card answers to you, and nothing moves without saying what it will do first."
          />
          <div className="security-shield">
            <span className="ring r1" />
            <span className="ring r2" />
            <span className="ring r3" />
            <span className="shield-core">
              <IconFingerprint size={52} />
              <span className="scan-line" />
              <span className="shield-check">
                <IconCheck size={46} />
              </span>
            </span>
            <span className="shield-caption">
              <span className="caption-wait">Touch to approve</span>
              <span className="caption-done">Approved</span>
            </span>
          </div>
        </div>

        <div className="security-grid">
          {ITEMS.map((item, index) => (
            <Reveal
              key={item.title}
              glow
              className={`security-item${item.wide ? ' wide' : ''}`}
              delay={0.06 * index}
            >
              <span className="security-icon">{item.icon}</span>
              <b>{item.title}</b>
              <small>{item.body}</small>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
