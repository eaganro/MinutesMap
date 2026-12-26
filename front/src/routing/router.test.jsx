import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Link from './Link';
import { applyPendingScroll, navigate, updateSearch, useRoute, useSearch } from './router';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  window.scrollY = 0;
});

describe('router', () => {
  it('follows navigate() and the back button', () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current.name).toBe('game');

    act(() => navigate('/teams/PHI'));
    expect(result.current).toEqual({
      name: 'team',
      team: 'PHI',
      season: null,
      path: '/teams/PHI',
    });

    act(() => {
      window.history.replaceState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(result.current.name).toBe('game');
  });

  it('scrolls a new page to its top only once it is on screen', () => {
    navigate('/teams/PHI');
    expect(window.scrollTo).not.toHaveBeenCalled();
    applyPendingScroll();
    applyPendingScroll();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('goes back to where a page was left, once', () => {
    window.history.replaceState({ mmScrollY: 640, other: 1 }, '', '/teams');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(window.history.state).toEqual({ other: 1 });
    applyPendingScroll();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 640);

    // The same page again, as when a player's detail closes over it: nothing to restore.
    window.dispatchEvent(new PopStateEvent('popstate'));
    applyPendingScroll();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('scrolls to the top at once for a link to the page already open', () => {
    navigate('/teams');
    applyPendingScroll();
    window.scrollTo.mockClear();
    navigate('/teams');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });
});

describe('useSearch', () => {
  it('follows changes without adding history, and keeps the rest of the address', () => {
    window.history.replaceState({ other: 1 }, '', '/players?team=PHI&stats=total');
    const { result } = renderHook(() => useSearch());
    const entries = window.history.length;

    act(() => updateSearch({ stats: 'advanced', team: null }));
    expect(result.current).toBe('?stats=advanced');
    expect(window.location.pathname + window.location.search).toBe('/players?stats=advanced');
    expect(window.history.state).toEqual({ other: 1 });
    expect(window.history.length).toBe(entries);

    act(() => navigate('/players'));
    expect(result.current).toBe('');
  });

  it('leaves a page as it was while the next one loads', () => {
    window.history.replaceState(null, '', '/players?stats=advanced');
    const { result } = renderHook(() => useSearch());
    act(() => navigate('/teams/PHI'));
    expect(result.current).toBe('?stats=advanced');
  });
});

describe('Link', () => {
  it('stays in the app on a plain click and leaves modified clicks to the browser', () => {
    render(<Link href="/teams/PHI">76ers</Link>);
    const link = screen.getByRole('link', { name: '76ers' });

    const modified = createEvent.click(link, { ctrlKey: true });
    // jsdom can't open a tab; only whether the app took the click matters here.
    link.addEventListener('click', (event) => event.preventDefault(), { once: true });
    fireEvent(link, modified);
    expect(window.location.pathname).toBe('/');

    fireEvent.click(link);
    expect(window.location.pathname).toBe('/teams/PHI');
  });

  it('is plain text without an address', () => {
    render(<Link href={null}>TBD</Link>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('TBD')).toBeInTheDocument();
  });
});
