import { getSecondsElapsed } from '../../../helpers/playTimeline';

export const drawStepScoreDiff = ({
  ctx,
  baselineY,
  chartLeft,
  chartWidth,
  chartHeight,
  maxY,
  startScoreDiff,
  timelineWindow,
  scoreTimeline,
  awayColor,
  homeColor,
  awayLineColor,
  homeLineColor,
  endAtLastScore,
  endAtSeconds,
}) => {
  if (!ctx || !scoreTimeline || !chartWidth || maxY <= 0) return;
  const windowStartSeconds = timelineWindow?.startSeconds ?? 0;
  const windowDurationSeconds = timelineWindow?.durationSeconds ?? 0;
  if (windowDurationSeconds <= 0) return;

  const endX = chartLeft + chartWidth;
  const diffToY = (diff) => baselineY - (diff / maxY) * (chartHeight / 2);
  const steps = [];

  scoreTimeline.forEach((entry) => {
    const elapsed = getSecondsElapsed(entry.period, entry.clock);
    if (elapsed < windowStartSeconds || elapsed > windowStartSeconds + windowDurationSeconds) {
      return;
    }
    const ratio = (elapsed - windowStartSeconds) / windowDurationSeconds;
    const x = chartLeft + ratio * chartWidth;
    steps.push({
      x,
      diff: Number(entry.away) - Number(entry.home),
    });
  });

  let currentDiff = startScoreDiff;
  let currentX = chartLeft;
  // The lead as one stepped line, stroked over the fills as their edge.
  const edgePoints = [{ x: chartLeft, y: diffToY(currentDiff) }];
  const stepEdgeTo = (x, nextDiff) => {
    edgePoints.push({ x, y: diffToY(currentDiff) }, { x, y: diffToY(nextDiff) });
  };

  const drawSegment = (nextX) => {
    if (nextX <= currentX || currentDiff === 0) {
      currentX = nextX;
      return;
    }
    const y = diffToY(currentDiff);
    ctx.fillStyle = currentDiff > 0 ? awayColor : homeColor;
    const top = Math.min(y, baselineY);
    const height = Math.abs(baselineY - y);
    ctx.fillRect(currentX, top, nextX - currentX, height);
    currentX = nextX;
  };

  steps.forEach((step) => {
    const nextX = Math.min(endX, Math.max(chartLeft, step.x));
    drawSegment(nextX);
    stepEdgeTo(nextX, step.diff);
    currentDiff = step.diff;
  });

  const hasSteps = steps.length > 0;
  const lastStepX = hasSteps
    ? Math.min(endX, Math.max(chartLeft, steps[steps.length - 1].x))
    : endX;
  let finalFillEndX = endX;
  let shouldDropToZero = false;
  if (Number.isFinite(endAtSeconds)) {
    const ratio = (endAtSeconds - windowStartSeconds) / windowDurationSeconds;
    finalFillEndX = chartLeft + Math.max(0, Math.min(chartWidth, ratio * chartWidth));
    shouldDropToZero = true;
  } else if (endAtLastScore && hasSteps) {
    finalFillEndX = lastStepX;
    shouldDropToZero = true;
  }
  drawSegment(finalFillEndX);
  if (shouldDropToZero) {
    stepEdgeTo(finalFillEndX, 0);
    currentDiff = 0;
    drawSegment(endX);
  } else {
    edgePoints.push({ x: finalFillEndX, y: diffToY(currentDiff) });
  }

  if (!awayLineColor || !homeLineColor) return;
  // Each team's colour only on its side of the baseline, leaving a band around it so a
  // tied stretch doesn't paint over the baseline.
  const halfHeight = chartHeight / 2;
  const drawEdge = (color, clipTop, clipHeight) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(chartLeft, clipTop, chartWidth, clipHeight);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    edgePoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
    ctx.restore();
  };
  drawEdge(awayLineColor, baselineY - halfHeight, halfHeight - 1);
  drawEdge(homeLineColor, baselineY + 1, halfHeight - 1);
};
