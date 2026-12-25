import { createRef } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import processTeamStats from './processTeamStats';
import { toSeasonTeam } from './SeasonAverages';

const line = (playerId, seconds, pts, more) => ({ playerId, box: { seconds, pts, ...more } });
const TEAM = {
  abbr: 'PHI',
  name: '76ers',
  players: [
    { id: 1, first: 'Tyrese', last: 'Maxey', stats: { min: '31:00', pts: 17 } },
    { id: 2, first: 'Joel', last: 'Embiid', stats: { min: '00:00', pts: 0 } },
    { id: 3, first: 'Adem', last: 'Bona', stats: { min: '12:00', pts: 4 } },
  ],
};
const SEASON = {
  games: [
    { result: 'W', seasonType: 'preseason', players: [line(1, 600, 50)] },
    {
      result: 'L',
      seasonType: 'regular',
      players: [line(1, 2160, 30, { fgm: 10, fga: 21, pm: 3 }), line(2, 1800, 20)],
    },
    {
      result: 'W',
      seasonType: 'regular',
      players: [line(1, 2100, 25, { fgm: 9, fga: 16, pm: -8 }), line(3, 600, 2)],
    },
    { result: null, seasonType: 'regular' },
  ],
};

const renderTable = (isCompact) =>
  render(
    processTeamStats(
      toSeasonTeam(TEAM, SEASON),
      false,
      true,
      () => {},
      createRef(),
      () => {},
      isCompact,
      '#123456',
      { key: 'min', direction: 'desc' },
      () => {},
      { isAverages: true },
    ),
  );
const readRows = () =>
  within(screen.getByRole('table', { name: '76ers season averages' }))
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => cell.textContent));

describe('season averages in the box score', () => {
  afterEach(cleanup);

  it('averages the regular season for everyone who got into the game', () => {
    renderTable(false);
    const [headings, maxey, bona, total, ...others] = readRows();
    const read = (row) => Object.fromEntries(headings.map((heading, i) => [heading, row[i]]));

    expect(headings.slice(0, 4)).toEqual(['PLAYER', 'GP', 'MIN', 'PTS']);
    expect(read(maxey)).toMatchObject({
      PLAYER: 'Tyrese Maxey',
      GP: '2',
      MIN: '35.5',
      PTS: '27.5',
      'FGM-A': '9.5-18.5',
      'FG%': '51.4',
      // Never tried one, which isn't the same as missing them all.
      '3P%': '–',
      '+/-': '-2.5',
    });
    expect(read(bona)).toMatchObject({ PLAYER: 'Adem Bona', GP: '1', MIN: '10.0', PTS: '2.0' });
    // The team's own averages, with those who sat this game out.
    expect(read(total)).toMatchObject({ PLAYER: 'TEAM', GP: '', MIN: '', PTS: '38.5' });
    expect(others).toEqual([]);
  });

  it('puts the games played last on phones, after the columns of a game', () => {
    renderTable(true);
    const [headings] = readRows();
    expect(headings.slice(0, 3)).toEqual(['PLAYER', 'MIN', 'PTS']);
    expect(headings.at(-1)).toBe('GP');
  });

  it('has nothing to draw for a team without games', () => {
    expect(toSeasonTeam(TEAM, { games: [] })).toBeNull();
    expect(toSeasonTeam(TEAM, null)).toBeNull();
  });
});
