import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildLeagueIndex, isCompleteLeagueIndex, readLeagueIndex } from './leagueIndex';
import { buildStandings, getStreak } from './standings';

// Shared with functions/tests/test_league_index.py: both must build the same index.
const { artifacts, expected } = JSON.parse(
  readFileSync(resolve('../functions/tests/fixtures/league_index.json'), 'utf8'),
);

describe('league index', () => {
  it('is built the same way the poller builds it', () => {
    expect(buildLeagueIndex('2026-27', artifacts)).toEqual(expected);
  });

  it('counts as complete only with every team', () => {
    expect(isCompleteLeagueIndex(expected)).toBe(false);
    expect(isCompleteLeagueIndex(null)).toBe(false);
  });

  it('lists games in order and joins a traded player into one line', () => {
    const league = readLeagueIndex(expected);
    expect(league.games.map(({ id, isPlayed }) => [id, isPlayed])).toEqual([
      ['2026-10-21-phi-bos', true],
      ['2026-10-25-bos-phi', true],
      ['2026-12-25-phi-bos', false],
    ]);
    const wing = league.players.regular.find((player) => player.id === 2);
    expect(wing).toMatchObject({ team: 'BOS', games: 2 });
    expect(wing.total).toMatchObject({ pts: 20, seconds: 2700, pm: -1 });
  });
});

describe('standings', () => {
  const { rows, seasonType } = buildStandings(readLeagueIndex(expected));
  const phi = rows.find((row) => row.abbr === 'PHI');
  const bos = rows.find((row) => row.abbr === 'BOS');

  it('sums up a team', () => {
    expect(seasonType).toBe('regular');
    expect(phi).toMatchObject({
      record: { wins: 1, losses: 1 },
      home: { wins: 0, losses: 1 },
      away: { wins: 1, losses: 0 },
      streak: 'L1',
      next: { id: '2026-12-25-phi-bos', opponent: 'BOS' },
    });
    expect(phi.stats).toMatchObject({ pts: 104.5, opp: 102.5, diff: 2 });
  });

  it('ranks teams, breaking equal records by point difference', () => {
    expect(phi.place).toBeLessThan(bos.place);
    expect(phi.gamesBack).toBe(0);
    expect(phi.ranks).toMatchObject({ pts: 1, opp: 1, net: 1 });
    expect(bos.ranks).toMatchObject({ pts: 2, opp: 2, net: 2 });
  });

  it('counts a streak back from the last game', () => {
    const games = ['W', 'L', 'W', 'W'].map((result) => ({ result }));
    expect(getStreak(games)).toBe('W2');
    expect(getStreak([])).toBeNull();
  });
});
