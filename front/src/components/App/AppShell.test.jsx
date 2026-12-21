import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell';
import { ThemeProvider } from '../hooks/ui/useTheme';

vi.mock('./App', () => ({ default: () => <main>game page</main> }));
vi.mock('../../pages/SeasonPages', () => ({
  default: ({ route }) => <main>{`season page ${route.name} ${route.team || ''}`}</main>,
}));
vi.mock('../../data/seasonData', () => ({ loadLeague: vi.fn(async () => null) }));

describe('AppShell', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    window.matchMedia ??= vi.fn(() => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
    window.history.replaceState(null, '', '/2026-12-17-dal-phi');
  });

  afterEach(cleanup);

  it('moves between the game page and season pages under one header', async () => {
    render(<AppShell />, { wrapper: ThemeProvider });
    expect(screen.getByText('game page')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'MinutesMap' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Site' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Teams' }));
    expect(await screen.findByText(/season page teams/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'MinutesMap' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Teams', current: true })).toBeInTheDocument();
  });

  it('searches from the keyboard', async () => {
    render(<AppShell />, { wrapper: ThemeProvider });
    fireEvent.keyDown(document.body, { key: '/' });
    const search = screen.getByRole('combobox', { name: 'Search teams and players' });
    expect(search).toHaveFocus();

    fireEvent.change(search, { target: { value: 'zzz' } });
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('No team or player matches');

    fireEvent.change(search, { target: { value: 'sixers' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(await screen.findByText('season page team PHI')).toBeInTheDocument();
    expect(search).toHaveValue('');
  });
});
