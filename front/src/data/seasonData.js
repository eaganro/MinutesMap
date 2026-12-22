import { PREFIX } from '../environment';
import { NBA_TEAM_ABBRS } from '../domain/game-selection/teamSchedule';
import { classifyFetchResult, fetchJson } from './apiClient';
import {
  buildLeagueIndex,
  isCompleteLeagueIndex,
  readLeagueIndex,
} from '../domain/season/leagueIndex';

// Season files are read again after this long, so a page left open picks up new results.
const FRESH_MS = 60_000;
const cache = new Map();

/** Loads JSON from the data site: null when there is no such file, an error otherwise. */
async function load(path) {
  const result = await fetchJson(`${PREFIX}${path}`);
  const outcome = classifyFetchResult(result);
  if (outcome === 'success') return result.data;
  if (outcome === 'not-available') return null;
  throw result.error || new Error(`Request failed (${result.status}): ${path}`);
}

function remember(key, loader, freshMs = FRESH_MS) {
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < freshMs) return saved.promise;
  const promise = loader();
  cache.set(key, { promise, at: Date.now() });
  // A failed request is tried again next time.
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  return promise;
}

const loadJson = (path, freshMs) => remember(path, () => load(path), freshMs);

export const loadTeamSeason = (abbr, season) =>
  loadJson(`/data/pages/teams/${abbr}/${season}.json.gz`);

export const loadPlayerSeason = (id, season) =>
  loadJson(`/data/pages/players/${id}/${season}.json.gz`);

/** A finished game's data; it no longer changes, so it is kept for the visit. */
export const loadFinishedGame = (gameId) => loadJson(`/data/gamepack/${gameId}.json.gz`, Infinity);

/** A game in progress. Never kept, or its last live data would pass for the final. */
export const loadLiveGame = (gameId) => load(`/data/gamepack/${gameId}.json.gz`);

export const loadDaySchedule = async (date, { freshMs = FRESH_MS } = {}) =>
  (await loadJson(`/schedule/${date}.json.gz`, freshMs)) || [];

async function fetchLeague(season) {
  // Any trouble with the index falls through to the team files it is made from.
  const index = await load(`/data/pages/league/${season}.json.gz`).catch(() => null);
  if (isCompleteLeagueIndex(index)) return readLeagueIndex(index);
  const artifacts = await Promise.all(NBA_TEAM_ABBRS.map((abbr) => loadTeamSeason(abbr, season)));
  const built = buildLeagueIndex(season, artifacts.filter(Boolean));
  return Object.keys(built.teams).length ? readLeagueIndex(built) : null;
}

/** Every team's and player's season in short form, or null for a season without data. */
export const loadLeague = (season) => remember(`league/${season}`, () => fetchLeague(season));

export const clearSeasonDataForTests = () => cache.clear();
