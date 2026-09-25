/** Typing money on a keypad: the keys, and what each press does to the amount so far. */

export type AmountKey = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '0' | 'back';

export const AMOUNT_KEY_ROWS: AmountKey[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

/** Applies one keypad press to an amount string: at most two decimals and seven whole digits. */
export function applyAmountKey(previous: string, key: AmountKey, maxWholeDigits = 7) {
  if (key === 'back') return previous.slice(0, -1);
  if (key === '.') {
    if (previous.includes('.')) return previous;
    return previous ? `${previous}.` : '0.';
  }
  const [whole, fraction] = previous.split('.');
  if (fraction !== undefined && fraction.length >= 2) return previous;
  if (fraction === undefined && whole.length >= maxWholeDigits) return previous;
  if (previous === '0') return key;
  return previous + key;
}
