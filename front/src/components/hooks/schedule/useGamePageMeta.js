import { useEffect } from 'react';
import { parseGameSlug } from '../../../domain/game-selection/status';
import { NBA_TEAM_NAMES } from '../../../domain/game-selection/teamSchedule';
import { trackPostHogPageView } from '../../../helpers/analytics';
import { getDayPath } from '../../../routing/routes';
import { SITE_URL, usePageMeta } from '../ui/usePageMeta';

const teamName = (abbr) => NBA_TEAM_NAMES[abbr.toUpperCase()] || abbr.toUpperCase();

const formatDate = (date, month) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    month,
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * The title, description and canonical URL of a game's page, from its slug
 * (`2026-11-18-bos-phi` is BOS at PHI), so they are known before its data loads.
 */
export function describeGamePage(gameId) {
  const parsed = parseGameSlug(gameId);
  if (!parsed) return null;
  const [away, home] = parsed.gameId.slice(11).split('-');
  const matchup = `${teamName(away)} at ${teamName(home)}`;
  return {
    title: `${matchup}, ${formatDate(parsed.date, 'short')} | MinutesMap`,
    description: `Minute-by-minute map of ${matchup} on ${formatDate(parsed.date, 'long')}: play-by-play, rotations, lineups and the box score.`,
    url: `${SITE_URL}/${parsed.gameId}`,
  };
}

/** The same for a day's top performances. */
export function describeDayPage(date) {
  const day = formatDate(date, 'long');
  return {
    title: `Top NBA performances, ${formatDate(date, 'short')} | MinutesMap`,
    description: `The best individual games of ${day}, ranked and mapped minute by minute.`,
    url: `${SITE_URL}${getDayPath(date)}`,
  };
}

/** The title, description and canonical link of the selected game, or of the day shown. */
export function useGamePageMeta(gameId, dayDate = null) {
  usePageMeta(dayDate ? describeDayPage(dayDate) : describeGamePage(gameId));
  // Games count their own page views (see useAnalyticsSignals).
  useEffect(() => {
    if (dayDate) trackPostHogPageView({ date: dayDate });
  }, [dayDate]);
}
