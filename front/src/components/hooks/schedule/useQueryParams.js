import { useCallback } from 'react';
import { parseGameSlug } from '../../../domain/game-selection/status';
import { normalizeTeamAbbr } from '../../../domain/game-selection/teamSchedule';
import { pushEntry } from '../../../routing/router';
import { getDayPath, isGamePage } from '../../../routing/routes';

const DATE_PATH_RE = /^\d{4}-\d{2}-\d{2}$/;

function parsePathParams(pathname) {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return { date: null, gameId: null };
  }

  const segments = trimmed.split('/').filter(Boolean);
  // A day's top performances (see routing/routes.js).
  if (segments[0] === 'days') {
    return { date: segments[1] || null, gameId: null, isDayView: true };
  }
  if (segments.length === 1) {
    const slugParams = parseGameSlug(segments[0]);
    if (slugParams) {
      return slugParams;
    }
    if (DATE_PATH_RE.test(segments[0])) {
      return { date: segments[0], gameId: null };
    }
    return { date: null, gameId: null };
  }

  const [dateSegment, gameSegment] = segments;
  const slugParams = parseGameSlug(gameSegment) || parseGameSlug(dateSegment);
  if (slugParams) {
    return slugParams;
  }
  if (DATE_PATH_RE.test(dateSegment)) {
    return { date: dateSegment, gameId: null };
  }

  return { date: null, gameId: null };
}

/**
 * Hook for managing URL query parameters
 */
export function useQueryParams() {
  /**
   * Get initial params from the URL (path preferred, query fallback)
   */
  const getInitialParams = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const team = normalizeTeamAbbr(params.get('team'));
    const pathParams = parsePathParams(window.location.pathname);
    if (pathParams.isDayView) {
      return { ...pathParams, team: null };
    }
    if (pathParams.date) {
      return { ...pathParams, team };
    }

    const rawGameId = params.get('gameid');
    const slugParams = parseGameSlug(rawGameId);
    return {
      date: slugParams?.date ?? params.get('date'),
      gameId: slugParams?.gameId ?? null,
      team,
    };
  }, []);

  /**
   * Update the URL without page reload (path preferred, query preserved)
   */
  const updateQueryParams = useCallback((newDate, newGameId, options = {}) => {
    // Another page's address (see ViewSwitch: this one can still be on screen).
    if (!isGamePage(window.location.pathname)) return;
    const params = new URLSearchParams(window.location.search);
    params.delete('date');
    params.delete('gameid');
    if ('team' in options) {
      if (options.team) {
        params.set('team', options.team);
      } else {
        params.delete('team');
      }
    }

    const gamePath = newGameId ? `/${encodeURIComponent(newGameId)}` : '/';
    const pathname = options.isDayView ? getDayPath(newDate) : gamePath;
    const query = params.toString();
    const newUrl = `${pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (newUrl === currentUrl) {
      return;
    }

    if (options.mode === 'push') {
      pushEntry(newUrl);
    } else {
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  return { getInitialParams, updateQueryParams };
}
