import { describe, it, expect } from 'vitest';
import {
  buildOddsPoints,
  buildScorePoints,
  buildPeriods,
  buildStints,
  createTimeScale,
} from './timeline';

describe('chart coordinates', () => {
  const scale = createTimeScale({ startSeconds: 720, durationSeconds: 720 }, 360, 10);
  const atHalf = { period: 2, clock: '0600.00' };
  it('clips stints and positions the visible part of overtime', () => {
    const live = createTimeScale({ startSeconds: 2160, durationSeconds: 820 }, 820, 5);
    expect(buildPeriods(live, { start: 1, end: 6 })).toEqual([
      { period: 4, x1: 5, x2: 725, center: 365 },
      { period: 5, x1: 725, x2: 825, center: 775 },
    ]);
    expect(
      buildStints(
        [
          { period: 4, start: '0900.00', end: '0000.00' },
          { period: 5, start: '0450.00', end: '0200.00' },
        ],
        live,
        5,
      ),
    ).toEqual([{ x1: 735, x2: 825 }]);
  });
  it('keeps the incoming lead, same-clock scores, and an explicit live cutoff', () => {
    const points = buildScorePoints({
      scale,
      baselineY: 50,
      halfHeight: 50,
      maxY: 10,
      startScoreDiff: 2,
      scoreTimeline: [
        { period: 1, clock: '0300.00', away: 25, home: 24 },
        { ...atHalf, away: 30, home: 30 },
        { ...atHalf, away: 30, home: 31 },
      ],
      endAtSeconds: 1260,
      dropToBaseline: true,
    });
    expect(points.map(({ x, y }) => [x, y])).toEqual([
      [10, 40],
      [190, 40],
      [190, 50],
      [190, 50],
      [190, 55],
      [280, 55],
      [280, 50],
    ]);
  });
  it.each([false, true])(
    'keeps a stale cutoff at the last score (dropToBaseline=%s)',
    (dropToBaseline) => {
      const points = buildScorePoints({
        scale,
        baselineY: 50,
        halfHeight: 50,
        maxY: 10,
        scoreTimeline: [{ ...atHalf, away: 33, home: 30 }],
        endAtSeconds: 1000,
        dropToBaseline,
      });
      expect(points.at(-1)).toEqual({ x: 190, y: dropToBaseline ? 50 : 35 });
      expect(points.every(({ x }, i) => !i || x >= points[i - 1].x)).toBe(true);
    },
  );
  it('starts odds at the first valid observation and never draws backwards to a stale last action', () => {
    const points = buildOddsPoints({
      scale,
      top: 10,
      height: 100,
      lastAction: atHalf,
      oddsTimeline: [
        { period: 2, clock: '1000.00', awayWinProb: null },
        { ...atHalf, awayWinProb: 0.25 },
        { period: 2, clock: '0300.00', awayWinProb: 1.2 },
      ],
    });
    expect(points.map(({ x, y }) => [x, y])).toEqual([
      [190, 85],
      [280, 85],
      [280, 10],
      [280, 10],
    ]);
  });
});
