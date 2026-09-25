import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  capsLine,
  lostCardSteps,
  numberOrNull,
  readCardSettings,
  tierLine,
  upgradeProfileChecks,
  upgradeStatusOf,
} from '../src/features/cards/cardSettings';

const money = (value: number) => `$${value}`;

describe('card settings', () => {
  it('reads caps as numbers, and anything else as no cap', () => {
    assert.equal(numberOrNull('250'), 250);
    assert.equal(numberOrNull(0), null);
    assert.equal(numberOrNull('none'), null);
  });

  it('shows a change made on the screen before the server confirms it', () => {
    const raw = { settings: { daily_limit: 100, spend_alerts: false } };
    const settings = readCardSettings(raw, { name: 'Travel' }, { daily_limit: null, card_name: 'Subscriptions' });
    assert.equal(settings.name, 'Subscriptions');
    assert.equal(settings.daily, null);
    assert.equal(settings.spendAlerts, false);
    assert.equal(settings.declineAlerts, true);
  });

  it('describes the caps in one line', () => {
    assert.equal(capsLine(null, null, money), 'No caps set');
    assert.equal(capsLine(100, 1000, money), '$100 a day · $1000 a month');
    assert.equal(capsLine(null, 500, money), '$500 a month');
  });
});

describe('limit upgrade', () => {
  it('knows an upgraded card from its tier, whatever the status says', () => {
    assert.equal(upgradeStatusOf({ limit_tier: 'TIER_2', upgrade_status: 'failed' }, false), 'approved');
    assert.equal(upgradeStatusOf({ upgrade_status: 'FAILED' }, true), 'pending');
    assert.equal(upgradeStatusOf({}, false), 'none');
  });

  it('lists what the provider still needs', () => {
    const checks = upgradeProfileChecks({ firstname: 'Mopara', lastname: 'Ayat', email: 'a@b.co', kv: 0 });
    const missing = checks.filter((check) => !check.ok).map((check) => check.key);
    assert.deepEqual(missing, ['dob', 'address', 'country', 'phone']);
    assert.equal(checks.find((check) => check.key === 'dob')?.fix, 'kyc');
  });

  it('describes a tier from whichever limits are sent', () => {
    assert.equal(tierLine({ monthly_spend: 5000, max_balance: 10000 }, money), 'Spend up to $5000\nHold up to $10000');
    assert.equal(tierLine(undefined, money), '');
  });
});

describe('lost card', () => {
  it('starts with freezing, then moving the money, then cancelling', () => {
    const steps = lostCardSteps({ frozen: false, balance: 20 }, false, money);
    assert.deepEqual(
      steps.map((step) => [step.key, step.done]),
      [
        ['freeze', false],
        ['move', false],
        ['cancel', false],
        ['new', false],
      ],
    );
    assert.equal(steps[1].title, 'Move $20 to your wallet');
  });

  it('skips moving money off an empty card', () => {
    const steps = lostCardSteps({ frozen: true, balance: 0 }, false, money);
    assert.equal(steps.find((step) => !step.done)?.key, 'cancel');
  });
});
