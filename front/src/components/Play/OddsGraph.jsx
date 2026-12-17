import { useMemo } from 'react';
import { createTimeScale, buildOddsPoints } from '../../domain/chart/timeline';

const MID_Y = 300;
const ODDS_LINE_STROKE_WIDTH = 0.5;

export default function OddsGraph({
  oddsTimeline,
  lastAction,
  width,
  leftMargin,
  timelineWindow,
  showOdds,
  startOddsProb = null,
  // Larger on phones, where the period buttons fill the top band.
  edgeY = 10,
}) {
  const points = useMemo(() => {
    if (!showOdds) {
      return '';
    }

    return buildOddsPoints({
      scale: createTimeScale(timelineWindow, width, leftMargin),
      oddsTimeline,
      startOddsProb,
      lastAction,
      top: edgeY,
      height: 2 * (MID_Y - edgeY),
    })
      .map(({ x, y }) => `${x},${y}`)
      .join(' ');
  }, [oddsTimeline, lastAction, width, leftMargin, timelineWindow, showOdds, startOddsProb, edgeY]);

  if (!showOdds || !points) {
    return null;
  }

  return (
    <>
      <line
        x1={leftMargin}
        y1={MID_Y}
        x2={leftMargin + width}
        y2={MID_Y}
        style={{ stroke: 'var(--odds-line-color)', strokeWidth: 0.5, strokeOpacity: 0.2 }}
      />
      <polyline
        points={points}
        fill="none"
        style={{
          stroke: 'var(--odds-line-color)',
          strokeWidth: ODDS_LINE_STROKE_WIDTH,
          strokeLinejoin: 'round',
        }}
      />
    </>
  );
}
