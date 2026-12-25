// What a season chart shows at each width. Below MEDIUM_WIDTH labels are short and stats
// few; the full set of stats needs WIDE_WIDTH.
export const MEDIUM_WIDTH = 600;
export const WIDE_WIDTH = 900;

/**
 * The columns to the right of the chart, for a `mode` of none, main or full. A column's
 * `level` is when it appears:
 * 1 always, 2 with the main stats on medium charts or all stats on narrow ones,
 * 3 with all stats on wide charts.
 */
export function pickColumns(columns, width, mode) {
  if (mode === 'none') return [];
  const isNarrow = width < MEDIUM_WIDTH;
  let level = isNarrow ? 1 : 2;
  if (mode === 'full') level = isNarrow ? 2 : width < WIDE_WIDTH ? 2 : 3;
  const shown = columns.filter((column) => column.level <= level);
  if (!isNarrow) return shown;
  // Phones have room for three beside a readable chart, the ones they always show first.
  return shown
    .filter((column) => column.highlight)
    .sort((a, b) => a.level - b.level)
    .slice(0, 3);
}
