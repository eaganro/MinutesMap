import {
  getGameTotalSeconds,
  getPeriodDurationSeconds,
  getPeriodStartSeconds,
  getSecondsElapsed,
} from '../../helpers/playTimeline';
import { initialedPlayerName } from '../../helpers/playerNames';
import { normalizeBox, averageBoxes } from './box';

const REGULATION_SECONDS = getGameTotalSeconds(4);

/** On-court stretches in seconds from tip-off; stints that meet are joined. */
export function toIntervals(segments) {
  const sorted = (segments || [])
    .map((segment) => {
      const period = segment?.quarter ?? segment?.period;
      return {
        start: getSecondsElapsed(period, segment?.start),
        end: getSecondsElapsed(period, segment?.end),
      };
    })
    .filter(({ start, end }) => Number.isFinite(start) && end > start)
    .sort((a, b) => a.start - b.start);
  const joined = [];
  for (const { start, end } of sorted) {
    const last = joined.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else joined.push({ start, end });
  }
  return joined;
}

/**
 * The share of games a player was on court at every moment: exact steps, changing only
 * where they checked in or out in one of the games. `games` holds each game's intervals.
 */
export function buildShareSteps(games, totalSeconds = REGULATION_SECONDS) {
  const changes = new Map();
  for (const intervals of games) {
    for (const { start, end } of intervals) {
      if (start >= totalSeconds) continue;
      const stop = Math.min(end, totalSeconds);
      changes.set(start, (changes.get(start) || 0) + 1);
      changes.set(stop, (changes.get(stop) || 0) - 1);
    }
  }
  const steps = [{ at: 0, count: 0 }];
  let count = 0;
  for (const at of [...changes.keys()].sort((a, b) => a - b)) {
    const change = changes.get(at);
    if (!change) continue;
    count += change;
    if (at === 0) steps[0].count = count;
    else steps.push({ at, count });
  }
  return steps;
}

/** How many games' stints cover a moment. */
export function getCountAt(steps, seconds) {
  let count = 0;
  for (const step of steps) {
    if (step.at > seconds) break;
    count = step.count;
  }
  return count;
}

/** "Q2 7:30" for a moment in seconds from tip-off. */
export function formatGameMoment(elapsed) {
  let period = 1;
  while (elapsed >= getPeriodStartSeconds(period) + getPeriodDurationSeconds(period)) period += 1;
  const left = getPeriodDurationSeconds(period) - (elapsed - getPeriodStartSeconds(period));
  const label = period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`;
  return `${label} ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
}

const fullName = (player) => [player?.first, player?.last].filter(Boolean).join(' ').trim();

/** The chart data's key for a player: their full name, or "J. Williams" for shared names. */
export function findPlayerKey(map, player) {
  if (!map) return null;
  const wanted = fullName(player);
  if (map[wanted]) return wanted;
  const lower = wanted.toLowerCase();
  const initialed = initialedPlayerName(wanted).toLowerCase();
  return (
    Object.keys(map).find((key) => key.toLowerCase() === lower) ||
    Object.keys(map).find((key) => key.toLowerCase() === initialed) ||
    null
  );
}

/** Which side of a game a team is on, or null. */
export function getTeamSide(gamepack, abbr) {
  const teams = gamepack?.box?.teams;
  return (
    ['away', 'home'].find((side) => String(teams?.[side]?.abbr || '').toUpperCase() === abbr) ||
    null
  );
}

/** Who played for a team in a game, from the game's own data: {id, name, box, intervals}. */
export function readGameLines(gamepack, abbr) {
  const side = getTeamSide(gamepack, abbr);
  const segments = side && gamepack.flow?.segments?.[side];
  if (!segments) return null;
  return (gamepack.box.teams[side].players || [])
    .map((player) => ({
      id: player.id,
      name: fullName(player),
      box: normalizeBox(player.stats),
      intervals: toIntervals(segments[findPlayerKey(segments, player)]),
    }))
    .filter(({ box }) => box.seconds > 0);
}

/**
 * The same from the game's row in the team's season file, where `stints` lists when each
 * player checked in and out. Null for a row written before the file had them.
 */
export function readSeasonLines(row) {
  const players = (row?.players || []).filter((player) => player.stints);
  if (!players.length) return null;
  return players.map(({ playerId, name, box, stints }) => ({
    id: playerId,
    name,
    box: normalizeBox(box),
    intervals: Array.from({ length: stints.length / 2 }, (_, index) => ({
      start: stints[index * 2],
      end: stints[index * 2 + 1],
    })),
  }));
}

/**
 * A team's rotation over some games, given each one's lines: for each player who got on
 * the floor, when they play and their averages, with the heaviest minutes first.
 */
export function buildTeamRotation(games) {
  const players = new Map();
  for (const lines of games) {
    for (const { id, name, box, intervals } of lines) {
      const entry = players.get(id) || { id, name, intervals: [], boxes: [], starts: 0 };
      entry.intervals.push(intervals);
      entry.boxes.push(box);
      if (intervals[0]?.start === 0) entry.starts += 1;
      players.set(id, entry);
    }
  }
  return {
    games: games.length,
    players: [...players.values()]
      .map(({ intervals, boxes, ...player }) => ({
        ...player,
        gamesPlayed: boxes.length,
        averages: averageBoxes(boxes),
        steps: buildShareSteps(intervals),
      }))
      .sort(
        (a, b) =>
          b.averages.seconds * b.gamesPlayed - a.averages.seconds * a.gamesPlayed ||
          a.name.localeCompare(b.name),
      ),
  };
}
