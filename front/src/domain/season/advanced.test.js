import { describe, expect, it } from 'vitest';
import { buildAdvancedStats } from './advanced';
import { formatDecimal } from './box';
import { INDEX_STATS, readLeagueIndex } from './leagueIndex';

const GAMES = 82;
const box = (stats) => INDEX_STATS.map((key) => stats[key] ?? 0);
// A plain starter's season, and a star's who does more with the same minutes.
const starter = {
  ...{ seconds: 48 * 60 * GAMES, pts: 1600, fgm: 600, fga: 1300, tpm: 150, tpa: 420, ftm: 250 },
  ...{ fta: 320, oreb: 150, reb: 640, ast: 380, stl: 100, blk: 70, to: 200, pf: 280 },
};
const star = { ...starter, pts: 2100, fgm: 800, ftm: 350, fta: 440, ast: 700, stl: 140 };

function makeTeam(lines, games) {
  const total = Object.fromEntries(
    INDEX_STATS.map((key) => [key, lines.reduce((sum, { stats }) => sum + (stats[key] ?? 0), 0)]),
  );
  return {
    games,
    stats: { regular: [GAMES, ...box(total)] },
    players: {
      regular: lines.map(({ id, stats, games: count = GAMES }) => [
        id,
        `Player ${id}`,
        '2026-01-01',
        count,
        ...box(stats),
      ]),
    },
  };
}

const half = (stats) => Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, v / 2]));
const starters = (ids) => ids.map((id) => ({ id, stats: starter }));
// Philadelphia beat Boston by 6; player 5 spent half the season with each.
const league = readLeagueIndex({
  season: '2025-26',
  teams: {
    PHI: makeTeam(
      [{ id: 1, stats: star }, ...starters([2, 3, 4]), { id: 5, stats: half(starter), games: 41 }],
      [['2025-10-22-bos-phi', 'regular', 104, 110]],
    ),
    BOS: makeTeam([...starters([6, 7, 8, 9]), { id: 5, stats: half(starter), games: 41 }], []),
  },
});
const stats = buildAdvancedStats(league, 'regular');

describe('advanced stats', () => {
  it('works out shooting and turnovers from season totals', () => {
    const { ts, efg, toPct } = stats.get(2);
    expect(ts).toBeCloseTo((100 * 1600) / (2 * (1300 + 0.44 * 320)), 5);
    expect(efg).toBeCloseTo((100 * (600 + 75)) / 1300, 5);
    expect(toPct).toBeCloseTo((100 * 200) / (1300 + 0.44 * 320 + 200), 5);
  });

  it('rates a star above the teammates they outplay', () => {
    const [top, other] = [stats.get(1), stats.get(2)];
    for (const key of ['bpm', 'obpm', 'vorp', 'per', 'ts', 'usg', 'astPct']) {
      expect(top[key], key).toBeGreaterThan(other[key]);
    }
    expect(top.dbpm).toBeCloseTo(top.bpm - top.obpm, 10);
  });

  it('gives one line to a traded player, with the whole season behind it', () => {
    expect(league.players.regular.find(({ id }) => id === 5).total.pts).toBe(1600);
    expect(stats.get(5).ts).toBeCloseTo(stats.get(2).ts, 10);
    expect(Number.isFinite(stats.get(5).bpm)).toBe(true);
  });

  it('can keep to a traded player’s time with one team', () => {
    const inBoston = buildAdvancedStats(league, 'regular', 'BOS');
    expect([...inBoston.keys()].sort()).toEqual([5, 6, 7, 8, 9]);
    const inPhilly = buildAdvancedStats(league, 'regular', 'PHI');
    expect(inPhilly.get(5).vorp + inBoston.get(5).vorp).toBeCloseTo(stats.get(5).vorp, 10);
    expect(inPhilly.get(1)).toEqual(stats.get(1));
  });

  it('has nothing for a season part without games', () => {
    expect(buildAdvancedStats(league, 'playoffs').size).toBe(0);
  });
});

it('writes a small loss as zero, without a minus', () => {
  expect([-0.04, -0.06, 0, -10].map((value) => formatDecimal(value))).toEqual([
    '0.0',
    '-0.1',
    '0.0',
    '-10.0',
  ]);
});
