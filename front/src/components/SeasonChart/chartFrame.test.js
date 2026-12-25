import { describe, expect, it } from 'vitest';
import { pickColumns } from './chartFrame';

const COLUMNS = [
  { key: 'min', level: 2 },
  { key: 'pts', level: 1, highlight: true },
  { key: 'reb', level: 2, highlight: true },
  { key: 'ast', level: 2, highlight: true },
  { key: 'stl', level: 3 },
];
const PHONE = 360;
const LAPTOP = 1200;
const pickKeys = (columns, width, mode) =>
  pickColumns(columns, width, mode).map((column) => column.key);

describe('pickColumns', () => {
  it('shows more stats with more room, or when asked for all', () => {
    expect(pickKeys(COLUMNS, LAPTOP, 'none')).toEqual([]);
    expect(pickKeys(COLUMNS, LAPTOP, 'main')).toEqual(['min', 'pts', 'reb', 'ast']);
    expect(pickKeys(COLUMNS, LAPTOP, 'full')).toEqual(['min', 'pts', 'reb', 'ast', 'stl']);
    expect(pickKeys(COLUMNS, PHONE, 'main')).toEqual(['pts']);
    expect(pickKeys(COLUMNS, PHONE, 'full')).toEqual(['pts', 'reb', 'ast']);
  });

  it('keeps the main stat among the three a phone has room for', () => {
    const rankedBySteals = COLUMNS.map((column) => {
      if (column.key === 'stl') return { ...column, level: 1, highlight: true };
      return column.key === 'pts' ? { ...column, level: 2 } : column;
    });
    expect(pickKeys(rankedBySteals, PHONE, 'main')).toEqual(['stl']);
    expect(pickKeys(rankedBySteals, PHONE, 'full')).toEqual(['stl', 'pts', 'reb']);
  });
});
