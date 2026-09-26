import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PAY_LINK_BASE, mapPaymentLink, payLinkSlug } from '../src/features/payment-links/linkKit';

describe('payment link addresses', () => {
  it('lives on nyzen.one', () => {
    assert.equal(PAY_LINK_BASE, 'https://nyzen.one/pay');
    assert.equal(mapPaymentLink({ slug: 'abc123' }).url, 'https://nyzen.one/pay/abc123');
  });

  it('reads a pasted or scanned NyZen link, and nothing else', () => {
    assert.equal(payLinkSlug('https://nyzen.one/pay/abc123'), 'abc123');
    assert.equal(payLinkSlug('nyzen.one/pay/k7p2x'), 'k7p2x');
    assert.equal(payLinkSlug('https://www.nyzen.one/pay/k7p2x'), 'k7p2x');
    assert.equal(payLinkSlug('https://nyzen.app/pay/old1'), null);
    assert.equal(payLinkSlug('nyzen://pay/fromsite'), 'fromsite');
    assert.equal(payLinkSlug('https://example.com/pay/abc123'), null);
  });
});
