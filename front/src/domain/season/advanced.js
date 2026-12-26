// Advanced stats worked out from the league index's season totals.
//
// BPM follows Basketball-Reference's published BPM 2.0 formula, which is where the numbers
// below come from: https://www.basketball-reference.com/about/bpm2.html. Theirs also uses
// listed positions and game-by-game adjustments the index has no data for, so ours lands
// within a few tenths of it rather than on it.

import { countPossessions, countTurnovers, getAverageDreb } from './possessions';

/** Shown on mouse-over of the stats marked with a star. */
export const ESTIMATE_NOTE =
  'Our estimate from the published BPM 2.0 formula. It can differ from Basketball-Reference by a few tenths.';

const REPLACEMENT_LEVEL = -2;
const SEASON_GAMES = 82;

// Weights per 100 possessions. A pair runs from point guard (1) to center (5) or, for shots,
// from a creator (1) to a finisher (5).
const BPM = {
  points: 0.86,
  tpm: 0.389,
  ast: [0.58, 1.034],
  to: -0.964,
  oreb: [0.613, 0.181],
  dreb: [0.116, 0.181],
  stl: [1.369, 1.008],
  blk: [1.327, 0.703],
  pf: -0.367,
  fga: [-0.56, -0.78],
  fta: [-0.246, -0.343],
  guard: -0.818,
  creator: -2.774,
};
const OFFENSIVE_BPM = {
  points: 0.605,
  tpm: 0.477,
  ast: 0.476,
  to: [-0.579, -0.882],
  oreb: [0.606, 0.422],
  dreb: [-0.112, 0.103],
  stl: [0.177, 0.294],
  blk: [0.725, 0.097],
  pf: -0.439,
  fga: [-0.33, -0.472],
  fta: [-0.145, -0.208],
  guard: -1.698,
  creator: -0.86,
};
const BY_POSITION = ['tpm', 'ast', 'to', 'oreb', 'dreb', 'stl', 'blk', 'pf'];
const BY_ROLE = ['fga', 'fta'];
const SHOOTING_STATS = ['pts', 'fgm', 'fga', 'tpm', 'fta', 'to'];

const sumOf = (items, read) => items.reduce((sum, item) => sum + read(item), 0);
const ratio = (a, b) => (b ? a / b : 0);
const percent = (a, b) => (b > 0 ? (100 * a) / b : null);
const getShots = (stats) => stats.fga + 0.44 * stats.fta;
const withDreb = (stats) => ({ ...stats, dreb: stats.reb - stats.oreb });

const weigh = (weight, place) =>
  Array.isArray(weight) ? weight[0] + ((weight[1] - weight[0]) * (place - 1)) / 4 : weight;

const getTrueShooting = (stats) => percent(stats.pts / 2, getShots(stats));
const getEffectiveShooting = (stats) => percent(stats.fgm + 0.5 * stats.tpm, stats.fga);

/** Places from 1 to 5, moved up or down together until the team's average is 3. */
function centerPlaces(players, guesses) {
  let shift = 0;
  const place = () => guesses.map((guess) => Math.min(5, Math.max(1, guess + shift)));
  const total = sumOf(players, (player) => player.share);
  for (let round = 0; round < 50; round += 1) {
    const places = place();
    shift += 3 - players.reduce((sum, { share }, i) => sum + places[i] * share, 0) / total;
  }
  return place();
}

