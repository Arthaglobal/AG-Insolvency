import { describe, expect, it } from 'vitest';
import { maskToGrey, mirror, pgm, quarterTurns, rotate, toGrey, upright, upscaleIfSmall } from './ocr';
import { joinPages } from './text-rules';

// A 3 x 2 picture: row 0 = 1 2 3, row 1 = 4 5 6.
const img = { width: 3, height: 2, grey: Uint8Array.from([1, 2, 3, 4, 5, 6]) };

describe('rotate', () => {
  it('leaves the picture alone for no turn', () => expect(rotate(img, 0)).toBe(img));
  it('turns clockwise', () => expect(rotate(img, 1)).toEqual({ width: 2, height: 3, grey: Uint8Array.from([4, 1, 5, 2, 6, 3]) }));
  it('turns half way', () => expect(rotate(img, 2)).toEqual({ width: 3, height: 2, grey: Uint8Array.from([6, 5, 4, 3, 2, 1]) }));
  it('turns anticlockwise', () => expect(rotate(img, 3)).toEqual({ width: 2, height: 3, grey: Uint8Array.from([3, 6, 2, 5, 1, 4]) }));
  it('four turns are none', () => expect(rotate(rotate(img, 1), 3)).toEqual(img));
});

describe('quarterTurns', () => {
  it('upright', () => expect(quarterTurns([600, 0, 0, 800, 0, 0])).toBe(0));
  it('upside down', () => expect(quarterTurns([-600, 0, 0, -800, 600, 800])).toBe(2));
  it('top pointing right (c > 0): one clockwise turn', () => expect(quarterTurns([0, -600, 800, 0, 0, 600])).toBe(1));
  it('top pointing left (c < 0): three clockwise turns', () => expect(quarterTurns([0, 600, -800, 0, 800, 0])).toBe(3));
});

describe('toGrey', () => {
  it('unpacks 1-bit pictures (rows padded to bytes)', () => {
    // 10 pixels wide: 1011000001 -> bytes 0b10110000, 0b01000000
    const g = toGrey({ width: 10, height: 1, kind: 1, data: Uint8Array.from([0b10110000, 0b01000000]) })!;
    expect(Array.from(g.grey)).toEqual([255, 0, 255, 255, 0, 0, 0, 0, 0, 255]);
  });
  it('converts colour to grey', () => {
    const g = toGrey({ width: 2, height: 1, kind: 2, data: Uint8Array.from([255, 255, 255, 0, 0, 0]) })!;
    expect(Array.from(g.grey)).toEqual([255, 0]);
  });
  it('skips pictures without data', () => expect(toGrey({ width: 2, height: 2, kind: 2 })).toBeNull());
  it('reads masks', () => expect(Array.from(maskToGrey({ width: 2, height: 1, data: Uint8Array.from([0b01000000]) })!.grey)).toEqual([0, 255]));
});

describe('upscaleIfSmall and pgm', () => {
  it('doubles small pictures only', () => {
    expect(upscaleIfSmall(img, 3)).toMatchObject({ width: 6, height: 4 });
    expect(upscaleIfSmall(img, 2)).toBe(img);
  });
  it('writes a PGM header and the bytes', () => {
    const b = pgm(img);
    expect(b.subarray(0, 11).toString('ascii')).toBe('P5\n3 2\n255\n');
    expect(Array.from(b.subarray(11))).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('joinPages', () => {
  it('records where each page starts', () => {
    const r = joinPages(['Page  one\n', '', 'Three']);
    expect(r.text).toBe('Page one\n\n\n\nThree');
    expect(r.pageStarts).toEqual([0, 10, 12]);
    expect(r.text.slice(r.pageStarts[2])).toBe('Three');
  });
});

describe('toGrey with a picture pdf.js could not decode', () => {
  it('skips it instead of failing the order', () => {
    expect(toGrey(null)).toBeNull();
    expect(toGrey(undefined)).toBeNull();
  });
});

describe('mirror and upright', () => {
  it('mirrors left to right', () => expect(mirror(img)).toEqual({ width: 3, height: 2, grey: Uint8Array.from([3, 2, 1, 6, 5, 4]) }));
  it('leaves an upright picture alone', () => expect(upright(img, [600, 0, 0, 800, 0, 0])).toBe(img));
  it('un-mirrors a picture drawn left-right flipped (a < 0)', () => expect(upright(img, [-600, 0, 0, 800, 600, 0])).toEqual(mirror(img)));
  it('un-flips a picture drawn upside-down-mirrored (d < 0): rows reversed', () =>
    expect(upright(img, [600, 0, 0, -800, 0, 800])).toEqual({ width: 3, height: 2, grey: Uint8Array.from([4, 5, 6, 1, 2, 3]) }));
  it('still turns a plain rotated picture without mirroring', () => expect(upright(img, [-600, 0, 0, -800, 600, 800])).toEqual(rotate(img, 2)));
  it('adds the page rotation', () => expect(upright(img, [600, 0, 0, 800, 0, 0], 90)).toEqual(rotate(img, 1)));
});
