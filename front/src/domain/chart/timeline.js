import {
  getSecondsElapsed,
  getPeriodDurationSeconds,
  getPeriodStartSeconds,
} from '../../helpers/playTimeline';
import { clampWinProbability } from '../../helpers/odds';

// Coordinates are in the renderer's logical units. Canvas applies its own pixel scale.
export function createTimeScale(timelineWindow, width, left = 0) {
  const start = timelineWindow?.startSeconds ?? 0;
  const duration = timelineWindow?.durationSeconds ?? 0;
  const atSeconds = (seconds) => {
    if (duration <= 0) return left;
    const ratio = (seconds - start) / duration;
    return left + Math.max(0, Math.min(width, ratio * width));
  };
  const atAction = ({ period, clock }) => atSeconds(getSecondsElapsed(period, clock));
  return { start, duration, left, right: left + width, atSeconds, atAction };
}

// Centre the label on the visible part of a period, including a live partial quarter.
export function buildPeriods(scale, range) {
  const periods = [];
  const first = Number(range?.start);
  const last = Number(range?.end);
  if (scale.duration <= 0 || !Number.isFinite(first) || !Number.isFinite(last)) return periods;
  for (let period = first; period <= last; period++) {
    const start = getPeriodStartSeconds(period);
    const x1 = scale.atSeconds(start);
    const x2 = scale.atSeconds(start + getPeriodDurationSeconds(period));
    if (x2 > x1) periods.push({ period, x1, x2, center: (x1 + x2) / 2 });
  }
  return periods;
}

export function buildStints(timeline, scale, period = null) {
  return (timeline || [])
    .filter((entry) => entry?.end && (period === null || Number(entry.period) === period))
    .map((entry) => {
      const x1 = scale.atSeconds(getSecondsElapsed(entry.period, entry.start));
      const x2 = scale.atSeconds(getSecondsElapsed(entry.period, entry.end));
      return { x1, x2: Number.isFinite(x2) ? x2 : x1 };
    });
}

// Keep both vertices at a step, even for successive plays at the same clock.
function stepTo(points, x, y) {
  points.push({ x, y: points.at(-1).y }, { x, y });
}

export function buildOddsPoints({ scale, oddsTimeline, startOddsProb, lastAction, top, height }) {
  if (scale.duration <= 0) return [];
  const toY = (prob) => top + (1 - prob) * height;
  const initial = clampWinProbability(startOddsProb);
  const points = initial === null ? [] : [{ x: scale.left, y: toY(initial) }];
  for (const entry of oddsTimeline || []) {
    const prob = clampWinProbability(entry?.awayWinProb);
    if (prob === null) continue;
    const x = scale.atAction(entry);
    if (!points.length) points.push({ x, y: toY(prob) });
    else stepTo(points, x, toY(prob));
  }
  if (points.length) {
    const last = points.at(-1);
    const end = lastAction ? scale.atAction(lastAction) : scale.right;
    points.push({ x: Math.max(last.x, end), y: last.y });
  }
  return points;
}

export function buildScorePoints({
  scale,
  scoreTimeline,
  startScoreDiff = 0,
  baselineY,
  halfHeight,
  maxY,
  endAtSeconds,
  endAtLastScore,
  dropToBaseline = false,
}) {
  if (scale.duration <= 0 || maxY <= 0) return [];
  const toY = (diff) => baselineY - (diff / maxY) * halfHeight;
  const points = [{ x: scale.left, y: toY(startScoreDiff) }];
  for (const entry of scoreTimeline || []) {
    const seconds = getSecondsElapsed(entry.period, entry.clock);
    if (seconds < scale.start || seconds > scale.start + scale.duration) continue;
    stepTo(points, scale.atSeconds(seconds), toY(Number(entry.away) - Number(entry.home)));
  }
  const last = points.at(-1);
  const stopAtScore = endAtLastScore && points.length > 1;
  const end = Number.isFinite(endAtSeconds)
    ? Math.max(last.x, scale.atSeconds(endAtSeconds))
    : stopAtScore
      ? last.x
      : scale.right;
  points.push({ x: end, y: last.y });
  if (dropToBaseline && (Number.isFinite(endAtSeconds) || stopAtScore))
    points.push({ x: end, y: baselineY });
  return points;
}
