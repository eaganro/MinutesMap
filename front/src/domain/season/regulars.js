/** Minutes a game that make a regular, and more for advanced stats, which few minutes skew. */
export const REGULAR_MINUTES = 10;
export const ADVANCED_MINUTES = 15;

/** The players who play often enough to rank: that many minutes a game in a quarter of games. */
export function getRegulars(players, minutes = REGULAR_MINUTES) {
  const mostGames = Math.max(1, ...players.map((player) => player.games));
  return players.filter(
    (player) =>
      player.games >= mostGames * 0.25 && player.total.seconds / player.games >= minutes * 60,
  );
}
