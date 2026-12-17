import { createTimeScale, buildPeriods } from '../../domain/chart/timeline';

// About half the width of a "Q1" label, plus a little air.
const PERIOD_LABEL_HALF_WIDTH = 11;
// A period with less room than this on screen, like a live one that has just
// started, goes unlabelled.
const MIN_LABELLED_PERIOD_WIDTH = 2 * PERIOD_LABEL_HALF_WIDTH;

const getPeriodLabel = (period) => (period <= 4 ? `Q${period}` : `O${period - 4}`);

export default function TimelineGrid({
  width,
  leftMargin,
  timelineWindow,
  numQs,
  isQuarterView,
  activePeriodLabel,
  // Without a name column the first period label can sit on the team name, so labels
  // stay to the right of this x.
  labelMinX = 0,
  // Off when the period buttons sit in the top band instead (phones); the separators
  // then start below them, at lineTop.
  showPeriodLabels = true,
  lineTop = 6,
}) {
  const clearLabelX = (x) => Math.max(x, labelMinX + PERIOD_LABEL_HALF_WIDTH);
  const totalPeriods = Number.isFinite(Number(numQs)) && Number(numQs) > 0 ? Number(numQs) : 4;
  const scale = createTimeScale(timelineWindow, width, leftMargin);

  const timelineElements = [
    <line
      key="baseline"
      x1={0}
      y1={300}
      x2={leftMargin + width}
      y2={300}
      className="playGridBaseline"
    />,
  ];

  for (const { period, x1, x2, center } of buildPeriods(scale, { start: 1, end: totalPeriods })) {
    if (x1 > leftMargin) {
      timelineElements.push(
        <line
          key={`q${period - 1}`}
          x1={x1}
          y1={lineTop}
          x2={x1}
          y2={594}
          className="playGridPeriodLine"
        />,
      );
    }

    if (!showPeriodLabels) continue;
    const label = isQuarterView ? activePeriodLabel : getPeriodLabel(period);
    if (!label || x2 - x1 < MIN_LABELLED_PERIOD_WIDTH) continue;
    timelineElements.push(
      <text
        key={`label-${period}`}
        x={clearLabelX(center)}
        y={16}
        textAnchor="middle"
        className="playGridPeriodLabel"
      >
        {label}
      </text>,
    );
  }

  return <>{timelineElements}</>;
}
