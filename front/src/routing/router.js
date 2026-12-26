import { useMemo, useState, useSyncExternalStore } from 'react';
import { isGamePage, parseRoute } from './routes';

const SCROLL_KEY = 'mmScrollY';

// Every game and day URL counts as one place: the game page moves between them itself.
function getSnapshot() {
  const { pathname } = window.location;
  return isGamePage(pathname) ? '/' : pathname;
}

// Where to scroll once the page being opened is on screen; null leaves the scroll alone.
let pendingScroll = null;
let place = null;
let moveCount = 0;
let isNavigating = false;

// Read once, so that a later return to the same entry doesn't use an old position.
function takeSavedScroll() {
  const { [SCROLL_KEY]: saved = null, ...state } = window.history.state || {};
  if (saved !== null) window.history.replaceState(state, '');
  return saved;
}

function saveScroll() {
  window.history.replaceState({ ...window.history.state, [SCROLL_KEY]: window.scrollY }, '');
}

// A reload, or coming back from another site. The browser tries the old position before
// the page has loaded enough to be that long, and drops history state set while leaving.
function takeUnloadScroll() {
  try {
    const { href, y } = JSON.parse(window.sessionStorage.getItem(SCROLL_KEY)) || {};
    window.sessionStorage.removeItem(SCROLL_KEY);
    const [entry] = window.performance.getEntriesByType('navigation');
    const isReturn = ['reload', 'back_forward'].includes(entry?.type);
    return isReturn && href === window.location.href ? y : null;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  pendingScroll = takeUnloadScroll() ?? takeSavedScroll();
  place = getSnapshot();
  window.addEventListener('popstate', () => {
    const lastPlace = place;
    place = getSnapshot();
    moveCount += 1;
    // Back and forward go to where that page was left; another page starts at its top.
    if (!isNavigating) pendingScroll = takeSavedScroll() ?? (place === lastPlace ? null : 0);
  });
  window.addEventListener('pagehide', () => {
    try {
      const position = { href: window.location.href, y: window.scrollY };
      window.sessionStorage.setItem(SCROLL_KEY, JSON.stringify(position));
    } catch {
      // Storage can be blocked; the page then opens at its top.
    }
  });
}

/**
 * Adds a history entry. The page on screen stays until the next one is ready, so the
 * browser mustn't scroll it on the way back; where it was left is kept with it instead.
 */
export function pushEntry(href) {
  window.history.scrollRestoration = 'manual';
  saveScroll();
  window.history.pushState({}, '', href);
}

/** Scrolls to where the page now on screen belongs, once per move (see ViewSwitch). */
export function applyPendingScroll() {
  if (pendingScroll !== null) window.scrollTo(0, pendingScroll);
  pendingScroll = null;
}

function subscribe(listener) {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}

/** Counts the moves between pages, for what has to follow each one. */
export function useMoveCount() {
  return useSyncExternalStore(subscribe, () => moveCount);
}

/** The page the URL is for, updated by navigate() and the browser's back and forward. */
export function useRoute() {
  const path = useSyncExternalStore(subscribe, getSnapshot);
  return useMemo(() => ({ ...parseRoute(path), path }), [path]);
}

const searchListeners = new Set();

function subscribeToSearch(listener) {
  searchListeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    searchListeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

// A page stays on screen while the next one loads (see ViewSwitch), by when the address is
// already the next one's. It keeps its own search until it goes.
function createSearchReader() {
  const { pathname } = window.location;
  let search = '';
  return () => {
    if (window.location.pathname === pathname) search = window.location.search;
    return search;
  };
}

/** The search part of this page's address, where it keeps how it is being viewed. */
export function useSearch() {
  const [readSearch] = useState(createSearchReader);
  return useSyncExternalStore(subscribeToSearch, readSearch);
}

/** Changes parts of the address's search, or removes them with null, in the same history entry. */
export function updateSearch(changes) {
  const params = new URLSearchParams(window.location.search);
  Object.entries(changes).forEach(([name, value]) => {
    if (value === null) params.delete(name);
    else params.set(name, value);
  });
  const query = params.toString();
  const href = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', href);
  searchListeners.forEach((listener) => listener());
}

/** Moves to another page of the app without reloading it. */
export function navigate(href, { replace = false } = {}) {
  const lastPlace = getSnapshot();
  if (replace) {
    window.history.replaceState(window.history.state, '', href);
  } else {
    pushEntry(href);
    pendingScroll = 0;
  }
  // The game page and the router both follow popstate, so a new page reaches them the
  // same way as the back button.
  isNavigating = true;
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
  isNavigating = false;
  // A link to the season page already open has nothing to wait for.
  if (lastPlace === getSnapshot() && lastPlace !== '/') applyPendingScroll();
}

/** Whether a click on a link should stay in the app, rather than open a tab or window. */
export function isPlainClick(event) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
