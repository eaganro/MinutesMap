import { expect, it } from 'vitest';
import { toSeasonTeam } from '../../components/Boxscore/SeasonAverages';
import { buildTeamGames, summarizeTeamRecord } from '../game-selection/teamSchedule';
import { getSeasonTypeGroup } from './seasons';
import { getSeasonType, isCupFinal } from './seasonTypes';

const row = (gameId, nbaGameId, result, pts) => ({
  gameId,
  nbaGameId,
  date: gameId.slice(0, 10),
  homeAway: 'home',
  opponentAbbr: 'SAS',
  seasonType: 'regular',
  result,
  teamScore: 100,
  oppScore: 90,
  status: 'Final',
  players: [{ playerId: 7, name: 'A Guard', box: { min: '30:00', pts } }],
});
// The final as files from before it had a type of its own have it.
const payload = {
  games: [
    row('2026-12-08-sas-bos', '0022600300', 'W', 20),
    row('2026-12-11-sas-bos', '0062600001', 'W', 50),
  ],
};

it('tells the NBA Cup final by its id and lists it with the regular season', () => {
  expect(payload.games.map(getSeasonType)).toEqual(['regular', 'cup']);
  expect(getSeasonTypeGroup('cup')).toBe('regular');
  expect(getSeasonType({ seasonType: 'cup' })).toBe('cup');
  expect(getSeasonType({})).toBeNull();
});

it('keeps the final in a team’s games but not in its record, whatever the day’s schedule says', () => {
  const day = {
    ...{ id: '2026-12-11-sas-bos', date: '2026-12-11', awayteam: 'SAS', hometeam: 'BOS' },
    ...{ awayscore: 84, homescore: 94, status: 'Final', seasonType: 'regular' },
  };
  for (const schedule of [[], [day]]) {
    const games = buildTeamGames({ payload, team: 'BOS', schedule });
    expect(games.map(isCupFinal)).toEqual([false, true]);
    expect(summarizeTeamRecord(games)).toMatchObject({ wins: 1, losses: 0 });
  }
});

it('leaves the final out of season averages', () => {
  const team = { abbr: 'BOS', players: [{ id: 7, stats: { min: '30:00' } }] };
  expect(toSeasonTeam(team, payload).players[0].stats).toMatchObject({ pts: 20, games: 1 });
});
