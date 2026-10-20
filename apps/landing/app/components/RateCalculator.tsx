'use client';

import { useState } from 'react';
import { Flag } from './Flag';

// An example rate for the preview only; the app shows the live rate before anything is sent.
const TARGET = { rate: 122.3, symbol: '৳' };
const FEE_RATE = 0.005;

/** A live-feeling preview of sending home: type dollars, see the taka that lands. */
export function RateCalculator() {
  const [amount, setAmount] = useState('500');
  const send = Number(amount) || 0;
  const fee = Math.round(send * FEE_RATE * 100) / 100;
  const target = TARGET;
  const receive = Math.max(0, (send - fee) * target.rate);

  return (
    <div className="calc">
      <label className="calc-field">
        <span className="calc-label">You send</span>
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
        <span className="calc-label">They get</span>
        <span className="calc-row">
          <b className="calc-result">
            {target.symbol}
            {receive.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}
          </b>
          <span className="calc-currency">
            <Flag code="BDT" size={14} /> BDT
          </span>
        </span>
      </div>
      <p className="calc-note">Example only, to bKash, Nagad or a bank. The app shows the exact rate and fee before you send.</p>
    </div>
  );
}
