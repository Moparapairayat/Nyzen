import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage, DocTable } from '../components/DocPage';
import { UPDATED } from '../lib/company';
import { ACCOUNTS, BANK_TRANSFERS, CARD, MOBILE_WALLETS } from '../lib/fees';

export const metadata: Metadata = {
  title: 'Fees',
  description: 'Every NyZen fee in one place: cards, account details, conversions, bank and mobile-wallet transfers, bills.',
  alternates: { canonical: '/fees' },
};

export default function FeesPage() {
  return (
    <DocPage
      eyebrow="Pricing"
      title="Every fee, in one place"
      updated={UPDATED.fees}
      intro={
        <p>
          What you pay for each thing NyZen does. The app always shows the exact amount, and what the other side
          receives, before you confirm.
        </p>
      }
      sections={[
        {
          id: 'free',
          title: 'Free',
          body: (
            <DocTable
              head={['What', 'Fee']}
              rows={[
                ['Opening a NyZen account', 'Free'],
                ['Holding money in any currency', 'Free'],
                ['Sending to another NyZen user', 'Free'],
                ['Paying and receiving through payment links', 'Free'],
                ['Adding money with bKash or a card', 'Free from NyZen'],
                ['Monthly statements', 'Free'],
              ]}
            />
          ),
        },
        {
          id: 'rates',
          title: 'Dollars, USDT and taka',
          body: (
            <>
              <p>
                One USDT is one dollar: you spend either balance anywhere in the app as it is, with nothing to convert
                and nothing charged for it.
              </p>
              <p>
                Money sent home in taka goes at the day’s market rate, shown before you send. The only charge is the
                transfer fee listed below.
              </p>
            </>
          ),
        },
        {
          id: 'cards',
          title: 'Virtual cards',
          body: (
            <DocTable
              head={['What', 'Fee']}
              rows={[
                ['Issuing a card', `$${CARD.issueFee}, once`],
                ['First top-up when you order', `$${CARD.firstTopUp}, which stays on the card as your money`],
                ['Topping up or withdrawing from the card', 'Free'],
                ['Freezing, caps, online switch', 'Free'],
              ]}
            />
          ),
        },
        {
          id: 'accounts',
          title: 'Account details (get paid by bank transfer)',
          body: (
            <>
              <DocTable
                head={['Account', 'To open', 'Monthly']}
                rows={ACCOUNTS.map((account) => [`${account.code} · ${account.name}`, account.open, account.monthly])}
              />
              <p>
                The monthly fee is taken from that currency’s balance. If the balance can’t cover it, we tell you and
                give you time to top up before the account details are paused.
              </p>
            </>
          ),
        },
        {
          id: 'bank',
          title: 'Sending to a bank',
          body: (
            <>
              {BANK_TRANSFERS.map((group) => (
                <DocTable
                  key={group.currency}
                  caption={group.currency}
                  head={['Speed', 'Fee', 'Arrives', 'Per transfer']}
                  rows={group.tiers.map((tier) => [tier.label, tier.fee, tier.eta, tier.limits])}
                />
              ))}
              <p>
                If the recipient’s bank returns the money, or you cancel while the transfer is still being checked, the
                whole amount comes back, fee included.
              </p>
            </>
          ),
        },
        {
          id: 'wallets',
          title: 'Sending to a mobile wallet',
          body: (
            <DocTable head={['Wallet', 'Fee', 'Per transfer']} rows={MOBILE_WALLETS.map((wallet) => [wallet.name, wallet.fee, wallet.limits])} />
          ),
        },
        {
          id: 'bills',
          title: 'Bills, top-ups and school fees',
          body: (
            <DocTable
              head={['What', 'Fee']}
              rows={[
                ['Electricity, gas, water, internet', 'From ৳10 per bill'],
                ['Mobile top-up', 'Shown before you confirm'],
                ['School and university fees', '৳10 – ৳20 per payment, by institution'],
              ]}
            />
          ),
        },
        {
          id: 'changes',
          title: 'When fees change',
          body: (
            <>
              <DocNote>
                <p>
                  Partners sometimes change what they charge us. When our fees change, we update this page and tell you
                  in the app at least two months before a change to a fee you already pay, such as a monthly fee.
                </p>
              </DocNote>
              <p>
                See the <Link href="/terms">Terms of Service</Link> for how changes work.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