/** Each team's possessions, and how far above average it is per 100 of them. */
function readTeams(league, seasonType) {
  const teams = new Map();
  for (const [abbr, types] of Object.entries(league.teamStats)) {
    const stats = types[seasonType];
    if (stats?.games && stats.seconds && getShots(stats)) {
      teams.set(abbr, {
        stats: withDreb(stats),
        games: stats.games,
        results: [],
        foes: [],
        players: [],
      });
    }
  }
  for (const game of league.games) {
    if (!game.isPlayed || game.seasonType !== seasonType) continue;
    const margin = game.homeScore - game.awayScore;
    teams.get(game.home)?.results.push({ foe: teams.get(game.away), margin });
    teams.get(game.away)?.results.push({ foe: teams.get(game.home), margin: -margin });
  }
  const all = [...teams.values()];
  for (const team of all) {
    const meetings = new Map();
    for (const { foe } of team.results) meetings.set(foe, (meetings.get(foe) || 0) + 1);
    team.foes = [...meetings].filter(([foe]) => foe);
  }
  const averageDreb = getAverageDreb(all.map((team) => team.stats));
  for (const team of all) {
    const { stats } = team;
    team.turnovers = countTurnovers(stats);
    team.possessions = countPossessions(stats, averageDreb);
    team.pace = team.possessions / stats.seconds;
    team.margin = ratio(
      sumOf(team.results, (result) => result.margin),
      team.results.length,
    );
    team.strength = team.margin;
  }
  // A team is as good as its margin plus its opponents, who are as good as theirs.
  for (let round = 0; round < 100; round += 1) {
    const next = all.map(
      (team) =>
        team.margin +
        ratio(
          sumOf(team.foes, ([foe, times]) => foe.strength * times),
          team.results.length,
        ),
    );
    const change = Math.max(...all.map((team, i) => Math.abs(next[i] - team.strength)));
    all.forEach((team, i) => {
      team.strength = (team.strength + next[i]) / 2;
    });
    if (change < 1e-6) break;
  }
  const leagueRating =
    100 *
    ratio(
      sumOf(all, (team) => team.stats.pts),
      sumOf(all, (team) => team.possessions),
    );
  for (const team of all) {
    const per100 = (100 * team.games) / team.possessions;
    const schedule = (team.strength - team.margin) * per100;
    // Teams ease off when ahead, by about 0.35 points per 100 possessions for each point of
    // the lead, half of it theirs. The average lead is about half the final margin.
    const easing = (0.35 / 2) * (team.margin / 2);
    team.rating = team.margin * per100 + schedule + easing;
    team.offensiveRating =
      (100 * team.stats.pts) / team.possessions - leagueRating + (schedule + easing) / 2;
  }
  return teams;
}

/** Adds each player's share of the team's minutes, position and role. */
function placePlayers({ stats, players }) {
  const threshold = stats.pts / getShots(stats) - 0.33;
  const getScoring = (line) => line.pts - threshold * getShots(line);
  const teamScoring = sumOf(players, (player) => getScoring(player.stats));
  for (const player of players) player.share = (5 * player.stats.seconds) / stats.seconds;

  const partOf = (player, key) => ratio(player.stats[key], stats[key]) / player.share;
  // Few minutes say little, so everyone starts with 50 as an average player.
  const steady = (guess, start, player) => {
    const minutes = player.stats.seconds / 60;
    return (guess * minutes + start * 50) / (minutes + 50);
  };
  const positions = centerPlaces(
    players,
    players.map((player) =>
      steady(
        2.13 +
          8.668 * partOf(player, 'reb') +
          0.992 * partOf(player, 'pf') -
          3.536 * partOf(player, 'ast') -
          2.486 * partOf(player, 'stl') +
          1.667 * partOf(player, 'blk'),
        3,
        player,
      ),
    ),
  );
  const roles = centerPlaces(
    players,
    players.map((player) =>
      steady(
        6 -
          6.642 * partOf(player, 'ast') -
          (8.544 * ratio(getScoring(player.stats), teamScoring)) / player.share,
        4,
        player,
      ),
    ),
  );
  players.forEach((player, i) => {
    player.position = positions[i];
    player.role = roles[i];
  });
}

/** Every player's value by one set of weights, raised or lowered to add up to the team's. */
function rate({ stats, possessions, players }, weights, teamRating) {
  const teamShooting = stats.pts / getShots(stats);
  const raw = players.map(({ stats: line, share, position, role }) => {
    const per100 = 100 / (possessions * share);
    // Points as if each team shot equally well.
    const points = line.pts + (1 - teamShooting) * getShots(line);
    return (
      per100 *
        (weights.points * points +
          sumOf(BY_POSITION, (key) => weigh(weights[key], position) * line[key]) +
          sumOf(BY_ROLE, (key) => weigh(weights[key], role) * line[key])) +
      (Math.max(0, 3 - position) / 2) * weights.guard +
      ((3 - role) / 2) * weights.creator
    );
  });
  const total = players.reduce((sum, { share }, i) => sum + raw[i] * share, 0);
  const shift = (teamRating - total) / sumOf(players, (player) => player.share);
  return raw.map((value) => value + shift);
}

