import { useMemo } from 'react';
import {
  compareMoments,
  buildPlusMinusEvents,
  getStintSpan,
} from '../../../domain/game-data/playMoments';
import { getPeriodStartSeconds } from '../../../helpers/playTimeline';

// Home minus away after every score up to and including `moment` (0 before the first).
const buildScoreLookup = (scoreTimeline) => {
  let diff = 0;
  const entries = buildPlusMinusEvents(scoreTimeline).map(({ moment, delta }) => {
    diff += delta;
    return { moment, diff };
  });
  const getDiffAt = (moment) => {
    let low = 0;
    let high = entries.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (compareMoments(entries[mid].moment, moment) <= 0) low = mid + 1;
      else high = mid;
    }
    return low > 0 ? entries[low - 1].diff : 0;
  };
  return { getDiffAt };
};

const normalizePlayerSpans = (playerTimeline) => {
  const spansByPeriod = new Map();

  Object.entries(playerTimeline || {}).forEach(([player, segments]) => {
    (segments || []).forEach((segment) => {
      if (!segment || typeof segment !== 'object') return;
      const span = getStintSpan({
        period: segment.quarter ?? segment.period,
        start: segment.start,
        end: segment.end,
        startOrder: segment.startOrder,
        endOrder: segment.endOrder,
      });
      if (!span || !span.start.period) return;
      const { period } = span.start;
      if (!spansByPeriod.has(period)) spansByPeriod.set(period, []);
      spansByPeriod.get(period).push({ player, ...span });
    });
  });

  return spansByPeriod;
};

const uniqueSortedMoments = (moments) => {
  const sorted = [...moments].sort(compareMoments);
  return sorted.filter((moment, i) => i === 0 || compareMoments(sorted[i - 1], moment) !== 0);
};

const buildLineupsForTeam = (playerTimeline, scoreLookup, isHome) => {
  if (!playerTimeline || typeof playerTimeline !== 'object') return [];
  const spansByPeriod = normalizePlayerSpans(playerTimeline);
  if (!spansByPeriod.size) return [];

  const lineupMap = new Map();

  spansByPeriod.forEach((spans, period) => {
    const periodStart = getPeriodStartSeconds(period);
    const boundaries = uniqueSortedMoments([
      { period, elapsed: periodStart, order: -Infinity },
      ...spans.flatMap((span) => [span.start, span.end]),
    ]);
    if (boundaries.length < 2) return;

    for (let i = 0; i < boundaries.length - 1; i += 1) {
      const intervalStart = boundaries[i];
      const intervalEnd = boundaries[i + 1];
      const duration = intervalEnd.elapsed - intervalStart.elapsed;
      const delta = scoreLookup.getDiffAt(intervalEnd) - scoreLookup.getDiffAt(intervalStart);
      // Substitutions at one clock in several plays leave in-between lineups with no time;
      // they only count if a score landed between them, such as a free throw.
      if (duration <= 0 && delta === 0) continue;

      const playersOn = spans
        .filter(
          (span) =>
            compareMoments(span.start, intervalStart) <= 0 &&
            compareMoments(span.end, intervalEnd) >= 0,
        )
        .map((span) => span.player);

      const players = [...new Set(playersOn)].sort((a, b) => a.localeCompare(b));
      const key = players.join(' | ');
      const plusMinus = isHome ? delta : -delta;

      if (!lineupMap.has(key)) {
        lineupMap.set(key, {
          key,
          players,
          seconds: 0,
          plusMinus: 0,
        });
      }
      const current = lineupMap.get(key);
      current.seconds += Math.max(0, duration);
      current.plusMinus += plusMinus;
    }
  });

  return Array.from(lineupMap.values());
};

export function useLineupStats({
  awayPlayerTimeline,
  homePlayerTimeline,
  scoreTimeline,
  numPeriods,
}) {
  return useMemo(() => {
    if (!awayPlayerTimeline && !homePlayerTimeline) {
      return { away: [], home: [] };
    }
    const scoreLookup = buildScoreLookup(scoreTimeline);
    return {
      away: buildLineupsForTeam(awayPlayerTimeline, scoreLookup, false),
      home: buildLineupsForTeam(homePlayerTimeline, scoreLookup, true),
    };
  }, [awayPlayerTimeline, homePlayerTimeline, scoreTimeline, numPeriods]);
}
