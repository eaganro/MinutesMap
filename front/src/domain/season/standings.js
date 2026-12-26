import { NBA_CONFERENCES, NBA_TEAM_ABBRS, NBA_TEAM_NAMES } from '../game-selection/teamSchedule';
import { countPossessions, getAverageDreb } from './possessions';
import { isCupFinal } from './seasonTypes';

const RECENT_GAMES = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const isRegular = (game) => game.seasonType === 'regular';

/** The season type standings and rankings use: the regular season once it has begun. */
export function getMainSeasonType(league) {
  return league.games.some((game) => game.isPlayed && isRegular(game)) ? 'regular' : 'preseason';
}

/** One game from a team's side. */
export function toTeamView(game, abbr) {
  const isHome = game.home === abbr;
  const teamScore = isHome ? game.homeScore : game.awayScore;
  const oppScore = isHome ? game.awayScore : game.homeScore;
  return {
    ...game,
    isHome,
    opponent: isHome ? game.away : game.home,
    teamScore,
    oppScore,
    margin: game.isPlayed ? teamScore - oppScore : null,
    result: game.isPlayed ? (teamScore > oppScore ? 'W' : 'L') : null,
  };
}

export const getTeamGames = (league, abbr) =>
  league.games
    .filter((game) => game.away === abbr || game.home === abbr)
    .map((game) => toTeamView(game, abbr));

export function countRecord(games) {
  const wins = games.filter((game) => game.result === 'W').length;
  const losses = games.filter((game) => game.result === 'L').length;
  return { wins, losses, pct: wins + losses ? wins / (wins + losses) : 0 };
}

export const formatRecord = ({ wins, losses }) => `${wins}-${losses}`;

/** "W3" or "L1" from games in date order, or null. */
export function getStreak(games) {
  const last = games.at(-1)?.result;
  if (!last) return null;
  let length = 0;
  while (games.at(-1 - length)?.result === last) length += 1;
  return `${last}${length}`;
}

/** Full days off between two games' dates: 0 on the second night of a back-to-back. */
export const getRestDays = (date, previousDate) =>
  previousDate ? Math.round((Date.parse(date) - Date.parse(previousDate)) / DAY_MS) - 1 : null;

export function formatRest(days) {
  if (days === null) return '–';
  return days <= 0 ? 'B2B' : `${days} day${days > 1 ? 's' : ''}`;
}

function describeTeamStats(stats, played, averageDreb) {
  if (!stats?.games) return null;
  const { games } = stats;
  const pointsAgainst = played.reduce((sum, game) => sum + game.oppScore, 0);
  const pointsFor = played.reduce((sum, game) => sum + game.teamScore, 0);
  const possessions = countPossessions(stats, averageDreb);
  const count = played.length || 1;
  return {
    pts: pointsFor / count,
    opp: pointsAgainst / count,
    diff: (pointsFor - pointsAgainst) / count,
    ortg: possessions ? (100 * stats.pts) / possessions : 0,
    drtg: possessions ? (100 * pointsAgainst) / possessions : 0,
    net: possessions ? (100 * (stats.pts - pointsAgainst)) / possessions : 0,
    // Five players share the clock, so 48 minutes of game are 240 of theirs.
    pace: stats.seconds ? (possessions * 48 * 60 * 5) / stats.seconds : 0,
    fg: stats.fga ? (100 * stats.fgm) / stats.fga : 0,
    tp: stats.tpa ? (100 * stats.tpm) / stats.tpa : 0,
    tpa: stats.tpa / games,
    ft: stats.fta ? (100 * stats.ftm) / stats.fta : 0,
    reb: stats.reb / games,
    ast: stats.ast / games,
    stl: stats.stl / games,
    blk: stats.blk / games,
    to: stats.to / games,
  };
}

// Team stats that read better when lower.
const LOWER_IS_BETTER = new Set(['opp', 'drtg', 'to']);

function addRanks(rows) {
  const ranked = rows.filter((row) => row.stats);
  for (const key of Object.keys(ranked[0]?.stats || {})) {
    const sign = LOWER_IS_BETTER.has(key) ? 1 : -1;
    for (const row of ranked) {
      const better = ranked.filter(
        (other) => sign * (other.stats[key] - row.stats[key]) < 0,
      ).length;
      row.ranks[key] = better + 1;
    }
  }
}

/** Every team's record, form and per-game stats, with its place in the conference. */
export function buildStandings(league) {
  const seasonType = getMainSeasonType(league);
  const averageDreb = getAverageDreb(
    Object.values(league.teamStats)
      .map((types) => types[seasonType])
      .filter(Boolean),
  );
  const rows = NBA_TEAM_ABBRS.map((abbr) => {
    const games = getTeamGames(league, abbr);
    const played = games.filter((game) => game.isPlayed && game.seasonType === seasonType);
    const recent = played.slice(-RECENT_GAMES);
    return {
      abbr,
      name: NBA_TEAM_NAMES[abbr],
      conference: NBA_CONFERENCES.find(({ teams }) => teams.includes(abbr)).name,
      record: countRecord(played),
      home: countRecord(played.filter((game) => game.isHome)),
      away: countRecord(played.filter((game) => !game.isHome)),
      lastTen: countRecord(recent),
      recent,
      streak: getStreak(played),
      next: games.find((game) => !game.isPlayed) || null,
      stats: describeTeamStats(league.teamStats[abbr]?.[seasonType], played, averageDreb),
      ranks: {},
    };
  });
  addRanks(rows);

  for (const { name } of NBA_CONFERENCES) {
    const teams = rows
      .filter((row) => row.conference === name)
      .sort(
        (a, b) =>
          b.record.pct - a.record.pct ||
          b.record.wins - a.record.wins ||
          (b.stats?.diff ?? 0) - (a.stats?.diff ?? 0) ||
          a.name.localeCompare(b.name),
      );
    const leader = teams[0].record;
    teams.forEach((row, index) => {
      row.place = index + 1;
      row.gamesBack = (leader.wins - row.record.wins + (row.record.losses - leader.losses)) / 2;
    });
  }
  return { seasonType, rows };
}

/**
 * A team's games still to be played, given all of its games in order: how each opponent has
 * been doing (`foe`), the days off before it, and the results against them so far.
 */
export function describeUpcoming(games, standings) {
  const foes = new Map((standings?.rows || []).map((row) => [row.abbr, row]));
  return games
    .map((game, index) => ({
      ...game,
      foe: foes.get(game.opponent),
      rest: getRestDays(game.date, games[index - 1]?.date),
      meetings: games.filter(
        (other) => other.result && other.opponent === game.opponent && !isCupFinal(other),
      ),
    }))
    .filter((game) => !game.result);
}

export function formatOrdinal(number) {
  const tens = number % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th';
  return `${number}${suffix}`;
}
