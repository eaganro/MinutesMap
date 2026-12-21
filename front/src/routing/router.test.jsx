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
import { navigate, useRoute, useScrollRestore } from './router';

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
    expect(result.current).toEqual({ name: 'team', team: 'PHI', season: null });
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);

    act(() => {
      window.history.replaceState(null, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(result.current.name).toBe('game');
  });

  it('returns to the saved scroll position once, when the page is ready', () => {
    window.history.replaceState({ mmScrollY: 640, other: 1 }, '');
    const { rerender } = renderHook(({ isReady }) => useScrollRestore(isReady), {
      initialProps: { isReady: false },
    });
    expect(window.scrollTo).not.toHaveBeenCalled();

    rerender({ isReady: true });
    rerender({ isReady: false });
    rerender({ isReady: true });
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 640);
    expect(window.history.state).toEqual({ other: 1 });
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
