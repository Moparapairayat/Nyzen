import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  accountDetailsState,
  accountHolder,
  detailsMessage,
  footerActionFor,
} from '../src/features/accounts/accountDetailsState';
import { toAccountDetails } from '../src/lib/api/accountDetails';

const FIELDS = ['account_number', 'routing_number'];
const reply = (status: string, extra: Record<string, unknown> = {}) =>
  ({ status, account_details: null, pricing: null, billing: null, eligibility: null, ...extra }) as any;

describe('account details state', () => {
  it('counts details as issued only once a field has a value', () => {
    assert.equal(
      accountDetailsState(reply('active', { account_details: { account_number: '' } }), FIELDS, 1).issued,
      false,
    );
    assert.equal(
      accountDetailsState(reply('active', { account_details: { account_number: '123' } }), FIELDS, 1).issued,
      true,
    );
  });

  it('reads pending, review and rejection from the status', () => {
    const pending = accountDetailsState(reply('pending'), FIELDS, 1);
    assert.equal(pending.pending, true);
    assert.equal(pending.underReview, false);
    assert.equal(accountDetailsState(reply('under_review'), FIELDS, 1).underReview, true);
    assert.equal(
      accountDetailsState(reply('declined', { rejection_reason: ' ID blurry ' }), FIELDS, 1).rejectionReason,
      'ID blurry',
    );
  });

  it('flags a due fee only on an issued account', () => {
    const issued = { account_details: { account_number: '123' } };
    assert.equal(accountDetailsState(reply('suspended', issued), FIELDS, 1).billingDue, true);
    assert.equal(accountDetailsState(reply('suspended'), FIELDS, 1).billingDue, false);
  });

  it('only shows an eligibility block to someone already verified', () => {
    const blocked = { eligibility: { can_open: false, message: 'Add your address' } };
    assert.equal(accountDetailsState(reply('none', blocked), FIELDS, 1).eligibilityBlock, 'Add your address');
    assert.equal(accountDetailsState(reply('none', blocked), FIELDS, 0).eligibilityBlock, '');
  });
});

describe('the bottom button', () => {
  const action = (status: string, kv: unknown, extra: Record<string, unknown> = {}) =>
    footerActionFor(accountDetailsState(reply(status, extra), FIELDS, kv));

  it('asks for verification before anything else', () => {
    assert.equal(action('none', 0), 'verify');
    assert.equal(action('none', 2), 'verifying');
  });

  it('then the profile, then the request itself', () => {
    assert.equal(action('none', 1, { eligibility: { can_open: false, message: 'x' } }), 'profile');
    assert.equal(action('none', 1), 'request');
    assert.equal(action('rejected', 1), 'retry');
  });

  it('shares once issued, and waits while pending or unsupported', () => {
    assert.equal(action('active', 0, { account_details: { account_number: '1' } }), 'share');
    assert.equal(action('pending', 1), 'sent');
    assert.equal(action('unsupported', 1), 'soon');
  });
});

describe('sharing and the holder', () => {
  it('writes every filled detail on its own line', () => {
    const message = detailsMessage(
      'USD',
      [
        { key: 'account_number', label: 'Account number' },
        { key: 'routing_number', label: 'Routing number' },
      ],
      { account_number: '123', routing_number: ' ' },
    );
    assert.equal(message, 'My USD account details\nAccount number: 123');
  });

  it('opens the account in the profile’s name and address', () => {
    assert.deepEqual(accountHolder({ firstname: 'Mopara', lastname: 'Ayat', city: 'Dhaka', country: 'BD' }), {
      name: 'Mopara Ayat',
      address: 'Dhaka, BD',
    });
  });
});

describe('reading a bank account reply', () => {
  it('marks a currency without an account type as unsupported', () => {
    assert.equal(toAccountDetails('JPY', {}).status, 'unsupported');
    assert.equal(toAccountDetails('USD', { supported_account: { currency: 'USD' } }).status, 'none');
  });

  it('keeps an account without a real number pending', () => {
    assert.equal(
      toAccountDetails('USD', { account: { status: 'active', account_number: 'pending' } }).status,
      'pending',
    );
  });
});
