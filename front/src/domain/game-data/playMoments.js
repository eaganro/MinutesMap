import { getPeriodStartSeconds, getSecondsElapsed } from '../../helpers/playTimeline';

// A point in the game used to decide who was on the floor for a score: period, seconds
// elapsed, then the play order the poller saves on score changes and on stint edges set by
// substitutions. The order only separates plays at the same clock, such as a substitution
// between two free throws.
//
// In older gamepacks, same-clock scores belong to the outgoing player. At the
// opening clock, apply unordered lineup changes first so the starters get the point.
// Explicit play orders still decide substitutions between free throws.
const toPeriod = (value) => Number(value) || 0;

export const getScoreMoment = (entry) => ({
  period: toPeriod(entry?.period),
  elapsed: getSecondsElapsed(entry?.period, entry?.clock),
  order: Number.isFinite(entry?.order) ? entry.order : 0,
});

export const getEdgeMoment = (period, clock, order) => {
  const elapsed = getSecondsElapsed(period, clock);
  const fallback = elapsed === getPeriodStartSeconds(period) ? -Infinity : Infinity;
  return { period: toPeriod(period), elapsed, order: Number.isFinite(order) ? order : fallback };
};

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

const parseScoreValue = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

// Compute point changes in scoreboard order first. Only then attribute free
// throws to the lineups at their fouls. A technical between two attempts
// can make attribution order different from the order of the running scores.
export function buildPlusMinusEvents(scoreTimeline) {
  const scores = [];
  for (const entry of scoreTimeline || []) {
    if (!entry) continue;
    const home = parseScoreValue(entry.homeScore ?? entry.home);
    const away = parseScoreValue(entry.awayScore ?? entry.away);
    if (home === null || away === null) continue;
    const moment = getScoreMoment({
      period: entry.quarter ?? entry.period,
      clock: entry.time ?? entry.clock,
      order: entry.order,
    });
    if (!moment.period || !Number.isFinite(moment.elapsed)) continue;
    scores.push({ moment, diff: home - away, foulOrder: entry.foulOrder });
  }
  scores.sort((a, b) => compareMoments(a.moment, b.moment));
  let previous = 0;
  const events = scores.map(({ moment, diff, foulOrder }) => {
    const delta = diff - previous;
    previous = diff;
    if (Number.isFinite(foulOrder) && foulOrder < moment.order) moment.order = foulOrder;
    return { moment, delta };
  });
  return events.sort((a, b) => compareMoments(a.moment, b.moment));
}
