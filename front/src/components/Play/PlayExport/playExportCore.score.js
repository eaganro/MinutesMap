import { createTimeScale, buildScorePoints } from '../../../domain/chart/timeline';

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
  const edgePoints = buildScorePoints({
    scale: createTimeScale(timelineWindow, chartWidth, chartLeft),
    scoreTimeline,
    startScoreDiff,
    baselineY,
    halfHeight: chartHeight / 2,
    maxY,
    endAtLastScore,
    endAtSeconds,
    dropToBaseline: true,
  });
  if (!edgePoints.length) return;
  for (let i = 1; i < edgePoints.length; i++) {
    const { x, y } = edgePoints[i - 1];
    const width = edgePoints[i].x - x;
    if (width <= 0 || y === baselineY) continue;
    ctx.fillStyle = y < baselineY ? awayColor : homeColor;
    ctx.fillRect(x, Math.min(y, baselineY), width, Math.abs(baselineY - y));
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
