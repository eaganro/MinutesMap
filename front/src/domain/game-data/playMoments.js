import { getSecondsElapsed } from '../../helpers/playTimeline';

// A point in the game used to decide who was on the floor for a score: period, seconds
// elapsed, then the play order the poller saves on score changes and on stint edges set by
// substitutions. The order only separates plays at the same clock, such as a substitution
// between two free throws.
//
// Gamepacks from before the play order was saved have none. A score without one sorts before,
// and a stint edge without one after, everything else at its clock: a score at a
// substitution's clock then goes to the player going out, as the box score usually has it.

const toPeriod = (value) => Number(value) || 0;

export const getScoreMoment = (entry) => ({
  period: toPeriod(entry?.period),
  elapsed: getSecondsElapsed(entry?.period, entry?.clock),
  order: Number.isFinite(entry?.order) ? entry.order : -Infinity,
});

export const getEdgeMoment = (period, clock, order) => ({
  period: toPeriod(period),
  elapsed: getSecondsElapsed(period, clock),
  order: Number.isFinite(order) ? order : Infinity,
});

export const compareMoments = (a, b) => {
  if (a.period !== b.period) return a.period - b.period;
  if (a.elapsed !== b.elapsed) return a.elapsed - b.elapsed;
  if (a.order === b.order) return 0;
  return a.order < b.order ? -1 : 1;
};

// A stint's on-court span, from just after its start to its end inclusive. Null when the
// stint has no end yet or an unreadable clock.
export const getStintSpan = (segment) => {
  if (!segment?.start || !segment?.end) return null;
  const start = getEdgeMoment(segment.period, segment.start, segment.startOrder);
  const end = getEdgeMoment(segment.period, segment.end, segment.endOrder);
  if (!Number.isFinite(start.elapsed) || !Number.isFinite(end.elapsed)) return null;
  return compareMoments(start, end) <= 0 ? { start, end } : { start: end, end: start };
};

export const isMomentInSpan = (moment, span) =>
  compareMoments(moment, span.start) > 0 && compareMoments(moment, span.end) <= 0;
