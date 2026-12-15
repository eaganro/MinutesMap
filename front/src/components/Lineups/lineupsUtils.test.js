import { describe, expect, it } from 'vitest';
import {
  buildLastNameCounts,
  buildPlayerDisplayNames,
  buildOnOffRows,
  formatPlayerName,
  plusMinusPerMinute,
  sortLineups,
} from './lineupsUtils';

describe('plus/minus per minute', () => {
  it('uses total minutes, including partial seconds, for each comparison group', () => {
    const [together] = buildOnOffRows(
      [
        { players: ['A', 'B', 'C', 'D', 'E'], seconds: 60, plusMinus: 4 },
        { players: ['A', 'B', 'C', 'D', 'F'], seconds: 120.4, plusMinus: -1 },
      ],
      ['A', 'B'],
    );
    expect(plusMinusPerMinute(together.stats)).toBeCloseTo(180 / 180.4, 6);
    expect(plusMinusPerMinute({ seconds: 0, plusMinus: 1 })).toBeNull();
    expect(plusMinusPerMinute(null)).toBeNull();
  });

  it('sorts by unrounded rates with undefined rates last in both directions', () => {
    const faster = { seconds: 59.9, plusMinus: 1 };
    const slower = { seconds: 120, plusMinus: 2 };
    const stopped = { seconds: 0, plusMinus: 1 };
    const lineups = [stopped, slower, faster];
    expect(sortLineups(lineups, { key: 'perMinute', direction: 'desc' })).toEqual([
      faster,
      slower,
      stopped,
    ]);
    expect(sortLineups(lineups, { key: 'perMinute', direction: 'asc' })).toEqual([
      slower,
      faster,
      stopped,
    ]);
    expect(lineups).toEqual([stopped, slower, faster]);
  });
});

describe('buildOnOffRows', () => {
  it('groups every five-man lineup by who was on the floor, in selection order', () => {
    const lineups = [
      { players: ['A', 'B', 'C', 'D', 'E'], seconds: 90.4, plusMinus: 3 },
      { players: ['A', 'B', 'C', 'D', 'F'], seconds: 60.4, plusMinus: -3 },
      { players: ['A', 'C', 'D', 'E', 'F'], seconds: 50, plusMinus: -2 },
      { players: ['B', 'C', 'D', 'E', 'F'], seconds: 40, plusMinus: 5 },
      { players: ['C', 'D', 'E', 'F', 'G'], seconds: 10, plusMinus: 1 },
      { players: ['A', 'B', 'C', 'D'], seconds: 20, plusMinus: 2 },
    ];
    expect(buildOnOffRows(lineups, ['B', 'A'])).toEqual([
      { on: ['B', 'A'], stats: { seconds: 150.8, plusMinus: 0 } },
      { on: ['B'], stats: { seconds: 40, plusMinus: 5 } },
      { on: ['A'], stats: { seconds: 50, plusMinus: -2 } },
      { on: [], stats: { seconds: 10, plusMinus: 1 } },
    ]);
  });

  it('distinguishes a free throw at a stopped clock from a missing combination', () => {
    const lineups = [{ players: ['A', 'B', 'C', 'D', 'E'], seconds: 0, plusMinus: 1 }];
    const rows = buildOnOffRows(lineups, ['A', 'B']);
    expect(rows[0].stats).toEqual({ seconds: 0, plusMinus: 1 });
    expect(rows[3].stats).toBeNull();
    expect(buildOnOffRows(lineups, ['A', 'B', 'C'])).toEqual([
      { on: ['A', 'B', 'C'], stats: { seconds: 0, plusMinus: 1 } },
    ]);
  });

  it('separates all eight combinations without counting a trio towards any pair', () => {
    const combinations = ['ABC', 'AB', 'AC', 'BC', 'A', 'B', 'C', ''];
    const lineups = combinations.map((group, index) => ({
      players: (group + 'DEFGH').slice(0, 5).split(''),
      seconds: 60,
      plusMinus: index,
    }));
    const rows = buildOnOffRows(lineups.reverse(), ['A', 'B', 'C']);
    expect(rows.map(({ on }) => on.join(''))).toEqual(combinations);
    expect(rows.map(({ stats }) => stats.plusMinus)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('pools partial matches and no matches for groups of four or five', () => {
    const lineups = ['ABCDE', 'ABCDF', 'ABCFG', 'FGHIJ'].map((names, index) => ({
      players: names.split(''),
      seconds: 60,
      plusMinus: index + 1,
    }));
    expect(buildOnOffRows(lineups, ['A', 'B', 'C', 'D']).map((row) => row.stats)).toEqual([
      { seconds: 120, plusMinus: 3 },
      { seconds: 120, plusMinus: 7 },
    ]);
    expect(buildOnOffRows(lineups, ['A', 'B', 'C', 'D', 'E']).map((row) => row.stats)).toEqual([
      { seconds: 60, plusMinus: 1 },
      { seconds: 180, plusMinus: 9 },
    ]);
  });
});

describe('lineupsUtils display names', () => {
  const lineups = [
    {
      key: 'okc-1',
      players: [
        'Jalen Williams',
        'Jaylin Williams',
        'Shai Gilgeous-Alexander',
        'Chet Holmgren',
        'Luguentz Dort',
      ],
      seconds: 300,
      plusMinus: 5,
    },
  ];

  it('builds unique compact labels for players sharing a last name', () => {
    const displayNames = buildPlayerDisplayNames(lineups);

    expect(displayNames.get('Jalen Williams')).toBe('Jal. Williams');
    expect(displayNames.get('Jaylin Williams')).toBe('Jay. Williams');
    expect(displayNames.get('Chet Holmgren')).toBe('Holmgren');
  });

  it('prefers computed display names over first-initial fallback', () => {
    const lastNameCounts = buildLastNameCounts(lineups);
    const displayNames = buildPlayerDisplayNames(lineups);

    expect(formatPlayerName('Jalen Williams', lastNameCounts)).toBe('J. Williams');
    expect(formatPlayerName('Jalen Williams', lastNameCounts, displayNames)).toBe('Jal. Williams');
    expect(formatPlayerName('Jaylin Williams', lastNameCounts, displayNames)).toBe('Jay. Williams');
  });
});
