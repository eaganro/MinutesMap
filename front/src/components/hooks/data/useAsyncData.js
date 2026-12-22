import { useCallback, useEffect, useState } from 'react';
import { useHoldView } from '../../ViewSwitch/ViewSwitch';
import { reportError } from '../../../errors/reportError';

const LOADING = { status: 'loading', data: null };

/**
 * Runs `loader` whenever `key` changes (a null key waits). `data` is null until it is in;
 * status is loading, success, missing (the loader found nothing) or error.
 * With `pollMs`, it loads again that often while the page is visible, keeping the data
 * on screen in the meantime. `previous` is what the last key loaded, to keep up while
 * another loads. A view being opened waits for its first data (see ViewSwitch).
 */
export function useAsyncData(key, loader, { pollMs = null } = {}) {
  const [state, setState] = useState({ key: null, ...LOADING });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return undefined;
    let isCurrent = true;
    const run = (isRefresh) =>
      loader().then(
        (data) => {
          if (!isCurrent) return;
          setState({ key, status: data === null ? 'missing' : 'success', data });
        },
        (error) => {
          // A failed refresh leaves the last good data up.
          if (!isCurrent || isRefresh) return;
          setState({ key, status: 'error', data: null });
          reportError(error, { boundary: 'data-fetch', resource: key });
        },
      );
    run(false);
    const timer = pollMs
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') run(true);
        }, pollMs)
      : null;
    return () => {
      isCurrent = false;
      window.clearInterval(timer);
    };
    // Not `loader`: the key names everything it depends on.
  }, [key, attempt, pollMs]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const isLoaded = state.key === key && key !== null;
  useHoldView(key !== null && !isLoaded);
  return isLoaded
    ? { status: state.status, data: state.data, previous: state.data, retry }
    : { ...LOADING, previous: state.data, retry };
}
