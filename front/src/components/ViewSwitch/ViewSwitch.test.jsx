import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ViewSwitch, { HoldView } from './ViewSwitch';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = () => act(async () => {});
const view = (key, isPending = false) => (
  <ViewSwitch viewKey={key}>
    <HoldView isPending={isPending} />
    <p>{key}</p>
  </ViewSwitch>
);
const slotOf = (text) => screen.getByText(text).parentElement;

describe('ViewSwitch', () => {
  it('keeps the last view up until the next one is ready, then swaps', async () => {
    const { rerender } = render(view('one'));
    await flush();
    rerender(view('two', true));
    await flush();
    expect(slotOf('one').className).toContain('isOutgoing');
    expect(slotOf('two').className).toContain('isIncoming');

    const next = screen.getByText('two');
    rerender(view('two'));
    await flush();
    expect(screen.queryByText('one')).toBeNull();
    // The view that loaded out of sight is the one shown, not a fresh copy.
    expect(screen.getByText('two')).toBe(next);
    expect(slotOf('two').className).toBe('viewSlot');
  });

  it('returns to the view on screen if the move is undone while the next one loads', async () => {
    const { rerender } = render(view('one'));
    await flush();
    const first = screen.getByText('one');
    rerender(view('two', true));
    rerender(view('one'));
    await flush();
    expect(screen.queryByText('two')).toBeNull();
    expect(screen.getByText('one')).toBe(first);
    expect(slotOf('one').className).toBe('viewSlot');
  });

  it('stops waiting for a view that takes too long', async () => {
    vi.useFakeTimers();
    const { rerender } = render(view('one'));
    await flush();
    rerender(view('two', true));
    await act(async () => vi.advanceTimersByTime(3000));
    expect(screen.queryByText('one')).toBeNull();
    expect(slotOf('two').className).toBe('viewSlot');
  });

  it('waits for a switch inside the next view as well', async () => {
    const nested = (key, isPending) => (
      <ViewSwitch viewKey={key}>
        {key === 'one' ? <p>one</p> : <div>{view('inner', isPending)}</div>}
      </ViewSwitch>
    );
    const { rerender } = render(nested('one'));
    await flush();
    rerender(nested('two', true));
    await flush();
    expect(screen.getByText('one')).toBeTruthy();
    rerender(nested('two', false));
    await flush();
    expect(screen.queryByText('one')).toBeNull();
    expect(screen.getByText('inner')).toBeTruthy();
  });
});
