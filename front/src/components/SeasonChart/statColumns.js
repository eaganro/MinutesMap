import {
  formatDecimal,
  formatMinutes,
  formatPercent,
  formatSigned,
  signClass,
} from '../../domain/season/box';

const PM_COLUMN = {
  key: 'pm',
  label: '+/-',
  level: 2,
  toneOf: (values) => signClass(values?.pmValue),
};

const MAIN_COLUMNS = [
  { key: 'min', label: 'MIN', level: 2 },
  { key: 'pts', label: 'PTS', level: 1, highlight: true },
  { key: 'reb', label: 'REB', level: 2, highlight: true },
  { key: 'ast', label: 'AST', level: 2, highlight: true },
  { key: 'stl', label: 'STL', level: 3 },
  { key: 'blk', label: 'BLK', level: 3 },
  { key: 'to', label: 'TO', level: 3 },
  { key: 'fg', label: 'FG', level: 3 },
  { key: 'tp', label: '3P', level: 3 },
  { key: 'ft', label: 'FT', level: 3 },
  PM_COLUMN,
];

export const GAME_COLUMNS = MAIN_COLUMNS;

export const PERFORMANCE_COLUMNS = [
  { key: 'score', label: 'GmSc', level: 2, title: 'Game score: one number for the whole line' },
  ...MAIN_COLUMNS,
];

export const ROTATION_COLUMNS = [
  { key: 'gp', label: 'GP', level: 2, title: 'Games played, of the games shown' },
  { key: 'min', label: 'MIN', level: 1, highlight: true },
  { key: 'pts', label: 'PTS', level: 2, highlight: true },
  { key: 'reb', label: 'REB', level: 2 },
  { key: 'ast', label: 'AST', level: 2 },
  { key: 'stl', label: 'STL', level: 3 },
  { key: 'blk', label: 'BLK', level: 3 },
  { key: 'to', label: 'TO', level: 3 },
  { key: 'fg', label: 'FG%', level: 3 },
  { key: 'tp', label: '3P%', level: 3 },
  { key: 'ft', label: 'FT%', level: 3 },
  PM_COLUMN,
];

/** One game's line. */
export const toGameCells = (box) => ({
  min: formatMinutes(box.seconds),
  pts: box.pts,
  reb: box.reb,
  ast: box.ast,
  stl: box.stl,
  blk: box.blk,
  to: box.to,
  fg: `${box.fgm}-${box.fga}`,
  tp: `${box.tpm}-${box.tpa}`,
  ft: `${box.ftm}-${box.fta}`,
  pm: formatSigned(box.pm),
  pmValue: box.pm,
});

/** Averages over several games. */
export const toAverageCells = (box) => ({
  min: formatDecimal(box.seconds / 60),
  pts: formatDecimal(box.pts),
  reb: formatDecimal(box.reb),
  ast: formatDecimal(box.ast),
  stl: formatDecimal(box.stl),
  blk: formatDecimal(box.blk),
  to: formatDecimal(box.to),
  fg: formatPercent(box.fgm, box.fga),
  tp: formatPercent(box.tpm, box.tpa),
  ft: formatPercent(box.ftm, box.fta),
  pm: formatSigned(box.pm, 1),
  pmValue: box.pm,
});
