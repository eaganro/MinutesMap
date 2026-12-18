import { describe, expect, it } from 'vitest';
import { computePlayerBoxScore } from './playExportCore.boxscore';

const score = (period, clock, away, home) => ({ period, clock, away: `${away}`, home: `${home}` });

describe('computePlayerBoxScore', () => {
  it.each([
    [1, '1200.00'],
    [3, '1200.00'],
    [5, '0500.00'],
  ])('includes a point at the opening of period %i in that period only', (period, start) => {
    const previous = period - 1;
    const timeline = [{ period, start, end: '0000.00' }];
    const scoreTimeline = [score(period, start, 1, 0)];
    if (previous) {
      timeline.unshift({ period: previous, start: '1200.00', end: '0000.00' });
      scoreTimeline.unshift(score(previous, '0000.00', 0, 2));
      scoreTimeline[1] = score(period, start, 1, 2);
    }
    const pm = (p) =>
      computePlayerBoxScore({
        timeline,
        scoreTimeline,
        periodRange: { start: p, end: p },
        teamKey: 'away',
      }).pm;
    expect(pm(period)).toBe(1);
    if (previous) expect(pm(previous)).toBe(-2);
  });

  it('counts plus-minus from 0-0, including the first basket', () => {
    const stats = computePlayerBoxScore({
      timeline: [{ period: 1, start: '1200.00', end: '0600.00' }],
      scoreTimeline: [score(1, '1135.00', 2, 0), score(1, '1100.00', 2, 3)],
      periodRange: { start: 1, end: 4 },
      teamKey: 'home',
    });
    expect(stats.pm).toBe(1);
  });

  it('gives a score at a substitution clock to the player going out', () => {
    const scoreTimeline = [score(1, '0600.00', 0, 1), score(1, '0600.00', 0, 2)];
    const goingOut = computePlayerBoxScore({
      timeline: [{ period: 1, start: '1200.00', end: '0600.00' }],
      scoreTimeline,
      periodRange: { start: 1, end: 4 },
      teamKey: 'home',
    });
    const comingIn = computePlayerBoxScore({
      timeline: [{ period: 1, start: '0600.00', end: '0000.00' }],
      scoreTimeline,
      periodRange: { start: 1, end: 4 },
      teamKey: 'home',
    });
    expect(goingOut.pm).toBe(2);
    expect(comingIn.pm).toBe(0);
  });

  it('counts a free throw for the lineup at the foul even if the shot comes later', () => {
    const scoreTimeline = [{ ...score(1, '0640.00', 1, 0), order: 85, foulOrder: 80 }];
    const stats = computePlayerBoxScore({
      timeline: [{ period: 1, start: '1200.00', end: '0640.00', endOrder: 84 }],
      scoreTimeline,
      teamKey: 'away',
    });
    expect(stats.pm).toBe(1);
  });

  it('uses play order for a score at the same clock as a substitution', () => {
    // FT 1 missed, substitution, FT 2 made, all at 6:40.
    const scoreTimeline = [score(1, '0640.00', 1, 0)];
    scoreTimeline[0].order = 85;
    const goingOut = computePlayerBoxScore({
      timeline: [{ period: 1, start: '1200.00', end: '0640.00', endOrder: 84 }],
      scoreTimeline,
      periodRange: { start: 1, end: 4 },
      teamKey: 'away',
    });
    const comingIn = computePlayerBoxScore({
      timeline: [{ period: 1, start: '0640.00', startOrder: 84, end: '0000.00' }],
      scoreTimeline,
      periodRange: { start: 1, end: 4 },
      teamKey: 'away',
    });
    expect(goingOut.pm).toBe(0);
    expect(comingIn.pm).toBe(1);
  });

  it('starts a quarter range from the score at the end of the previous quarter', () => {
    const stats = computePlayerBoxScore({
      timeline: [{ period: 2, start: '1200.00', end: '0000.00' }],
      scoreTimeline: [score(1, '0000.00', 20, 25), score(2, '1130.00', 23, 25)],
      periodRange: { start: 2, end: 2 },
      teamKey: 'away',
    });
    expect(stats.pm).toBe(3);
  });

  it('splits rebounds by their detail and leaves technicals out of fouls', () => {
    const actions = [
      { actionType: 'rebound', description: 'J. Doe reb off', subType: 'offensive' },
      { actionType: 'rebound', description: 'J. Doe reb def', subType: 'defensive' },
      { actionType: 'rebound', description: 'J. Doe reb def', subType: 'defensive' },
      { actionType: 'foul', description: 'J. Doe foul personal', subType: 'personal' },
      { actionType: 'foul', description: 'J. Doe foul technical', subType: 'technical' },
    ];
    const stats = computePlayerBoxScore({ actions });
    expect(stats).toMatchObject({ reb: 3, oreb: 1, dreb: 2, pf: 1 });
  });
});
