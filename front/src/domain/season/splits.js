import { countRecord } from './standings';
import { averageBoxes } from './box';

const MONTHS = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const monthName = (month) => MONTHS.format(new Date(`${month}-15T12:00:00Z`));

/**
 * Averages over slices of a season: home and away, wins and losses, recent games and each
 * month. `games` are finished games in date order as {date, isHome, result, box}. A slice
 * that is empty or the whole season is left out.
 */
export function buildSplits(games) {
  const months = [...new Set(games.map((game) => game.date.slice(0, 7)))];
  const slices = [
    ['Home', games.filter((game) => game.isHome)],
    ['Away', games.filter((game) => !game.isHome)],
    ['Wins', games.filter((game) => game.result === 'W')],
    ['Losses', games.filter((game) => game.result === 'L')],
    ['Last 5', games.slice(-5)],
    ['Last 10', games.slice(-10)],
    ...months.map((month) => [
      monthName(month),
      games.filter((game) => game.date.startsWith(month)),
    ]),
  ].filter(([, slice]) => slice.length && slice.length < games.length);
  return [['Season', games], ...slices].map(([label, slice]) => ({
    label,
    games: slice.length,
    record: countRecord(slice),
    averages: averageBoxes(slice.map((game) => game.box)),
  }));
}
