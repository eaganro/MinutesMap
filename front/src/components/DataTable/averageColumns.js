import { formatDecimal, formatPercent, formatSigned, signClass } from '../../domain/season/box';

const average = (key, label, digits, isHighlight = false) => ({
  key,
  label,
  isHighlight,
  value: (row) => row.averages[key],
  render: (row) => formatDecimal(row.averages[key], digits),
});

const percent = (key, label, made, attempted) => ({
  key,
  label,
  value: (row) => (row.averages[attempted] ? row.averages[made] / row.averages[attempted] : null),
  render: (row) => formatPercent(row.averages[made], row.averages[attempted]),
});

/**
 * Table columns for rows of {averages}, from minutes to plus-minus. `getSeconds` is for rows
 * whose minutes come from elsewhere.
 */
export const buildAverageColumns = ({
  digits = 1,
  getSeconds = (row) => row.averages.seconds,
} = {}) => [
  {
    key: 'min',
    label: 'MIN',
    value: getSeconds,
    render: (row) => formatDecimal(getSeconds(row) / 60, digits),
  },
  average('pts', 'PTS', digits, true),
  average('reb', 'REB', digits, true),
  average('ast', 'AST', digits, true),
  average('stl', 'STL', digits),
  average('blk', 'BLK', digits),
  average('to', 'TO', digits),
  average('fga', 'FGA', digits),
  percent('fg', 'FG%', 'fgm', 'fga'),
  average('tpa', '3PA', digits),
  percent('tp', '3P%', 'tpm', 'tpa'),
  average('fta', 'FTA', digits),
  percent('ft', 'FT%', 'ftm', 'fta'),
  {
    key: 'pm',
    label: '+/-',
    value: (row) => row.averages.pm,
    render: (row) => formatSigned(row.averages.pm, digits),
    toneOf: (row) => signClass(row.averages.pm),
  },
];

export const AVERAGE_COLUMNS = buildAverageColumns();
