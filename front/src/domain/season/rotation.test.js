import { describe, expect, it } from 'vitest';
import {
  buildShareSteps,
  buildTeamRotation,
  formatGameMoment,
  getCountAt,
  readGameLines,
  readSeasonLines,
  toIntervals,
} from './rotation';

describe('toIntervals', () => {
  it('reads stints on the game clock and joins ones that meet', () => {
    expect(
      toIntervals([
        { quarter: 2, start: '1200.00', end: '0600.00' },
        { quarter: 1, start: '0500.00', end: '0000.00' },
      ]),
    ).toEqual([{ start: 420, end: 1080 }]);
  });
});

describe('buildShareSteps', () => {
  it('changes exactly when someone checks in or out', () => {
    const steps = buildShareSteps([
      [{ start: 0, end: 400 }],
      [
        { start: 0, end: 301.5 },
        { start: 400, end: 500 },
      ],
    ]);
    expect(steps).toEqual([
      { at: 0, count: 2 },
      { at: 301.5, count: 1 },
      { at: 500, count: 0 },
    ]);
    expect([0, 301, 302, 499, 500].map((at) => getCountAt(steps, at))).toEqual([2, 2, 1, 1, 0]);
  });

  it('leaves out overtime', () => {
    expect(buildShareSteps([[{ start: 2700, end: 3180 }]])).toEqual([
      { at: 0, count: 0 },
      { at: 2700, count: 1 },
      { at: 2880, count: 0 },
    ]);
  });
});

describe('buildTeamRotation', () => {
  const game = (players, segments, abbr = 'PHI') => ({
    box: { teams: { away: { abbr, players }, home: { abbr: 'BOS', players: [] } } },
    flow: { segments: { away: segments, home: {} } },
  });
  const maxey = { id: 1, first: 'Tyrese', last: 'Maxey' };
  const bench = { id: 2, first: 'Deep', last: 'Bench' };
  const quarter = [{ quarter: 1, start: '1200.00', end: '0000.00' }];

  it('averages over games played and measures court time over all of them', () => {
    const rotation = buildTeamRotation(
      [
        game(
          [
            { ...maxey, stats: { min: '12:00', pts: 10 } },
            { ...bench, stats: { min: '00:00' } },
          ],
          {
            'Tyrese Maxey': quarter,
          },
        ),
        game([{ ...bench, stats: { min: '05:30', pts: 3 } }], {
          'D. Bench': [{ quarter: 4, start: '0530.00', end: '0000.00' }],
        }),
        game([{ ...maxey, stats: { min: '12:00' } }], {}, 'NYK'),
      ]
        .map((gamepack) => readGameLines(gamepack, 'PHI'))
        .filter(Boolean),
    );
    expect(rotation.games).toBe(2);
    expect(
      rotation.players.map(({ name, gamesPlayed, starts }) => [name, gamesPlayed, starts]),
    ).toEqual([
      ['Tyrese Maxey', 1, 1],
      ['Deep Bench', 1, 0],
    ]);
    expect(rotation.players[0].averages).toMatchObject({ pts: 10, seconds: 720 });
    expect(rotation.players[1].steps).toEqual([
      { at: 0, count: 0 },
      { at: 2550, count: 1 },
      { at: 2880, count: 0 },
    ]);
  });

  it('reads the same lines from a season file as from the game', () => {
    const stats = { min: '17:30', seconds: 1050, pts: 10 };
    const segments = [
      { quarter: 1, start: '1200.00', end: '0046.30' },
      { quarter: 2, start: '0616.30', end: '0000.00' },
    ];
    const fromGame = readGameLines(
      game([{ ...maxey, stats }], { 'Tyrese Maxey': segments }),
      'PHI',
    );
    const row = { playerId: 1, name: 'Tyrese Maxey', box: stats, stints: [0, 673.7, 1063.7, 1440] };
    const unused = { playerId: 2, name: 'Deep Bench', box: { min: '00:00', seconds: 0 } };
    expect(readSeasonLines({ players: [row, unused] })).toEqual(fromGame);
  });

  it('tells when a season file has no stints for a game', () => {
    expect(readSeasonLines(undefined)).toBeNull();
    expect(readSeasonLines({ players: [{ playerId: 1, name: 'T', box: {} }] })).toBeNull();
  });
});

describe('formatGameMoment', () => {
  it('names the period and the time left in it', () => {
    expect([0, 990, 2879, 2880].map(formatGameMoment)).toEqual([
      'Q1 12:00',
      'Q2 7:30',
      'Q4 0:01',
      'OT 5:00',
    ]);
  });
});
