import { initialedPlayerName } from '../../helpers/playerNames';

export const getFullName = (player) =>
  [player?.first, player?.last].filter(Boolean).join(' ').trim();

const lowerCase = (value) => String(value || '').toLowerCase();

/**
 * The chart data's key for a player in the box score. Usually their full name, but
 * "J. Williams" in games saved before February 2026, where the feed has just "Hansen" for
 * Yang Hansen.
 */
export function findPlayerKey(map, player) {
  if (!map) return null;
  const fullName = getFullName(player);
  if (!fullName) return null;
  if (map[fullName]) return fullName;
  const keys = Object.keys(map);
  // From the two parts, as a first name can be two words: Yanic Konan Niederhäuser.
  const initialed = player.first && player.last ? `${player.first.charAt(0)}. ${player.last}` : '';
  for (const name of [fullName, initialed, player.last]) {
    const wanted = lowerCase(name);
    const key = wanted && keys.find((candidate) => lowerCase(candidate) === wanted);
    if (key) return key;
  }
  return null;
}

/** Whether a name from a link means this player; links from older games have "J. Williams". */
export function isPlayerNamed(fullName, name) {
  const wanted = lowerCase(name);
  return [fullName, initialedPlayerName(fullName)].some((form) => lowerCase(form) === wanted);
}

const hasPlayed = (player) => /[1-9]/.test(String(player?.stats?.min ?? ''));

function getRenames(maps, players) {
  const owners = new Map();
  for (const player of players || []) {
    for (const key of new Set(maps.map((map) => findPlayerKey(map, player)))) {
      if (key) owners.set(key, [...(owners.get(key) || []), player]);
    }
  }
  const renames = new Map();
  for (const [key, claimed] of owners) {
    // Of two players a short name could mean, it is the one who played.
    const played = claimed.filter(hasPlayed);
    const [owner, other] = played.length ? played : claimed;
    if (!other && getFullName(owner) !== key) renames.set(key, getFullName(owner));
  }
  return renames;
}

/** A game's chart data with its players under their full names, in the same order. */
export function withFullNames(flow, box) {
  if (!flow || !box?.teams) return flow;
  const next = { ...flow, players: { ...flow.players }, segments: { ...flow.segments } };
  let isChanged = false;
  for (const side of ['away', 'home']) {
    const parts = ['players', 'segments'].filter((part) => flow[part]?.[side]);
    const renames = getRenames(
      parts.map((part) => flow[part][side]),
      box.teams[side]?.players,
    );
    if (!renames.size) continue;
    isChanged = true;
    for (const part of parts) {
      next[part][side] = Object.fromEntries(
        Object.entries(flow[part][side]).map(([key, value]) => [renames.get(key) || key, value]),
      );
    }
  }
  return isChanged ? next : flow;
}
