import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import DataTable from './DataTable';

const COLUMNS = [
  { key: 'name', label: 'TEAM', isText: true, value: (row) => row.name },
  { key: 'net', label: 'NET', value: (row) => row.net },
];
const team = (name, net) => ({ name, net });

function renderStandings() {
  render(
    <DataTable
      ariaLabel="Standings"
      columns={COLUMNS}
      groups={[
        { label: 'East', rows: [team('PHI', 2), team('NYK', null), team('CHI', 5)] },
        { label: 'West', rows: [team('LAL', 1), team('DEN', 3)] },
      ]}
      getKey={(row) => row.name}
      showRank
      cutoffs={[1]}
    />,
  );
  const [, ...groups] = within(screen.getByRole('table')).getAllByRole('rowgroup');
  return () =>
    groups.map((group) =>
      within(group)
        .getAllByRole('row')
        .map((row) => row.textContent + (row.classList.contains('isCutoff') ? '|' : '')),
    );
}

describe('DataTable', () => {
  afterEach(cleanup);

  it('sorts and ranks each group by itself', () => {
    const readGroups = renderStandings();
    expect(readGroups()).toEqual([
      ['East', '1PHI2|', '2NYK', '3CHI5'],
      ['West', '1LAL1|', '2DEN3'],
    ]);

    // Rows without a number stay last, and the lines go: they mark places in the given order.
    fireEvent.click(screen.getByRole('button', { name: 'NET' }));
    expect(readGroups()).toEqual([
      ['East', '1CHI5', '2PHI2', '3NYK'],
      ['West', '1DEN3', '2LAL1'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'NET' }));
    expect(readGroups()).toEqual([
      ['East', '1PHI2', '2CHI5', '3NYK'],
      ['West', '1LAL1', '2DEN3'],
    ]);
  });
});
