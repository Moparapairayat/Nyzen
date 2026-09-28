'use strict';

/**
 * Sends one message at a time with a pause between them, the way a person would, since a burst
 * of identical messages is what gets a WhatsApp number banned. Also caps how many go out per
 * hour and per day, whatever the backend asks for.
 */
function createQueue({ minGapMs, jitterMs, perHour, perDay, now = () => Date.now(), sleep }) {
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const sentAt = [];
  let chain = Promise.resolve();
  let lastSentAt = null;
  // Waiting to go out: counted against the caps too, or a burst could slip past them.
  let queued = 0;

  function countSince(ms) {
    const cutoff = now() - ms;
    while (sentAt.length && sentAt[0] < now() - 86_400_000) sentAt.shift();
    return sentAt.filter((at) => at >= cutoff).length;
  }

  function capacityError() {
    if (countSince(3_600_000) + queued >= perHour) return 'hourly_limit';
    if (countSince(86_400_000) + queued >= perDay) return 'daily_limit';
    return null;
  }

  /** Runs `task` in turn. Rejects straight away if the hourly or daily cap is reached. */
  function push(task) {
    const limit = capacityError();
    if (limit) {
      const error = new Error(limit);
      error.code = limit;
      return Promise.reject(error);
    }

    queued += 1;
    const run = chain.then(async () => {
      queued -= 1;
      const gap = minGapMs + Math.floor(Math.random() * jitterMs);
      const since = lastSentAt === null ? Infinity : now() - lastSentAt;
      if (lastSentAt !== null && since < gap) await wait(gap - since);
      try {
        return await task();
      } finally {
        lastSentAt = now();
        sentAt.push(lastSentAt);
      }
    });
    // A failure must not stop the ones queued behind it.
    chain = run.catch(() => undefined);
    return run;
  }

  return { push, pending: () => chain, stats: () => ({ lastHour: countSince(3_600_000), lastDay: countSince(86_400_000) }) };
}

module.exports = { createQueue };
