import { expect, it } from 'vitest';
import { countPossessions, getAverageDreb } from './possessions';

it('counts possessions as Basketball-Reference does for the average team', () => {
  // The league's averages per game for 2025-26, over a season. The published pace is 99.4 per
  // 48 minutes, which is 99.9 in the 241.3 player-minutes a game took. Its turnovers include
  // the team's own.
  const perGame = { fgm: 42, fga: 89.1, fta: 23.5, oreb: 11.4, reb: 43.8, to: 14.5 - 0.7 };
  const team = Object.fromEntries(Object.entries(perGame).map(([key, v]) => [key, v * 82]));
  team.games = 82;
  expect(getAverageDreb([team, team])).toBeCloseTo(32.4, 5);
  expect(countPossessions(team, 32.4) / 82).toBeCloseTo(99.9, 1);
});
