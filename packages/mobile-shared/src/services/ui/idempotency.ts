/**
 * Idempotency keys for money requests.
 *
 * The backend stores each Idempotency-Key with a hash of the request body: the
 * same key and body replays the first response, while the same key with a
 * different body is refused. A screen keeps one key for its whole visit, so on
 * its own a wrong PIN would use the key up and every retry with the right PIN
 * would be rejected.
 *
 * Binding the key to the body fixes both sides: resending the same request
 * (after a timeout, a double tap, going back and confirming again) reuses the
 * key and can never charge twice, and a corrected PIN or amount becomes a
 * request of its own.
 */

const HEADER = 'Idempotency-Key';

/** A fresh key for one visit to a confirm screen. Keep it in a ref. */
export function newIdempotencyKey(scope: string): string {
  return `${scope}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// JSON with object keys sorted, so equal bodies always serialize the same way.
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item === undefined ? null : item)).join(',')}]`;
  }
  const entries = Object.keys(value as Record<string, unknown>)
    .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(',')}}`;
}

// cyrb53: a small, fast 53-bit string hash. It only has to tell bodies apart.
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Suffixes the request's Idempotency-Key, if it has one, with a hash of its body. */
export function bindIdempotencyKey(headers: Record<string, string>, body: unknown): void {
  const name = Object.keys(headers).find((key) => key.toLowerCase() === HEADER.toLowerCase());
  if (!name) return;
  const key = String(headers[name] ?? '').trim();
  if (!key) return;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  if (isFormData) return;
  headers[name] = `${key}.${hash(stableStringify(body ?? {}))}`;
}
