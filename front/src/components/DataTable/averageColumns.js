import { formatDecimal, formatPercent, formatSigned, signClass } from '../../domain/season/box';

const average = (key, label, isHighlight = false) => ({
  key,
  label,
  isHighlight,
  value: (row) => row.averages[key],
  render: (row) => formatDecimal(row.averages[key]),
});

const percent = (key, label, made, attempted) => ({
  key,
  label,
  value: (row) => (row.averages[attempted] ? row.averages[made] / row.averages[attempted] : null),
  render: (row) => formatPercent(row.averages[made], row.averages[attempted]),
});

/** Table columns for rows of {averages}, from minutes to plus-minus. */
export const AVERAGE_COLUMNS = [
  {
    key: 'min',
    label: 'MIN',
    value: (row) => row.averages.seconds,
    render: (row) => formatDecimal(row.averages.seconds / 60),
  },
  average('pts', 'PTS', true),
  average('reb', 'REB', true),
  average('ast', 'AST', true),
  average('stl', 'STL'),
  average('blk', 'BLK'),
  average('to', 'TO'),
  average('fga', 'FGA'),
  percent('fg', 'FG%', 'fgm', 'fga'),
  average('tpa', '3PA'),
  percent('tp', '3P%', 'tpm', 'tpa'),
  average('fta', 'FTA'),
  percent('ft', 'FT%', 'ftm', 'fta'),
  {
    key: 'pm',
    label: '+/-',
    value: (row) => row.averages.pm,
    render: (row) => formatSigned(row.averages.pm, 1),
    toneOf: (row) => signClass(row.averages.pm),
  },
];
