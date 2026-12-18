import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLineupStats } from './useLineupStats';

describe('useLineupStats', () => {
  it('credits opening points to starters, skipping empty stints at the same clock', () => {
    const opening = { period: 3, start: '1200.00', end: '0000.00' };
    const awayPlayerTimeline = {
      Starter: [opening],
      Out: [{ ...opening, end: '1200.00' }],
    };
    const scoreTimeline = [
      { quarter: 2, time: '0000.00', awayScore: 63, homeScore: 59 },
      { quarter: 3, time: '1200.00', awayScore: 63, homeScore: 60 },
    ];
    const { result } = renderHook(() => useLineupStats({ awayPlayerTimeline, scoreTimeline }));
    expect(result.current.away).toMatchObject([
      { players: ['Starter'], seconds: 720, plusMinus: -1 },
    ]);
  });

  it('retains non-5-player intervals when building lineups', () => {
    const awayPlayerTimeline = {
      A: [{ period: 1, start: '1200.00', end: '0000.00' }],
      B: [{ period: 1, start: '1200.00', end: '0000.00' }],
      C: [{ period: 1, start: '1200.00', end: '0000.00' }],
      D: [{ period: 1, start: '1200.00', end: '0000.00' }],
      E: [{ period: 1, start: '1200.00', end: '0800.00' }],
      F: [{ period: 1, start: '1200.00', end: '0400.00' }],
      G: [{ period: 1, start: '0200.00', end: '0000.00' }],
    };

    const scoreTimeline = [
      { quarter: 1, time: '1200.00', homeScore: 0, awayScore: 0 },
      { quarter: 1, time: '0000.00', homeScore: 0, awayScore: 0 },
    ];

    const { result } = renderHook(() =>
      useLineupStats({
        awayPlayerTimeline,
        homePlayerTimeline: {},
        scoreTimeline,
        numPeriods: 4,
      }),
    );

    const awayLineups = result.current.away;
    expect(awayLineups).toHaveLength(4);
    expect(
      awayLineups.map((lineup) => lineup.players.join('|')).sort((a, b) => a.localeCompare(b)),
    ).toEqual(['A|B|C|D', 'A|B|C|D|E|F', 'A|B|C|D|F', 'A|B|C|D|G']);
    expect(awayLineups.map((lineup) => lineup.seconds).sort((a, b) => a - b)).toEqual([
      120, 120, 240, 240,
    ]);
  });
  it('credits an interrupted pair of free throws separately from a technical', () => {
    const awayPlayerTimeline = {
      Out: [{ period: 4, start: '1200.00', end: '0027.30', endOrder: 3 }],
      In: [{ period: 4, start: '0027.30', startOrder: 4, end: '0000.00' }],
    };
    const time = { period: 4, clock: '0027.30' };
    const scoreTimeline = [
      { ...time, away: 1, home: 0, order: 2, foulOrder: 1 },
      { ...time, away: 1, home: 1, order: 6, foulOrder: 5 },
      { ...time, away: 2, home: 1, order: 7, foulOrder: 1 },
    ];
    const { result } = renderHook(() => useLineupStats({ awayPlayerTimeline, scoreTimeline }));
    expect(result.current.away).toMatchObject([
      { key: 'Out', plusMinus: 2 },
      { key: 'In', plusMinus: -1 },
    ]);
    expect(scoreTimeline.map((entry) => entry.order)).toEqual([2, 6, 7]);
  });

  it('uses play order for a free throw made after a substitution at the same clock', () => {
    const awayPlayerTimeline = {
      A: [{ period: 1, start: '1200.00', end: '0000.00' }],
      B: [{ period: 1, start: '1200.00', end: '0000.00' }],
      C: [{ period: 1, start: '1200.00', end: '0000.00' }],
      D: [{ period: 1, start: '1200.00', end: '0000.00' }],
      Out: [{ period: 1, start: '1200.00', end: '0640.00', endOrder: 84 }],
      In: [{ period: 1, start: '0640.00', startOrder: 84, end: '0000.00' }],
    };
    const scoreTimeline = [{ quarter: 1, time: '0640.00', awayScore: 1, homeScore: 0, order: 85 }];

    const { result } = renderHook(() =>
      useLineupStats({ awayPlayerTimeline, homePlayerTimeline: {}, scoreTimeline, numPeriods: 4 }),
    );

    const byKey = Object.fromEntries(result.current.away.map((l) => [l.key, l]));
    expect(byKey['A | B | C | D | Out']).toMatchObject({ seconds: 320, plusMinus: 0 });
    expect(byKey['A | B | C | D | In']).toMatchObject({ seconds: 400, plusMinus: 1 });
  });

  it('gives a score at a substitution clock to the lineup going out when there is no play order', () => {
    const awayPlayerTimeline = {
      Out: [{ period: 1, start: '1200.00', end: '0640.00' }],
      In: [{ period: 1, start: '0640.00', end: '0000.00' }],
    };
    const scoreTimeline = [{ quarter: 1, time: '0640.00', awayScore: 1, homeScore: 0 }];

    const { result } = renderHook(() =>
      useLineupStats({ awayPlayerTimeline, homePlayerTimeline: {}, scoreTimeline, numPeriods: 4 }),
    );

    const byKey = Object.fromEntries(result.current.away.map((l) => [l.key, l]));
    expect(byKey.Out.plusMinus).toBe(1);
    expect(byKey.In.plusMinus).toBe(0);
  });
});