/** John Hollinger's player efficiency rating, before it is scaled to a league average of 15. */
function buildEfficiency(teams) {
  const all = [...teams.values()];
  const sum = (key) => sumOf(all, (team) => team.stats[key]);
  const [fgm, ftm, reb, oreb, pf] = ['fgm', 'ftm', 'reb', 'oreb', 'pf'].map(sum);
  const turnovers = sumOf(all, (team) => team.turnovers);
  const factor = 2 / 3 - (0.5 * ratio(sum('ast'), fgm)) / (2 * ratio(fgm, ftm) || 1);
  const possession = ratio(sum('pts'), sum('fga') - oreb + turnovers + 0.44 * sum('fta'));
  const dreb = ratio(reb - oreb, reb);
  const foul = ratio(ftm, pf) - 0.44 * ratio(sum('fta'), pf) * possession;
  const pace = sumOf(all, (team) => team.possessions) / sumOf(all, (team) => team.stats.seconds);
  return (line, team) => {
    const assisted = ratio(team.stats.ast, team.stats.fgm);
    const value =
      line.tpm +
      (2 / 3) * line.ast +
      (2 - factor * assisted) * line.fgm +
      line.ftm * 0.5 * (2 - assisted / 3) -
      possession * line.to -
      possession * dreb * (line.fga - line.fgm) -
      possession * 0.44 * (0.44 + 0.56 * dreb) * (line.fta - line.ftm) +
      possession * (1 - dreb) * line.dreb +
      possession * dreb * line.oreb +
      possession * line.stl +
      possession * dreb * line.blk -
      line.pf * foul;
    return (value / line.seconds) * (pace / team.pace);
  };
}

/**
 * Advanced stats by player id: {bpm, obpm, dbpm, vorp, per, ts, efg, usg, astPct, toPct}. A
 * traded player's are worked out with each team and averaged by minutes; `onlyTeam` keeps to
 * their time with that one.
 */
export function buildAdvancedStats(league, seasonType, onlyTeam = null) {
  const teams = readTeams(league, seasonType);
  const players = (league.players[seasonType] || []).filter((player) => player.total.seconds > 0);
  for (const { id, parts } of players) {
    for (const part of parts) {
      if (part.total.seconds > 0) {
        teams.get(part.team)?.players.push({ id, stats: withDreb(part.total) });
      }
    }
  }

  const getEfficiency = buildEfficiency(teams);
  const partsById = new Map();
  for (const [abbr, team] of teams) {
    if (!team.players.length) continue;
    placePlayers(team);
    const bpm = rate(team, BPM, team.rating);
    const obpm = rate(team, OFFENSIVE_BPM, team.offensiveRating);
    const teamUses = getShots(team.stats) + team.turnovers;
    team.players.forEach(({ id, stats, share }, i) => {
      const parts = partsById.get(id) || [];
      partsById.set(id, parts);
      parts.push({
        team: abbr,
        stats,
        seconds: stats.seconds,
        bpm: bpm[i],
        obpm: obpm[i],
        vorp: ((bpm[i] - REPLACEMENT_LEVEL) * share * team.games) / SEASON_GAMES,
        efficiency: getEfficiency(stats, team),
        usg: percent(getShots(stats) + stats.to, share * teamUses),
        astPct: percent(stats.ast, share * team.stats.fgm - stats.fgm) ?? 0,
      });
    });
  }

  const allParts = [...partsById.values()].flat();
  const average = (parts, key) =>
    ratio(
      sumOf(parts, (part) => part[key] * part.seconds),
      sumOf(parts, (part) => part.seconds),
    );
  const leagueEfficiency = average(allParts, 'efficiency');
  const summarize = (parts) => {
    const [bpm, obpm] = [average(parts, 'bpm'), average(parts, 'obpm')];
    const total = Object.fromEntries(
      SHOOTING_STATS.map((key) => [key, sumOf(parts, (part) => part.stats[key])]),
    );
    return {
      bpm,
      obpm,
      dbpm: bpm - obpm,
      vorp: sumOf(parts, (part) => part.vorp),
      per: 15 * ratio(average(parts, 'efficiency'), leagueEfficiency),
      ts: getTrueShooting(total),
      efg: getEffectiveShooting(total),
      usg: average(parts, 'usg'),
      astPct: average(parts, 'astPct'),
      toPct: percent(total.to, getShots(total) + total.to),
    };
  };
  const summaries = new Map();
  for (const [id, parts] of partsById) {
    const shown = onlyTeam ? parts.filter(({ team }) => team === onlyTeam) : parts;
    if (shown.length) summaries.set(id, summarize(shown));
  }
  return summaries;
}
