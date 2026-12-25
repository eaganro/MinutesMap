import { describe, expect, it } from 'vitest';
import { averageBoxes, formatSigned, getGameScore, normalizeBox } from './box';
import { rankPerformances } from './performances';
import { addEarlierPlayers, needsEarlierPlayers, searchSite, toPlayerEntries } from './search';
import { getCurrentSeason, getKnownSeasons } from './seasons';
import { buildSplits } from './splits';
import { describeUpcoming, formatRest } from './standings';

describe('box scores', () => {
  it('reads live boxes, which have no rebound total or seconds', () => {
    expect(normalizeBox({ min: '35:56', oreb: 2, dreb: 7 })).toMatchObject({
      seconds: 2156,
      reb: 9,
    });
    expect(normalizeBox({ min: 'PT12M30.00S' }).seconds).toBe(750);
    expect(normalizeBox({ min: '32:27', secondsExact: 1947.4 }).seconds).toBe(1947.4);
  });

  it('works out the game score', () => {
    const box = { pts: 35, fgm: 11, fga: 26, ftm: 9, fta: 11, oreb: 2, dreb: 7 };
    const rest = { ast: 4, stl: 1, blk: 1, pf: 2, to: 4 };
    expect(getGameScore({ ...box, ...rest })).toBeCloseTo(23.6);
  });

  it('gives a rounded zero no sign', () => {
    expect([0.04, -0.04, 2.25, -3].map((value) => formatSigned(value, 1))).toEqual([
      '0.0',
      '0.0',
      '+2.3',
      '-3.0',
    ]);
    expect(averageBoxes([])).toBeNull();
  });
});

describe('seasons', () => {
  it('starts a season in October', () => {
    expect(getCurrentSeason(new Date('2026-09-30T20:00:00Z'))).toBe('2025-26');
    expect(getKnownSeasons(new Date('2026-12-21T20:00:00Z'))).toEqual(['2026-27', '2025-26']);
  });
});

describe('buildSplits', () => {
  it('slices a season and leaves out slices that say nothing', () => {
    const game = (date, isHome, result, pts) => ({ date, isHome, result, box: { pts } });
    const splits = buildSplits([
      game('2026-10-30', true, 'W', 10),
      game('2026-11-01', true, 'W', 20),
      game('2026-11-03', false, 'W', 30),
    ]);
    expect(splits.map(({ label, games, averages }) => [label, games, averages.pts])).toEqual([
      ['Season', 3, 20],
      ['Home', 2, 15],
      ['Away', 1, 30],
      ['October', 1, 10],
      ['November', 2, 25],
    ]);
  });
});

describe('describeUpcoming', () => {
  it('gives each game left its rest, its opponent and the results against them', () => {
    const game = (date, opponent, result = null) => ({ date, opponent, result });
    const lakers = { abbr: 'LAL', streak: 'L1' };
    const upcoming = describeUpcoming(
      [
        game('2026-12-10', 'MIL', 'W'),
        game('2026-12-23', 'HOU', 'L'),
        game('2026-12-25', 'LAL'),
        game('2026-12-26', 'MIL'),
      ],
      { rows: [lakers] },
    );

    expect(
      upcoming.map(({ opponent, rest, meetings }) => [
        opponent,
        formatRest(rest),
        meetings.map(({ result }) => result),
      ]),
    ).toEqual([
      ['LAL', '1 day', []],
      ['MIL', 'B2B', ['W']],
    ]);
    expect(upcoming[0].foe).toBe(lakers);
    // Before the standings are in, and before a first game.
    expect(describeUpcoming([game('2026-10-20', 'NYK')], null)).toMatchObject([
      { rest: null, foe: undefined },
    ]);
    expect(formatRest(null)).toBe('–');
  });
});

describe('rankPerformances', () => {
  it('puts the best line first, with its result and plays', () => {
    const player = (id, last, pts) => ({ id, first: 'A', last, stats: { min: '30:00', pts } });
    const lines = rankPerformances([
      {
        scheduled: { id: '2026-12-20-det-bos', status: 'Final' },
        gamepack: {
          box: {
            teams: {
              away: { abbr: 'DET', players: [player(1, 'Low', 5), { id: 3, stats: { min: '' } }] },
              home: { abbr: 'BOS', players: [player(2, 'High', 40)] },
            },
          },
          flow: {
            last: { awayScore: '115', homeScore: '118' },
            players: { away: {}, home: { 'A High': [{ seq: 1 }] } },
            segments: { away: {}, home: {} },
          },
        },
      },
      { scheduled: { id: '2026-12-20-x-y', status: 'Final' }, gamepack: null },
    ]);
    expect(lines.map(({ name, result, opponent }) => [name, result, opponent])).toEqual([
      ['A High', 'W', 'DET'],
      ['A Low', 'L', 'BOS'],
    ]);
    expect(lines[0].actions).toEqual([{ seq: 1 }]);
  });
});

describe('searchSite', () => {
  const entry = (id, name, team, seconds) => ({ id, name, team, total: { seconds } });
  const players = toPlayerEntries({
    players: {
      preseason: [entry(1, 'Deep Doncaster', 'PHI', 10), entry(2, 'Luka Dončić', 'DAL', 5)],
      regular: [entry(2, 'Luka Dončić', 'LAL', 9000)],
    },
  });

  it('lists a player once, from the regular season when they played in it', () => {
    expect(players.map(({ label, team }) => [label, team])).toEqual([
      ['Luka Dončić', 'LAL'],
      ['Deep Doncaster', 'PHI'],
    ]);
  });

  it('adds players who last played in an earlier season', () => {
    const lastSeason = toPlayerEntries(
      { players: { regular: [entry(2, 'Luka Dončić', 'LAL', 1), entry(3, 'Old Vet', 'PHI', 1)] } },
      '2025-26',
    );
    expect(needsEarlierPlayers('old vet', players)).toBe(true);
    expect(needsEarlierPlayers('zz', players)).toBe(false);
    expect(needsEarlierPlayers('doncic', players)).toBe(false);
    expect(needsEarlierPlayers('sixers', players)).toBe(false);

    const all = addEarlierPlayers(players, lastSeason);
    expect(all).toHaveLength(3);
    expect(searchSite('old vet', all)).toMatchObject([
      { hint: 'PHI 2025-26', href: '/players/3-old-vet/2025-26' },
    ]);
  });

  it('ignores accents and prefers players who play', () => {
    expect(searchSite('doncic', players).map(({ label }) => label)).toEqual(['Luka Dončić']);
    expect(searchSite('Don', players).map(({ label }) => label)).toEqual([
      'Luka Dončić',
      'Deep Doncaster',
    ]);
  });

  it('finds teams by city, name, nickname or tricode', () => {
    for (const query of ['76ers', 'philadel', 'phi', 'sixers']) {
      expect(searchSite(query)[0]).toMatchObject({ team: 'PHI', href: '/teams/PHI' });
    }
    expect(searchSite('  ')).toEqual([]);
  });
});
