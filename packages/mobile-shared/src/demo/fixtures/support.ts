export const DEMO_FAQ = [
  {
    id: 1,
    question: 'How long does an international bank transfer take?',
    answer:
      'Most transfers arrive within 1 to 2 business days. Local rails such as SEPA Instant, Faster Payments or NPSB can land in minutes. You can follow every step from the transfer’s tracking page.',
  },
  {
    id: 2,
    question: 'What fees do I pay?',
    answer:
      'You always see the fee and the exchange rate before you confirm. Sending between NyZen users is free; bank and mobile wallet payouts show their fee on the review screen.',
  },
  {
    id: 3,
    question: 'How do I use a promo code?',
    answer:
      'Enter it in the promo code field on the checkout screen. The discount is applied before you confirm the payment.',
  },
  {
    id: 4,
    question: 'Why do I need to verify my identity?',
    answer:
      'Regulations require us to know who our customers are. Verification takes a few minutes and unlocks higher limits and international transfers.',
  },
  {
    id: 5,
    question: 'I forgot my PIN. What should I do?',
    answer: 'On the PIN screen tap “Forgot PIN”. We will send a code to your email so you can set a new one.',
  },
  {
    id: 6,
    question: 'Can I freeze my virtual card?',
    answer: 'Yes. Open the card, go to Card settings and turn on Freeze. You can unfreeze it at any time.',
  },
];

export const ME = { name: 'You', email: 'demo@nyzen.one' };

export type DemoTicketReply = {
  id: number;
  message: string;
  created_at_diff: string;
  sender: { name: string; email?: string };
};

export const DEMO_TICKETS: Array<{
  ticket: string;
  subject: string;
  status: string;
  priority: string;
  created_at_diff: string;
  last_reply: string;
  replies: DemoTicketReply[];
}> = [
  {
    ticket: '482013',
    subject: 'Bank transfer to Germany still processing',
    status: 'ANSWERED',
    priority: 'HIGH',
    created_at_diff: '2 hours ago',
    last_reply: '35 min ago',
    replies: [
      {
        id: 1,
        message: 'I sent EUR 250 to my landlord yesterday and it still shows processing. Can you check?',
        sender: ME,
        created_at_diff: '2 hours ago',
      },
      {
        id: 2,
        message:
          'Hi! The payment left NyZen and is with the receiving bank now. SEPA transfers usually land by the end of the next business day. We will update you here if anything changes.',

        sender: { name: 'Sara from NyZen' },
        created_at_diff: '35 min ago',
      },
    ],
  },
  {
    ticket: '481877',
    subject: 'Promo code not applied',
    status: 'CLOSED',
    priority: 'LOW',
    created_at_diff: '5 days ago',
    last_reply: '4 days ago',
    replies: [
      { id: 3, message: 'WELCOME10 did not reduce my airtime payment.', sender: ME, created_at_diff: '5 days ago' },
      {
        id: 4,
        message:
          'That code is for bill payments only. We have added a one-time credit of BDT 50 to your wallet instead.',

        sender: { name: 'Rafi from NyZen' },
        created_at_diff: '4 days ago',
      },
    ],
  },
];
