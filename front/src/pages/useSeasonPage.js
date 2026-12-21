import { useEffect } from 'react';
import { usePageMeta } from '../components/hooks/ui/usePageMeta';
import { trackPostHogPageView } from '../helpers/analytics';
import { loadDaySchedule } from '../data/seasonData';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { getNbaTodayString } from '../domain/game-selection/time';
import { parseGameStatus } from '../domain/game-selection/status';

const LIVE_POLL_MS = 30_000;

/** A season page's title and description, and its page view once the title is known. */
export function useSeasonPage(meta) {
  usePageMeta(meta);
  const url = meta?.url;
  useEffect(() => {
    if (url) trackPostHogPageView();
  }, [url]);
}

/** Today's games (or another day's), read again every half minute while any is on. */
export function useDayGames(date = getNbaTodayString(), { isEnabled = true } = {}) {
  const key = isEnabled ? `schedule/${date}` : null;
  const isToday = date === getNbaTodayString();
  const { data, status, retry } = useAsyncData(
    key,
    () => loadDaySchedule(date, { freshMs: isToday ? 0 : undefined }),
    { pollMs: isToday ? LIVE_POLL_MS : null },
  );
  const games = data || [];
  return {
    games,
    status,
    retry,
    hasLive: games.some((game) => parseGameStatus(game.status).isLive),
  };
}
