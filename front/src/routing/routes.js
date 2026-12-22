import { normalizeTeamAbbr } from '../domain/game-selection/teamSchedule';

const SEASON_RE = /^\d{4}-\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PLAYER_RE = /^(\d+)(?:-[a-z0-9-]*)?$/i;

const GAME_ROUTE = Object.freeze({ name: 'game' });
const NOT_FOUND_ROUTE = Object.freeze({ name: 'not-found' });

export function isSeasonLabel(value) {
  if (!SEASON_RE.test(value || '')) return false;
  const start = Number(value.slice(0, 4));
  return Number(value.slice(5)) === (start + 1) % 100;
}

/**
 * Which page a path shows. Everything outside /teams and /players belongs to the game page,
 * which reads its own URLs (see useQueryParams): games, and a day's top performances.
 */
export function parseRoute(pathname) {
  const segments = String(pathname || '')
    .split('/')
    .filter(Boolean);
  const [section, first, second, ...rest] = segments;
  if (!['teams', 'players', 'days'].includes(section)) return GAME_ROUTE;
  if (rest.length) return NOT_FOUND_ROUTE;

  if (section === 'days') {
    if (!first) return { name: 'day', date: null };
    return DATE_RE.test(first) && !second ? { name: 'day', date: first } : NOT_FOUND_ROUTE;
  }

  const listName = section === 'teams' ? 'teams' : 'players';
  if (!first) return { name: listName, season: null };
  if (isSeasonLabel(first)) {
    return second ? NOT_FOUND_ROUTE : { name: listName, season: first };
  }
  if (second && !isSeasonLabel(second)) return NOT_FOUND_ROUTE;
  const season = second || null;

  if (section === 'teams') {
    const team = normalizeTeamAbbr(first);
    return team ? { name: 'team', team, season } : NOT_FOUND_ROUTE;
  }
  const player = PLAYER_RE.exec(first);
  return player && Number(player[1]) > 0
    ? { name: 'player', playerId: Number(player[1]), season }
    : NOT_FOUND_ROUTE;
}

const withSeason = (path, season) => (season ? `${path}/${season}` : path);

// "Nikola Jokić" → "nikola-jokic".
const slugify = (name) =>
  String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const getTeamsPath = (season = null) => withSeason('/teams', season);
export const getPlayersPath = (season = null) => withSeason('/players', season);
export const getDayPath = (date = null) => (date ? `/days/${date}` : '/days');

/** A team's page (`/teams/PHI`), or null without a tricode. */
export function getTeamPath(abbr, season = null) {
  const code = (abbr || '').toString().trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? withSeason(`/teams/${code}`, season) : null;
}

/** A player's page from their NBA person id (`/players/1630178-tyrese-maxey`), or null. */
export function getPlayerPath(id, name = '', season = null) {
  const personId = Number(id);
  if (!Number.isInteger(personId) || personId <= 0) return null;
  const slug = slugify(name);
  return withSeason(`/players/${personId}${slug ? `-${slug}` : ''}`, season);
}

/**
 * A game's page. With a player's name it opens on them, the way a shared link does:
 * highlighted on the chart, or in their own view on phones.
 */
export function getGamePath(gameId, { playerName = null, team = null } = {}) {
  const params = new URLSearchParams();
  if (team) params.set('team', team);
  if (playerName) {
    params.set('player', playerName);
    params.set('focus', playerName);
  }
  const query = params.toString();
  return `/${encodeURIComponent(gameId)}${query ? `?${query}` : ''}`;
}

/** Whether the game page shows this path: a game, or a day's top performances. */
export const isGamePage = (pathname) => ['game', 'day'].includes(parseRoute(pathname).name);
