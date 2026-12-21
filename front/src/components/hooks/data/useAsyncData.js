import { useCallback, useEffect, useState } from 'react';
import { reportError } from '../../../errors/reportError';

const LOADING = { status: 'loading', data: null };

/**
 * Runs `loader` whenever `key` changes (a null key waits). `data` is null until it is in;
 * status is loading, success, missing (the loader found nothing) or error.
 * With `pollMs`, it loads again that often while the page is visible, keeping the data
 * on screen in the meantime.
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
  return state.key === key && key !== null
    ? { status: state.status, data: state.data, retry }
    : { ...LOADING, retry };
}
