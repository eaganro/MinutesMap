// Totals, averages and formatting for the season files' box scores: {seconds, pts, fgm, ...}.
export const COUNTED_STATS = [
  'seconds',
  'pts',
  'fgm',
  'fga',
  'tpm',
  'tpa',
  'ftm',
  'fta',
  'oreb',
  'dreb',
  'reb',
  'ast',
  'stl',
  'blk',
  'to',
  'pf',
  'pm',
];

const toNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Seconds from "35:56"; a live box score can also send "PT35M56.00S". */
export function parseMinutes(value) {
  const match = /^(?:PT)?(\d+)[:M](\d+(?:\.\d+)?)S?$/.exec(String(value ?? '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

/** One game's box score with every counted stat as a number. */
export function normalizeBox(box = {}) {
  const normalized = Object.fromEntries(COUNTED_STATS.map((key) => [key, toNumber(box?.[key])]));
  normalized.seconds = toNumber(box?.secondsExact) || normalized.seconds || parseMinutes(box?.min);
  if (box?.reb === undefined) normalized.reb = normalized.oreb + normalized.dreb;
  return normalized;
}

export function sumBoxes(boxes) {
  const total = Object.fromEntries(COUNTED_STATS.map((key) => [key, 0]));
  for (const box of boxes) {
    const normalized = normalizeBox(box);
    for (const key of COUNTED_STATS) total[key] += normalized[key];
  }
  return total;
}

export function scaleBox(total, factor) {
  return Object.fromEntries(COUNTED_STATS.map((key) => [key, total[key] * factor]));
}

export const averageBoxes = (boxes) =>
  boxes.length ? scaleBox(sumBoxes(boxes), 1 / boxes.length) : null;

/** John Hollinger's game score: one number for a box-score line. */
export function getGameScore(box) {
  const b = normalizeBox(box);
  return (
    b.pts +
    0.4 * b.fgm -
    0.7 * b.fga -
    0.4 * (b.fta - b.ftm) +
    0.7 * b.oreb +
    0.3 * b.dreb +
    b.stl +
    0.7 * b.ast +
    0.7 * b.blk -
    0.4 * b.pf -
    b.to
  );
}

/** "4.2", with no minus left on a number that rounds to zero. */
export const formatDecimal = (value, digits = 1) =>
  Number.isFinite(value) ? value.toFixed(digits).replace(/^-(?=[0.]+$)/, '') : '–';

/** "+4.2", "-3.0", "0.0": the sign follows the rounded number. */
export function formatSigned(value, digits = 0) {
  if (!Number.isFinite(value)) return '–';
  const text = Math.abs(value).toFixed(digits);
  if (Number(text) === 0) return text;
  return `${value > 0 ? '+' : '-'}${text}`;
}

export const formatPercent = (made, attempted) =>
  attempted > 0 ? ((made / attempted) * 100).toFixed(1) : '–';

/** "35:03". */
export function formatMinutes(seconds) {
  const rounded = Math.round(toNumber(seconds));
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

/** CSS class for a plus-minus or margin. */
export const signClass = (value) =>
  value > 0 ? 'isPositive' : value < 0 ? 'isNegative' : undefined;
