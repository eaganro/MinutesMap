import { buildAdvancedStats } from './advanced';
import { INDEX_STATS } from './leagueIndex';
import { getSeasonType } from './seasonTypes';

/** How many of a player's latest games the line of their form covers. */
export const FORM_GAMES = 10;

const emptyStats = () => Object.fromEntries(INDEX_STATS.map((key) => [key, 0]));

function addStats(total, box) {
  for (const key of INDEX_STATS) total[key] += Number(box[key]) || 0;
}

/** Totals by team, each {stats, players}, to add games to: {team, row} from a team's file. */
function addGames(totals, games) {
  for (const { team, row } of games) {
    if (!totals.has(team)) {
      totals.set(team, { stats: { games: 0, ...emptyStats() }, players: new Map() });
    }
    const { stats, players } = totals.get(team);
    stats.games += 1;
    for (const { playerId, box } of row.players) {
      if (!box?.seconds) continue;
      const player = players.get(playerId) || { games: 0, total: emptyStats() };
      players.set(playerId, player);
      player.games += 1;
      addStats(player.total, box);
      addStats(stats, box);
    }
  }
  return totals;
}

/** A player's BPM from their teams' totals and the league's games, scores only. */
function getBpm(league, playerId, totals, games) {
  const teamStats = { ...league.teamStats };
  const players = new Map();
  for (const [team, { stats, players: teammates }] of totals) {
    teamStats[team] = { regular: stats };
    for (const [id, part] of teammates) {
      const player = players.get(id) || { id, total: { seconds: 0 }, parts: [] };
      players.set(id, player);
      player.total.seconds += part.total.seconds;
      player.parts.push({ team, ...part });
    }
  }
  const cut = { games, teamStats, players: { regular: [...players.values()] } };
  return buildAdvancedStats(cut, 'regular').get(playerId)?.bpm ?? null;
}

/**
 * A player's BPM after each game of the regular season from their tenth: {row, box, recent},
 * over their last ten games, and `season`, over everything so far. Each stands until their next
 * game, so the last is the season's own number. `teamSeasons` are the files of every team they
 * played for. What it takes from other teams besides scores (possessions and points on
 * average) is from the season as a whole, which moves BPM by about a hundredth.
 */
export function buildBpmLine(league, teamSeasons, playerId) {
  const teamGames = teamSeasons
    .flatMap(({ team, games }) => games.map((row) => ({ team: team.abbr, row })))
    .filter(({ row }) => row.result && getSeasonType(row) === 'regular')
    .sort((a, b) => a.row.date.localeCompare(b.row.date));
  const own = teamGames
    .map((game) => ({
      ...game,
      box: game.row.players.find((player) => player.playerId === playerId)?.box,
    }))
    .filter(({ box }) => box?.seconds);
  const teams = new Set(teamGames.map(({ team }) => team));
  const played = league.games.filter((game) => game.isPlayed && game.seasonType === 'regular');

  const soFar = new Map();
  let added = 0;
  return own.slice(FORM_GAMES - 1).map(({ row, box }, index) => {
    const endDate = own[index + FORM_GAMES]?.row.date || '9999';
    const start = added;
    while (added < teamGames.length && teamGames[added].row.date < endDate) added += 1;
    addGames(soFar, teamGames.slice(start, added));

    const latest = own.slice(index, index + FORM_GAMES);
    const latestIds = new Set(latest.map((game) => game.row.gameId));
    const games = played.filter((game) => game.date < endDate);
    const isLatestOrOthers = ({ id, home, away }) =>
      latestIds.has(id) || !(teams.has(home) || teams.has(away));
    return {
      row,
      box,
      recent: getBpm(league, playerId, addGames(new Map(), latest), games.filter(isLatestOrOthers)),
      season: getBpm(league, playerId, soFar, games),
    };
  });
}
