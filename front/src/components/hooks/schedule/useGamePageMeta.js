import { parseGameSlug } from '../../../domain/game-selection/status';
import { NBA_TEAM_NAMES } from '../../../domain/game-selection/teamSchedule';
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

/** The selected game's own title, description and canonical link. */
export function useGamePageMeta(gameId) {
  usePageMeta(describeGamePage(gameId));
}
