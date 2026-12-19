import { describe, expect, it } from 'vitest';
import { fitName } from './nameFit';

const font = { size: 10, min: 8 };
const fit = (maxWidth, ...widths) =>
  fitName({
    widths: widths.map(([width, emphasisWidth]) => ({ width, emphasisWidth })),
    maxWidth,
    font,
  });

describe('fitName', () => {
  it('keeps a name that fits at full size', () => {
    expect(fit(36, [28, 30], [20, 22])).toEqual({
      index: 0,
      fontSize: 10,
      isClipped: false,
      isEmphasisClipped: false,
    });
  });

  it('shrinks a name that is a little too long until it fits', () => {
    const result = fit(36, [40, 42], [20, 22]);
    expect(result.index).toBe(0);
    expect(result.fontSize).toBeLessThan(10);
    expect(result.fontSize).toBeGreaterThanOrEqual(8);
    expect((40 * result.fontSize) / 10).toBeLessThanOrEqual(36);
    expect(result.isClipped).toBe(false);
  });

  it('moves on to the shorter label when shrinking is not enough', () => {
    expect(fit(36, [60, 64], [30, 32])).toMatchObject({ index: 1, fontSize: 10, isClipped: false });
  });

  it('stops shrinking at the minimum size and fades the rest of the last label', () => {
    expect(fit(36, [90, 95], [69, 73])).toEqual({
      index: 1,
      fontSize: 8,
      isClipped: true,
      isEmphasisClipped: true,
    });
  });

  it('notes a name that only overflows once it goes bold', () => {
    expect(fit(36, [35, 38])).toMatchObject({
      fontSize: 10,
      isClipped: false,
      isEmphasisClipped: true,
    });
  });

  it('leaves the name alone when it could not be measured', () => {
    expect(fit(36, [0, 0])).toBeNull();
    expect(fit(36)).toBeNull();
  });
});
