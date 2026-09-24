'use client';

import { useState } from 'react';
import { Flag } from './Flag';

type Code = 'BDT' | 'EUR' | 'GBP';

// Example rates for the preview only; the app shows the live rate before anything is converted.
const TARGETS: Record<Code, { rate: number; symbol: string }> = {
  BDT: { rate: 122.3, symbol: '৳' },
  EUR: { rate: 0.92, symbol: '€' },
  GBP: { rate: 0.78, symbol: '£' },
};
const FEE_RATE = 0.005;

/** A live-feeling conversion: type dollars, pick a currency, see what lands. */
export function RateCalculator() {
  const [amount, setAmount] = useState('500');
  const [code, setCode] = useState<Code>('BDT');
  const send = Number(amount) || 0;
  const fee = Math.round(send * FEE_RATE * 100) / 100;
  const target = TARGETS[code];
  const receive = Math.max(0, (send - fee) * target.rate);

  return (
    <div className="calc">
      <label className="calc-field">
        <span className="calc-label">You convert</span>
        <span className="calc-row">
          <input
            className="calc-input"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
            aria-label="Amount in US dollars"
          />
          <span className="calc-currency">
            <Flag code="USD" size={14} /> USD
          </span>
        </span>
      </label>
      <div className="calc-lines">
        <span>
          <i>−</i> ${fee.toFixed(2)} <small>fee</small>
        </span>
        <span>
          <i>×</i> {target.rate} <small>example rate</small>
        </span>
      </div>
      <div className="calc-field calc-out">
        <span className="calc-label">You get</span>
        <span className="calc-row">
          <b className="calc-result">
            {target.symbol}
            {receive.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}
          </b>
          <span className="calc-switch" role="radiogroup" aria-label="Convert to">
            {(Object.keys(TARGETS) as Code[]).map((item) => (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={item === code}
                className={item === code ? 'on' : ''}
                onClick={() => setCode(item)}
              >
                <Flag code={item} size={12} /> {item}
              </button>
            ))}
          </span>
        </span>
      </div>
      <p className="calc-note">Example only. The app shows the exact rate and fee before you confirm.</p>
    </div>
  );
}
