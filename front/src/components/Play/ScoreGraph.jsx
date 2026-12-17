import { useId, useMemo } from 'react';
import { getSecondsElapsed } from '../../helpers/playTimeline';
import { createTimeScale, buildScorePoints } from '../../domain/chart/timeline';

const EMPTY_GRAPH = { pospoints: '', negpoints: '', edgepoints: '' };

export default function ScoreGraph({
  scoreTimeline,
  lastAction,
  width,
  leftMargin,
  timelineWindow,
  maxY,
  showScoreDiff,
  awayColor,
  homeColor,
  awayLineColor,
  homeLineColor,
  startScoreDiff = 0,
  // How far short of the top (and, for the other team, the bottom) the biggest lead
  // stops: the period buttons' band on phones.
  edgeY = 0,
}) {
  const clipId = useId();
  const leadScale = 300 - edgeY;
  const { pospoints, negpoints, edgepoints } = useMemo(() => {
    if (!showScoreDiff) {
      return EMPTY_GRAPH;
    }

    const points = buildScorePoints({
      scale: createTimeScale(timelineWindow, width, leftMargin),
      scoreTimeline,
      startScoreDiff,
      baselineY: 300,
      halfHeight: leadScale,
      maxY,
      endAtSeconds: lastAction ? getSecondsElapsed(lastAction.period, lastAction.clock) : undefined,
    });
    if (!points.length) return EMPTY_GRAPH;
    // Close each fill on the baseline while keeping the edge continuous across ties.
    const fillPoints = (clamp) =>
      [
        `${leftMargin},300`,
        ...points.map(({ x, y }) => `${x},${clamp(300, y)}`),
        `${points.at(-1).x},300`,
      ].join(' ');
    return {
      pospoints: fillPoints(Math.min),
      negpoints: fillPoints(Math.max),
      edgepoints: points.map(({ x, y }) => `${x},${y}`).join(' '),
    };
  }, [
    scoreTimeline,
    lastAction,
    width,
    leftMargin,
    maxY,
    showScoreDiff,
    timelineWindow,
    startScoreDiff,
    leadScale,
  ]);

  if (!showScoreDiff) {
    return null;
  }

  // Each team's colour only on its side of the baseline; the band around the
  // baseline is left out so a tied stretch doesn't paint over it.
  const awayClipId = `${clipId}-away`;
  const homeClipId = `${clipId}-home`;
  const hasEdge = Boolean(edgepoints && awayLineColor && homeLineColor);
  const edgePath = hasEdge ? `M${edgepoints.split(' ').join('L')}` : '';

  return (
    <>
      <polyline points={pospoints} style={{ fill: awayColor }} />
      <polyline points={negpoints} style={{ fill: homeColor }} />
      {hasEdge && (
        <>
          <clipPath id={awayClipId}>
            <rect x={leftMargin} y={0} width={width} height={299} />
          </clipPath>
          <clipPath id={homeClipId}>
            <rect x={leftMargin} y={301} width={width} height={299} />
          </clipPath>
          <path
            d={edgePath}
            className="playScoreEdge"
            clipPath={`url(#${awayClipId})`}
            style={{ stroke: awayLineColor }}
          />
          <path
            d={edgePath}
            className="playScoreEdge"
            clipPath={`url(#${homeClipId})`}
            style={{ stroke: homeLineColor }}
          />
        </>
      )}
    </>
  );
}
