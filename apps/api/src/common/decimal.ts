/**
 * Exact decimals as scaled integers (four decimal places), so voting shares and amounts never
 * suffer floating-point rounding. Taken from AGCSCM (apps/api/src/meetings/proceedings-rules.ts:
 * toScaled, fromScaled), with a strict parser for imported data added.
 */

export const SCALE = 10_000n;
export const DECIMALS = 4;

/** "12.5" → 125000n (four decimal places). Extra places beyond four are cut, not rounded. */
export function toScaled(v: string | number): bigint {
  const s = typeof v === 'number' ? v.toFixed(4) : v.trim();
  const neg = s.startsWith('-');
  const [i, f = ''] = (neg ? s.slice(1) : s).split('.');
  const n = BigInt(i || '0') * SCALE + BigInt((f + '0000').slice(0, 4));
  return neg ? -n : n;
}

export const fromScaled = (n: bigint) => {
  const neg = n < 0n;
  const a = neg ? -n : n;
  const f = (a % SCALE).toString().padStart(4, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${a / SCALE}${f ? `.${f}` : ''}`;
};

/**
 * Strict reading of a decimal typed in a spreadsheet: digits, optional Indian or international
 * thousands separators, at most `places` decimals. Returns null when it is not a clean number,
 * rather than guessing.
 */
export function parseDecimal(raw: string, places = 4): bigint | null {
  const s = raw.trim().replace(/^₹\s*/, '');
  if (!/^-?\d{1,3}(,\d{2,3})*(\.\d+)?$|^-?\d+(\.\d+)?$/.test(s)) return null;
  const plain = s.replace(/,/g, '');
  const frac = plain.split('.')[1] ?? '';
  if (frac.length > places) return null;
  return toScaled(plain);
}

/** a / b as a percentage with four decimals, rounded half up. b must be positive. */
export function percentOf(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error('percentOf: denominator must be positive');
  const num = a * 100n * SCALE * 2n + b;
  return num / (b * 2n);
}

export const sum = (xs: bigint[]) => xs.reduce((t, x) => t + x, 0n);
export const abs = (x: bigint) => (x < 0n ? -x : x);
