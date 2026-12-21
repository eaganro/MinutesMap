import { useEffect, useSyncExternalStore } from 'react';
import { parseRoute } from './routes';

const SCROLL_KEY = 'mmScrollY';

const isGamePage = (pathname) => parseRoute(pathname).name === 'game';

function subscribe(listener) {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}

// Every game URL counts as one place: the game page moves between games itself.
function getSnapshot() {
  const { pathname } = window.location;
  return isGamePage(pathname) ? '/' : pathname;
}

/** The page being shown, updated by navigate() and the browser's back and forward. */
export function useRoute() {
  return parseRoute(useSyncExternalStore(subscribe, getSnapshot));
}

/** Moves to another page of the app without reloading it. */
export function navigate(href, { replace = false } = {}) {
  if (replace) {
    window.history.replaceState(window.history.state, '', href);
  } else {
    // Remember where this page was scrolled to, for coming back to it.
    window.history.replaceState({ ...window.history.state, [SCROLL_KEY]: window.scrollY }, '');
    window.history.pushState({}, '', href);
    window.scrollTo(0, 0);
  }
  // The game page and the router both follow popstate, so a new page reaches them the
  // same way as the back button.
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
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

/** Returns to the remembered scroll position once a page's content is in (`isReady`). */
export function useScrollRestore(isReady) {
  useEffect(() => {
    const { [SCROLL_KEY]: saved, ...state } = window.history.state || {};
    if (!isReady || !Number.isFinite(saved)) return;
    // Only once: a later refresh of the page's data must not move the reader.
    window.history.replaceState(state, '');
    window.scrollTo(0, saved);
  }, [isReady]);
}
