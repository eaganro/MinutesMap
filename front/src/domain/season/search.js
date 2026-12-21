import { NBA_TEAM_ABBRS, NBA_TEAM_NAMES } from '../game-selection/teamSchedule';
import { getPlayerPath, getTeamPath } from '../../routing/routes';

const MAX_RESULTS = 8;

// Lowercase without accents, so "doncic" finds Dončić.
export const normalizeSearch = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

// What people call teams besides their names.
const TEAM_NICKNAMES = {
  CLE: 'Cavs',
  DAL: 'Mavs',
  GSW: 'Dubs',
  LAC: 'LA',
  MEM: 'Grizz',
  MIN: 'Wolves T-Wolves',
  NOP: 'Pels',
  PHI: 'Sixers',
  PHX: 'PHO',
  POR: 'Blazers',
  WAS: 'Wiz',
};

const TEAMS = NBA_TEAM_ABBRS.map((abbr) => ({
  key: `team-${abbr}`,
  href: getTeamPath(abbr),
  label: NBA_TEAM_NAMES[abbr],
  team: abbr,
  hint: abbr,
  text: normalizeSearch(`${NBA_TEAM_NAMES[abbr]} ${abbr} ${TEAM_NICKNAMES[abbr] || ''}`),
  weight: Infinity,
}));

/**
 * Everyone who played in a season, in any part of it, as search entries. Entries from an
 * earlier season name it and open that season's page.
 */
export function toPlayerEntries(league, earlierSeason = null) {
  const { regular = [], ...otherTypes } = league?.players || {};
  const entries = new Map();
  for (const player of [regular, ...Object.values(otherTypes)].flat()) {
    if (entries.has(player.id)) continue;
    entries.set(player.id, {
      key: `player-${player.id}`,
      href: getPlayerPath(player.id, player.name, earlierSeason),
      label: player.name,
      team: player.team,
      hint: earlierSeason ? `${player.team} ${earlierSeason}` : player.team,
      text: normalizeSearch(player.name),
      weight: player.total.seconds,
    });
  }
  return [...entries.values()];
}

/** Adds an earlier season's players who aren't in the newer list. */
export function addEarlierPlayers(entries, earlierEntries) {
  const known = new Set(entries.map(({ key }) => key));
  return [...entries, ...earlierEntries.filter(({ key }) => !known.has(key))];
}

// 0: the name starts with it, 1: a word in the name does, 2: it is somewhere inside.
function rankMatch(text, query) {
  if (text.startsWith(query)) return 0;
  return text.split(/[\s-]+/).some((word) => word.startsWith(query)) ? 1 : 2;
}

/** The best matches: by where the text matches, then teams, then by minutes played. */
export function searchSite(query, playerEntries = []) {
  const wanted = normalizeSearch(query);
  if (!wanted) return [];
  return [...TEAMS, ...playerEntries]
    .filter(({ text }) => text.includes(wanted))
    .map((entry) => ({ entry, rank: Math.min(rankMatch(entry.text, wanted), 2) }))
    .sort(
      (a, b) =>
        Number(a.rank === 2) - Number(b.rank === 2) ||
        (a.entry.weight === b.entry.weight ? 0 : b.entry.weight - a.entry.weight) ||
        a.entry.label.localeCompare(b.entry.label),
    )
    .slice(0, MAX_RESULTS)
    .map(({ entry }) => entry);
}

/** Whether a search is specific enough, and still finds nothing, to look further back. */
export const needsEarlierPlayers = (query, playerEntries) =>
  normalizeSearch(query).length >= 3 && !searchSite(query, playerEntries).length;
