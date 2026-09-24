import { IconBank, IconBell, IconCard, IconFingerprint, IconGlobe, IconReceipt, IconSnow } from './icons';

const WORDS = ['Send', 'Spend', 'Convert', 'Get paid', 'Save'];

const FACTS = [
  { icon: <IconGlobe size={20} />, text: 'USD · EUR · GBP · BDT' },
  { icon: <IconCard size={20} />, text: 'Visa & Mastercard virtual cards' },
  { icon: <IconFingerprint size={20} />, text: 'Fingerprint approvals' },
  { icon: <IconSnow size={20} />, text: 'Freeze in one tap' },
  { icon: <IconBank size={20} />, text: 'Your own account details' },
  { icon: <IconBell size={20} />, text: 'Smart alerts' },
  { icon: <IconReceipt size={20} />, text: 'Bank-grade PDF statements' },
];

/**
 * Two ribbons between the hero and the features that slide in opposite directions as the page
 * scrolls (ScrollFx drives them): what NyZen does in huge type, and the facts behind it.
 */
export function Kinetic() {
  const words = [...WORDS, ...WORDS];
  const facts = [...FACTS, ...FACTS];
  return (
    <section className="kinetic" aria-label="What NyZen does: send, spend, convert, get paid and save">
      <div className="kinetic-row kinetic-words" aria-hidden>
        {words.map((word, index) => (
          <span key={index} className={`kinetic-word${index % 2 ? ' outline' : ''}`}>
            {word}
            <i className="kinetic-dot" />
          </span>
        ))}
      </div>
      <div className="kinetic-row kinetic-facts" aria-hidden>
        {facts.map((fact, index) => (
          <span key={index} className="kinetic-fact">
            {fact.icon}
            {fact.text}
          </span>
        ))}
      </div>
    </section>
  );
}
