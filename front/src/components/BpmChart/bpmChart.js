const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TICK_STEPS = [1, 2, 5, 10, 20, 50];
const MOST_TICKS = 5;
const LABEL_HEIGHT = 15;
// A month's label needs this much before the next one's.
const MONTH_WIDTH = 30;

/** Round values from below the lowest to above the highest, always with 0. */
export function pickTicks(lowest, highest) {
  const [low, high] = [Math.min(0, lowest), Math.max(0, highest)];
  const step =
    TICK_STEPS.find((size) => Math.ceil(high / size) - Math.floor(low / size) <= MOST_TICKS) ||
    TICK_STEPS.at(-1);
  const first = Math.floor(low / step);
  const count = Math.max(1, Math.ceil(high / step) - first);
  return Array.from({ length: count + 1 }, (_, index) => (first + index) * step || 0);
}

function findMonths(points, step, width) {
  const months = [];
  points.forEach(({ row }, index) => {
    const month = Number(row.date.slice(5, 7)) - 1;
    if (index && Number(points[index - 1].row.date.slice(5, 7)) - 1 === month) return;
    months.push({ label: MONTHS[month], x: index * step });
  });
  // A month of a game or two gives way to the one after it.
  return months.filter(({ x }, index) => (months[index + 1]?.x ?? width + 20) - x >= MONTH_WIDTH);
}

/** Where everything on the BPM chart goes, in pixels from the top left of its plot. */
export function buildBpmChart(points, { width, height }) {
  const values = points.flatMap(({ recent, season }) => [recent, season]);
  const tickValues = pickTicks(Math.min(...values), Math.max(...values));
  const [bottom, top] = [tickValues[0], tickValues.at(-1)];
  const yOf = (value) => ((top - value) / (top - bottom)) * height;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const trace = (key, list = points.map((_, index) => index)) =>
    list
      .map((index) => `${(index * step).toFixed(1)},${yOf(points[index][key]).toFixed(1)}`)
      .join('L');
  const backwards = points.map((_, index) => points.length - 1 - index);

  const indexOf = (isBetter) =>
    points.reduce(
      (best, { recent }, index) => (isBetter(recent, points[best].recent) ? index : best),
      0,
    );
  const high = indexOf((a, b) => a > b);
  const low = indexOf((a, b) => a < b);
  const extremes = [
    [high, -8],
    [low, 16],
  ]
    // The last point has a label of its own.
    .filter(([index]) => index < points.length - 1)
    .map(([index, offset]) => {
      const [x, y] = [index * step, yOf(points[index].recent)];
      const anchor = x < 14 ? 'start' : x > width - 14 ? 'end' : 'middle';
      return { index, x, y, labelX: x, labelY: y + offset, anchor };
    });

  // The labels at the right end move apart where the lines end close together.
  const last = points.at(-1);
  const [recentY, seasonY] = [yOf(last.recent), yOf(last.season)];
  const push = Math.max(0, LABEL_HEIGHT - Math.abs(recentY - seasonY)) / 2;
  const isRecentAbove = last.recent >= last.season;
  const endLabels = {
    recent: recentY + (isRecentAbove ? -push : push) + 4,
    season: seasonY + (isRecentAbove ? push : -push) + 4,
  };

  return {
    height,
    step,
    yOf,
    high,
    low,
    extremes,
    endLabels,
    ticks: tickValues.map((value) => ({ value, y: yOf(value) })),
    months: findMonths(points, step, width),
    recentPath: `M${trace('recent')}`,
    seasonPath: `M${trace('season')}`,
    gapPath: `M${trace('recent')}L${trace('season', backwards)}Z`,
  };
}
