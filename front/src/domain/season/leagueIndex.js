import { NBA_TEAM_ABBRS } from '../game-selection/teamSchedule';

// The league index is one small file with every team's season in short form. The poller
// writes it (functions/nba-game-poller/nba_game_poller/league_index.py); this builds the
// same thing from the 30 team files for seasons without one. Keep the two in step: both
// are tested against functions/tests/fixtures/league_index.json.
export const LEAGUE_INDEX_VERSION = 1;

// The order of the numbers in each team's and player's stats.
export const INDEX_STATS = [
  'seconds',
  'pts',
  'fgm',
  'fga',
  'tpm',
  'tpa',
  'ftm',
  'fta',
  'oreb',
  'reb',
  'ast',
  'stl',
  'blk',
  'to',
  'pf',
  'pm',
];

const packStats = (box) => INDEX_STATS.map((key) => box?.[key] ?? 0);

function packGame(game) {
  const played = Boolean(game.result);
  const row = [
    game.gameId,
    game.seasonType || 'regular',
    played ? game.oppScore : null,
    played ? game.teamScore : null,
  ];
  if (!played) row.push(game.status || '');
  return row;
}

export function projectTeamForIndex(artifact) {
  const lastPlayed = {};
  for (const game of artifact.games || []) {
    for (const player of game.players || []) {
      if (game.date > (lastPlayed[player.playerId] || '')) lastPlayed[player.playerId] = game.date;
    }
  }
  const stats = {};
  const players = {};
  for (const [type, split] of Object.entries(artifact.bySeasonType || {})) {
    if (!split.games) continue;
    stats[type] = [split.games, ...packStats(split.totals)];
    players[type] = (split.players || []).map((player) => [
      player.playerId,
      player.name,
      lastPlayed[player.playerId] || '',
      player.games,
      ...packStats(player.box),
    ]);
  }
  return {
    // Each game is listed once, under its home team.
    games: (artifact.games || []).filter((game) => game.homeAway === 'home').map(packGame),
    stats,
    players,
  };
}

export function buildLeagueIndex(season, artifacts) {
  const teams = {};
  for (const artifact of artifacts) {
    const abbr = String(artifact?.team?.abbr || '').toUpperCase();
    if (NBA_TEAM_ABBRS.includes(abbr)) teams[abbr] = projectTeamForIndex(artifact);
  }
  return { v: LEAGUE_INDEX_VERSION, season, teams };
}

export const isCompleteLeagueIndex = (index) =>
  index?.v === LEAGUE_INDEX_VERSION &&
  NBA_TEAM_ABBRS.every((abbr) => Array.isArray(index.teams?.[abbr]?.games));

const unpackStats = (values) =>
  Object.fromEntries(INDEX_STATS.map((key, position) => [key, Number(values[position]) || 0]));

/**
 * The index as plain objects: `games` in date order, and stats by team and by player. A
 * player's `parts` are their stats with each team.
 */
export function readLeagueIndex(index) {
  const games = [];
  const teamStats = {};
  const playersByType = {};
  for (const [abbr, team] of Object.entries(index.teams)) {
    for (const [id, seasonType, awayScore, homeScore, status = 'Final'] of team.games) {
      const [away, home] = id.slice(11).toUpperCase().split('-');
      games.push({
        id,
        date: id.slice(0, 10),
        away,
        home,
        seasonType,
        awayScore,
        homeScore,
        status,
        isPlayed: awayScore !== null && homeScore !== null,
      });
    }
    teamStats[abbr] = Object.fromEntries(
      Object.entries(team.stats).map(([type, [count, ...values]]) => [
        type,
        { games: count, ...unpackStats(values) },
      ]),
    );
    for (const [type, rows] of Object.entries(team.players)) {
      const byId = (playersByType[type] ??= new Map());
      for (const [id, name, lastDate, count, ...values] of rows) {
        const total = unpackStats(values);
        const seen = byId.get(id);
        const part = { team: abbr, games: count, total };
        if (!seen) {
          byId.set(id, {
            id,
            name,
            team: abbr,
            lastDate,
            games: count,
            total: { ...total },
            parts: [part],
          });
          continue;
        }
        seen.parts.push(part);
        // A traded player gets one line, under the team they last played for.
        for (const key of INDEX_STATS) seen.total[key] += total[key];
        seen.games += count;
        if (lastDate > seen.lastDate) Object.assign(seen, { team: abbr, lastDate, name });
      }
    }
  }
  games.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return {
    season: index.season,
    games,
    teamStats,
    players: Object.fromEntries(
      Object.entries(playersByType).map(([type, byId]) => [type, [...byId.values()]]),
    ),
  };
}
