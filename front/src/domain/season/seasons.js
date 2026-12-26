import { deriveSeasonLabel } from '../game-selection/teamSchedule';
import { getNbaTodayString } from '../game-selection/time';

// The oldest season with a file for every team and player. Lower it if more are backfilled.
export const EARLIEST_SEASON = '2025-26';

export const getCurrentSeason = (now = new Date()) => deriveSeasonLabel(getNbaTodayString(now));

/** Seasons with data, newest first. */
export function getKnownSeasons(now = new Date()) {
  const first = Number(EARLIEST_SEASON.slice(0, 4));
  const last = Number(getCurrentSeason(now).slice(0, 4));
  return Array.from({ length: Math.max(0, last - first) + 1 }, (_, index) => {
    const year = last - index;
    return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  });
}

const TYPE_GROUPS = {
  regular: 'regular',
  cup: 'regular',
  playoffs: 'playoffs',
  play_in: 'playoffs',
};

/** regular (with the NBA Cup final), playoffs (with the play-in) or other (preseason and exhibitions). */
export const getSeasonTypeGroup = (seasonType) => TYPE_GROUPS[seasonType || 'regular'] || 'other';

export const SEASON_TYPE_LABELS = {
  regular: 'Regular season',
  playoffs: 'Playoffs',
  other: 'Preseason',
};
