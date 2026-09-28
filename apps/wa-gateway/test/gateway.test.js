'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createQueue } = require('../src/queue');
const { otpText, validPhone, validCode, toJid } = require('../src/message');

test('the message carries the code and the warning, nothing else', () => {
  const text = otpText('482915', 10);
  assert.match(text, /\*482915\*/);
  assert.match(text, /expires in 10 minutes/);
  assert.match(text, /Never share this code/);
});

test('only well-formed numbers and codes are accepted', () => {
  assert.ok(validPhone('8801712345678'));
  assert.ok(!validPhone('01712345678x'));
  assert.ok(!validPhone('0801712345678'));
  assert.ok(validCode('482915'));
  assert.ok(!validCode('48291'.padEnd(9, '1')));
  assert.equal(toJid('8801712345678'), '8801712345678@s.whatsapp.net');
});

test('messages go one at a time with a gap between them', async () => {
  let clock = 0;
  const waits = [];
  const queue = createQueue({
    minGapMs: 4000,
    jitterMs: 1,
    perHour: 10,
    perDay: 10,
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });

  await Promise.all([queue.push(async () => 'a'), queue.push(async () => 'b'), queue.push(async () => 'c')]);
  assert.deepStrictEqual(waits, [4000, 4000]);
});

test('the hourly cap turns requests away instead of queueing them', async () => {
  let clock = 0;
  const queue = createQueue({ minGapMs: 0, jitterMs: 1, perHour: 2, perDay: 10, now: () => clock, sleep: async () => {} });

  await queue.push(async () => 1);
  await queue.push(async () => 2);
  await assert.rejects(queue.push(async () => 3), { code: 'hourly_limit' });

  clock += 3_600_001;
  assert.equal(await queue.push(async () => 4), 4);
});

test('one failed send does not stop the ones behind it', async () => {
  const queue = createQueue({ minGapMs: 0, jitterMs: 1, perHour: 10, perDay: 10, sleep: async () => {} });
  const failing = queue.push(async () => {
    throw new Error('boom');
  });
  const next = queue.push(async () => 'ok');

  await assert.rejects(failing);
  assert.equal(await next, 'ok');
});

test('messages still waiting count against the cap', async () => {
  const queue = createQueue({ minGapMs: 0, jitterMs: 1, perHour: 2, perDay: 10, sleep: async () => {} });
  const first = queue.push(() => new Promise((resolve) => setTimeout(() => resolve(1), 20)));
  const second = queue.push(async () => 2);

  await assert.rejects(queue.push(async () => 3), { code: 'hourly_limit' });
  assert.deepStrictEqual(await Promise.all([first, second]), [1, 2]);
});
