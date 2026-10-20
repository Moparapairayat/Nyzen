import { RateCalculator } from './RateCalculator';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import {
  IconBolt,
  IconBook,
  IconGlobe,
  IconPhone,
  IconQr,
  IconReceipt,
  IconSend,
  IconSwap,
} from './icons';
import { Flag, type FlagCode } from './Flag';

export function Features() {
  return (
    <section className="section section-light" id="features">
      <div className="container">
        <SectionHead
          index="01"
          label="Everything money"
          title={
            <>
              One app for how you <em>actually</em> move money.
            </>
          }
          sub="No juggling apps for sending, spending and saving. NyZen keeps your balances, cards and payments side by side, and tells you exactly what happens before it does."
        />

        <div className="bento">
          <Reveal glow className="tile tile-send">
            <div className="tile-head">
              <span className="tile-icon">
                <IconSend />
              </span>
              <h3>Send and request in seconds</h3>
              <p>Pay anyone by ZenTag, phone or QR. Ask a friend to pay you back and see when they’ve seen it.</p>
            </div>
            <div className="send-demo" aria-hidden>
              <div className="send-to">
                <span className="send-avatar">R</span>
                <span>
                  <b>Rahim Uddin</b>
                  <small>@rahim</small>
                </span>
                <span className="send-badge">Verified</span>
              </div>
              <div className="send-amount">$60.00</div>
              <div className="send-slide">
                <span className="send-knob">
                  <IconSend size={16} />
                </span>
                Slide to send
              </div>
            </div>
          </Reveal>

          <Reveal glow className="tile tile-convert" delay={0.05}>
            <div className="tile-head">
              <span className="tile-icon">
                <IconSwap />
              </span>
              <h3>Send home at a glance</h3>
              <p>Dollars to taka, to bKash, Nagad or any bank in Bangladesh. Try it.</p>
            </div>
            <RateCalculator />
          </Reveal>

          <Reveal glow className="tile tile-wallet" delay={0.05}>
            <div className="tile-head">
              <span className="tile-icon">
                <IconGlobe />
              </span>
              <h3>Dollars and USDT, one wallet</h3>
              <p>Add USDT or USDC from any wallet, on ten networks, and spend it in dollars.</p>
            </div>
            <div className="wallet-stack" aria-hidden>
              {[
                { code: 'USD' as FlagCode, amount: '$12,480.50', tone: 'usd' },
                { code: 'USDT' as FlagCode, amount: '₮3,260.00', tone: 'usdt' },
              ].map((item) => (
                <div key={item.code} className={`wallet-pill ${item.tone}`}>
                  <span className="wallet-code">
                    <Flag code={item.code} /> {item.code}
                  </span>
                  <b>{item.amount}</b>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal glow className="tile tile-bills" delay={0.1}>
            <div className="tile-head">
              <span className="tile-icon">
                <IconPhone />
              </span>
              <h3>Bills and top-ups, done</h3>
              <p>Electricity, internet, mobile recharge, mobile wallets and school fees, all from one place.</p>
            </div>
            <div className="bill-icons" aria-hidden>
              {[
                { icon: <IconBolt />, label: 'Electricity' },
                { icon: <IconPhone />, label: 'Recharge' },
                { icon: <IconQr />, label: 'Merchant' },
                { icon: <IconBook />, label: 'Education' },
              ].map((item) => (
                <span key={item.label}>
                  <i>{item.icon}</i>
                  {item.label}
                </span>
              ))}
            </div>
          </Reveal>

          <Reveal glow className="tile tile-statement" delay={0.1}>
            <div className="tile-head">
              <span className="tile-icon">
                <IconReceipt />
              </span>
              <h3>Statements that look the part</h3>
              <p>Month by month, with a running balance, in a PDF you can hand to any bank or embassy.</p>
            </div>
            <div className="statement-demo" aria-hidden>
              <div className="statement-head">
                <b>Statement</b>
                <small>September 2026</small>
              </div>
              {[62, 84, 48, 70].map((width, index) => (
                <span key={index} className="statement-line" style={{ width: `${width}%` }} />
              ))}
              <div className="statement-foot">
                <small>Closing balance</small>
                <b>$12,480.50</b>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
