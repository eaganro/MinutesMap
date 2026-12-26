import { ESTIMATE_NOTE } from '../../domain/season/advanced';
import { formatDecimal, formatSigned } from '../../domain/season/box';
import { ADVANCED_MINUTES } from '../../domain/season/regulars';

/** Ways to show players' stats. */
export const RATES = [
  { value: 'game', label: 'Per game' },
  { value: 'per36', label: 'Per 36' },
  { value: 'total', label: 'Totals' },
  { value: 'advanced', label: 'Advanced' },
];

/** What to multiply a player's totals, {games, total}, by to show them at a rate. */
export const getRateFactor = (player, rate) =>
  rate === 'total'
    ? 1
    : rate === 'per36'
      ? (36 * 60) / Math.max(player.total.seconds, 1)
      : 1 / player.games;

const ADVANCED_STATS = [
  ['bpm', 'BPM*', 'Box plus-minus: points better than an average player per 100 possessions', true],
  ['obpm', 'OBPM*', 'The part of BPM from offense', true],
  ['dbpm', 'DBPM*', 'The part of BPM from defense, which box scores show less of', true],
  ['vorp', 'VORP*', 'Value over a replacement player: BPM and playing time together'],
  ['per', 'PER', 'Player efficiency rating: an average player is 15'],
  ['ts', 'TS%', 'True shooting: counts threes and free throws'],
  ['efg', 'EFG%', 'Field goal percentage with a three counted as one and a half'],
  ['usg', 'USG%', 'Share of the team’s plays they finish while on court'],
  ['astPct', 'AST%', 'Share of teammates’ baskets they assist while on court'],
  ['toPct', 'TOV%', 'Turnovers per 100 plays'],
];

// Columns for rows of {advanced, isRegular}. A few minutes can make any of these huge, so only
// regulars are put in order. VORP grows with playing time and needs no such care.
export const ADVANCED_COLUMNS = ADVANCED_STATS.map(([key, label, title, isSigned]) => ({
  key,
  label,
  title: [
    `${title}.`,
    label.endsWith('*') && ESTIMATE_NOTE,
    key !== 'vorp' && `Sorts players with ${ADVANCED_MINUTES}+ minutes a game; the rest come last.`,
  ]
    .filter(Boolean)
    .join(' '),
  isHighlight: key === 'bpm',
  value: (row) => (row.isRegular || key === 'vorp' ? row.advanced?.[key] : null),
  render: (row) =>
    isSigned ? formatSigned(row.advanced?.[key], 1) : formatDecimal(row.advanced?.[key]),
}));
