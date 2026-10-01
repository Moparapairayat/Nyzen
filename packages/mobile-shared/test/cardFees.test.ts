import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_FUND_FEE, cardFundFee } from '../src/features/cards/components/cardTheme';

describe('card top-up fee', () => {
  it('is the card partner fee, to the cent', () => {
    // 1.90 + 1.9% of 50
    assert.equal(cardFundFee(50, CARD_FUND_FEE), 2.85);
    assert.equal(cardFundFee(100, { fixed: 1, percent: 1 }), 2);
  });

  it('is nothing on nothing', () => {
    assert.equal(cardFundFee(0), 0);
    assert.equal(cardFundFee(-5), 0);
  });
});
