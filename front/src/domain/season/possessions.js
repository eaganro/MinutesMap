// Turnovers charged to a team rather than a player, such as shot-clock violations. The index
// adds up players, so they are missing from it; this is about the league's average a game.
const TEAM_TURNOVERS = 0.7;

export const countTurnovers = (stats) => stats.to + TEAM_TURNOVERS * stats.games;

/** Defensive rebounds a team gets in a game, over all of `teams`, each with its {games}. */
export function getAverageDreb(teams) {
  const games = teams.reduce((sum, stats) => sum + stats.games, 0);
  return games ? teams.reduce((sum, { reb, oreb }) => sum + reb - oreb, 0) / games : 0;
}

/**
 * A team's possessions from its box scores, by Basketball-Reference's formula. That needs the
 * opponents' defensive rebounds, which the index doesn't have, so the league's average stands
 * in. Both teams in a game get about the same number, so this serves for its defence as well.
 */
export function countPossessions(stats, averageDreb) {
  const rebounds = stats.oreb + averageDreb * stats.games;
  const secondChances = rebounds ? 1.07 * (stats.oreb / rebounds) * (stats.fga - stats.fgm) : 0;
  return stats.fga + 0.4 * stats.fta - secondChances + countTurnovers(stats);
}
