import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Lineups from './Lineups';
import { normalizePlayByPlay } from '../../domain/game-data/normalizePlayByPlay';
import { useLineupStats } from '../hooks/data/useLineupStats';
import { TIP_SHOW_DELAY_MS } from '../tips/useTipSequence';

vi.mock('../hooks/ui/useTheme', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

vi.mock('../hooks/analytics/useTrackFeatureUseOnce', () => ({
  useTrackFeatureUseOnce: () => vi.fn(),
}));

const buildLineups = (prefix) =>
  Array.from({ length: 6 }, (_, index) => ({
    key: `${prefix}-${index + 1}`,
    players: [
      `${prefix} Player ${index + 1}A`,
      `${prefix} Player ${index + 1}B`,
      `${prefix} Player ${index + 1}C`,
      `${prefix} Player ${index + 1}D`,
      `${prefix} Player ${index + 1}E`,
    ],
    seconds: 300 - index,
    plusMinus: index,
  }));

const renderLineups = () =>
  render(
    <Lineups
      gameId="game-1"
      awayTeam={{ name: 'Away Team', abr: 'AWY' }}
      homeTeam={{ name: 'Home Team', abr: 'HME' }}
      awayLineups={buildLineups('Away')}
      homeLineups={buildLineups('Home')}
      isLoading={false}
      statusMessage={null}
    />,
  );

const showTips = () => {
  act(() => {
    vi.advanceTimersByTime(TIP_SHOW_DELAY_MS);
  });
};

describe('Lineups', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('resets expanded lineup tables when the selected game changes', () => {
    const lineups = buildLineups('Away');
    const { rerender } = render(
      <Lineups
        gameId="game-1"
        awayTeam={{ name: 'Away Team', abr: 'AWY' }}
        homeTeam={{ name: 'Home Team', abr: 'HME' }}
        awayLineups={lineups}
        homeLineups={buildLineups('Home')}
        isLoading={false}
        statusMessage={null}
      />,
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Show all (6)' })[0]);
    expect(screen.getAllByRole('button', { name: 'Show top lineups' })).toHaveLength(2);

    rerender(
      <Lineups
        gameId="game-2"
        awayTeam={{ name: 'Away Team', abr: 'AWY' }}
        homeTeam={{ name: 'Home Team', abr: 'HME' }}
        awayLineups={lineups}
        homeLineups={buildLineups('Home')}
        isLoading={false}
        statusMessage={null}
      />,
    );

    expect(screen.getAllByRole('button', { name: 'Show all (6)' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Show top lineups' })).not.toBeInTheDocument();
  });

  it('filters to the lineups of a player picked in a row', () => {
    renderLineups();

    const playerButtons = screen.getAllByRole('button', { name: 'Away Player 1A' });
    fireEvent.click(playerButtons[1]);

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(playerButtons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(playerButtons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: 'Show all (6)' })).toHaveLength(1);
  });

  it('lets the comparison button remove the active selection', () => {
    renderLineups();

    fireEvent.click(screen.getAllByRole('button', { name: 'Away Player 1A' })[1]);
    expect(screen.getByRole('table')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Away Player 1A' })[1]);

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Away Player 1A' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Show all (6)' })).toHaveLength(2);
  });

  it('restores the default lineup order on the third click of any stat', () => {
    const { container } = renderLineups();
    const list = within(container.querySelector('.lineupsTable'));
    const firstPlayer = () => list.getAllByRole('button', { name: /Away Player/ })[0];
    expect(list.queryByRole('button', { name: /sorted/ })).not.toBeInTheDocument();

    for (const name of ['Minutes', 'Plus/minus', 'Plus/minus per minute']) {
      const button = list.getByRole('button', { name });
      fireEvent.click(button);
      expect(button).toHaveAccessibleName(`${name}, sorted descending`);
      expect(firstPlayer()).toHaveTextContent(name === 'Minutes' ? '1A' : '6A');
      fireEvent.click(button);
      expect(button).toHaveAccessibleName(`${name}, sorted ascending`);
      expect(firstPlayer()).toHaveTextContent(name === 'Minutes' ? '6A' : '1A');
      fireEvent.click(button);
      expect(button).toHaveAccessibleName(name);
      expect(firstPlayer()).toHaveTextContent('1A');
    }
  });

  it('resets comparison sorting independently of the lineup list', () => {
    renderLineups();
    const filters = screen.getByRole('group', { name: 'Away Team player filters' });
    const panel = within(filters.closest('.lineupsTeamPanel'));
    const list = within(filters.closest('.lineupsTeamPanel').querySelector('.lineupsTable'));
    const sortRate = () =>
      fireEvent.click(list.getByRole('button', { name: /Plus\/minus per minute/ }));
    sortRate();
    expect(list.getAllByRole('button', { name: /Away Player/ })[0]).toHaveTextContent('6A');
    expect(list.getByText('+1.02')).toBeInTheDocument();
    sortRate();
    expect(list.getAllByRole('button', { name: /Away Player/ })[0]).toHaveTextContent('1A');

    fireEvent.click(within(filters).getByRole('button', { name: 'Away Player 1A' }));
    const comparison = within(panel.getByRole('table'));
    const firstRow = () => comparison.getAllByRole('rowheader')[0];
    for (const name of ['Minutes', 'Plus/minus', 'Plus/minus per minute']) {
      const button = comparison.getByRole('button', { name });
      fireEvent.click(button);
      expect(firstRow()).toHaveTextContent('1A off');
      expect(button.closest('th')).toHaveAttribute('aria-sort', 'descending');
      fireEvent.click(button);
      expect(firstRow()).toHaveTextContent('1A on');
      expect(button.closest('th')).toHaveAttribute('aria-sort', 'ascending');
      fireEvent.click(button);
      expect(button.closest('th')).not.toHaveAttribute('aria-sort');
      expect(firstRow()).toHaveTextContent('1A on');
      expect(
        list.getByRole('button', { name: 'Plus/minus per minute, sorted ascending' }),
      ).toBeInTheDocument();
    }
  });

  it('compares one to five players across the full Sixers rotation', () => {
    const fixture = '../functions/tests/fixtures/page_artifacts/2026-02-03-phi-gsw.json.gz';
    const game = JSON.parse(gunzipSync(readFileSync(fixture)).toString());
    const timeline = normalizePlayByPlay(game.flow);
    const { result } = renderHook(() => useLineupStats(timeline));
    render(
      <Lineups
        gameId={game.publicId}
        awayTeam={game.box.teams.away}
        homeTeam={game.box.teams.home}
        awayLineups={result.current.away}
        homeLineups={result.current.home}
      />,
    );
    const filters = within(screen.getByRole('group', { name: /76ers player filters/ }));
    const pick = (name) => fireEvent.click(filters.getByRole('button', { name }));
    pick('T. Maxey');
    const table = within(screen.getByRole('table', { name: /76ers on\/off comparison/ }));
    const stats = () => table.getAllByRole('cell').map((cell) => cell.textContent);
    expect(stats()).toEqual(['33:43', '+14', '+0.42', '14:17', '+5', '+0.35']);
    expect(table.getByText('Maxey off')).toBeInTheDocument();

    pick('V. Edgecombe');
    expect(stats()).toEqual([
      '26:47',
      '+19',
      '+0.71',
      '6:56',
      '-5',
      '-0.72',
      '12:46',
      '+8',
      '+0.63',
      '1:31',
      '-3',
      '-1.98',
    ]);
    expect(table.getByText('-1.98')).toHaveClass('isNegative');
    expect(table.getByText('+0.71')).toHaveClass('isPositive');
    expect(table.getByText('Maxey only')).toBeInTheDocument();
    expect(table.getByText('Edgecombe only')).toBeInTheDocument();
    const minutes = table.getByRole('button', { name: 'Minutes' });
    const defaultOrder = stats();
    fireEvent.click(minutes);
    expect(stats()[3]).toBe('12:46');
    fireEvent.click(minutes);
    expect(stats()[0]).toBe('1:31');
    fireEvent.click(minutes);
    expect(stats()).toEqual(defaultOrder);

    pick('A. Drummond');
    expect(stats()).toEqual([
      '23:35',
      '+14',
      '+0.59',
      '3:12',
      '+5',
      '+1.56',
      '5:25',
      '-7',
      '-1.29',
      '1:31',
      '+2',
      '+1.32',
      '12:46',
      '+8',
      '+0.63',
      '1:31',
      '-3',
      '-1.98',
    ]);
    expect(table.getByText('+1.32')).toHaveClass('isPositive');
    expect(table.getByText('Maxey + Edgecombe only')).toBeInTheDocument();
    expect(table.queryByText('Drummond only')).not.toBeInTheDocument();
    expect(table.getByText('None of the three')).toBeInTheDocument();

    pick('D. Barlow');
    expect(table.getByText('All other lineups')).toBeInTheDocument();
    expect(stats()).toEqual(['17:07', '+9', '+0.53', '30:53', '+10', '+0.32']);
    pick('K. Oubre Jr.');
    expect(stats()).toEqual(['17:07', '+9', '+0.53', '30:53', '+10', '+0.32']);
    expect(filters.getByRole('button', { name: 'Q. Grimes' })).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  describe('tips', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('explains lineup rows, then filtering, until a player is picked', () => {
      renderLineups();
      expect(screen.queryByRole('note')).not.toBeInTheDocument();

      showTips();
      expect(screen.getByText(/Each row is a group of five/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
      expect(screen.getByText(/a player to compare minutes/)).toBeInTheDocument();

      fireEvent.click(screen.getAllByRole('button', { name: 'Away Player 1A' })[1]);
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem('lineupTips'))).toEqual({
        rows: true,
        filter: true,
      });
    });
  });

  describe('stacked layout', () => {
    beforeEach(() => {
      localStorage.clear();
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockReturnValue({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      );
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('shows the lineups and their tips without opening anything', () => {
      vi.useFakeTimers();
      try {
        renderLineups();

        expect(screen.getByText('6 lineups')).toBeInTheDocument();

        showTips();
        expect(screen.getByText(/Each row is a group of five/)).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps all three picks removable when they never played together', () => {
      renderLineups();
      fireEvent.click(screen.getByRole('button', { name: 'Filter players' }));
      const filters = within(screen.getByRole('group', { name: 'Away Team player filters' }));
      for (const name of ['Away Player 1A', 'Away Player 1B', 'Away Player 2A']) {
        fireEvent.click(filters.getByRole('button', { name }));
      }
      fireEvent.click(screen.getByRole('button', { name: 'Filter players (3)' }));
      const table = within(screen.getByRole('table'));
      expect(table.getAllByRole('button', { name: /Away Player/ })).toHaveLength(3);
      expect(table.getAllByRole('rowheader')).toHaveLength(3);
      expect(table.queryByText('—')).not.toBeInTheDocument();
      fireEvent.click(table.getByRole('button', { name: 'Away Player 2A' }));
      expect(table.getByText('Neither')).toBeInTheDocument();
    });

    it('compares teammates who never overlapped and lets either be removed with filters closed', () => {
      renderLineups();
      fireEvent.click(screen.getByRole('button', { name: 'Filter players' }));
      const filters = within(screen.getByRole('group', { name: 'Away Team player filters' }));
      fireEvent.click(filters.getByRole('button', { name: 'Away Player 1A' }));
      fireEvent.click(filters.getByRole('button', { name: 'Away Player 2A' }));
      fireEvent.click(screen.getByRole('button', { name: 'Filter players (2)' }));

      const table = screen.getByRole('table');
      const cells = within(table).getAllByRole('cell');
      expect(cells.slice(0, 6).map((cell) => cell.textContent)).toEqual([
        '—',
        '—',
        '—',
        '5:00',
        '0',
        '0.00',
      ]);
      expect(screen.getByText('No 5-man lineups match that selection.')).toBeInTheDocument();
      fireEvent.click(within(table).getByRole('button', { name: 'Away Player 2A' }));
      expect(within(table).getByText('1A off')).toBeInTheDocument();
    });

    it('shows one team at a time with filters behind a toggle', () => {
      renderLineups();

      expect(screen.getAllByRole('button', { name: 'Away Player 1A' })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Home Player 1A' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Filter players' }));
      expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Away Player 1A' })).toHaveLength(2);

      fireEvent.click(screen.getByRole('button', { name: 'Home Team' }));
      expect(screen.getByRole('button', { name: 'Home Team' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.queryByRole('button', { name: 'Away Player 1A' })).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Home Player 1A' }).length).toBeGreaterThan(0);
    });
  });
});
