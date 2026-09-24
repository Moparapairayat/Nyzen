import Image from 'next/image';
import { NyzenCard } from './NyzenCard';
import { Reveal } from './Reveal';
import { Waitlist } from './Waitlist';
import { AppleLogo, PlayLogo } from './icons';

/** The last invitation, with a fan of real NyZen cards behind it. */
export function Closing() {
  return (
    <section className="closing" id="download">
      <div className="closing-glow" aria-hidden />
      <div className="closing-fan" aria-hidden>
        <NyzenCard design="aurora" network="mastercard" last4="8812" className="fan-card f1" />
        <NyzenCard design="jade" last4="2704" className="fan-card f2" />
        <NyzenCard design="pulse" network="mastercard" last4="5531" className="fan-card f3" />
      </div>
      <div className="container closing-inner">
        <Reveal>
          <Image className="closing-mark" src="/brand/nyzen-white-mark.png" alt="" width={72} height={72} />
          <h2 className="closing-title">
            Money, without
            <br />
            <em>the noise.</em>
          </h2>
          <p className="closing-sub">
            Coming soon to iPhone and Android. Save your spot, and the first 1,000 become founding members.
          </p>
          <Waitlist />
          <div className="closing-stores is-soon">
            <span className="store-badge light" aria-label="Coming soon to the App Store">
              <AppleLogo size={22} />
              <span>
                <small>Coming soon to</small>
                <b>App Store</b>
              </span>
            </span>
            <span className="store-badge light" aria-label="Coming soon to Google Play">
              <PlayLogo size={20} />
              <span>
                <small>Coming soon to</small>
                <b>Google Play</b>
              </span>
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
