import { isMissDescription } from '../../../domain/events/classification';
import { EVENT_TYPES } from '../../../ui/eventShapes.jsx';
import { getCssVar } from './playExportCore.style';

const FREE_THROW_PATTERN = /\b(?:ft|free throw)\b\s*(\d+)\s*(?:of|\/)\s*(\d+)/i;
const FREE_THROW_ONE_OF_ONE_PATTERN = /\b(?:ft|free throw)\b\s*1\s*(?:of|\/)\s*1/i;

const getFreeThrowAttempt = (description, subType) => {
  const text = `${subType || ''} ${description || ''}`;
  const match = text.match(FREE_THROW_PATTERN);
  if (!match) {
    return { attempt: 1, total: 1 };
  }
  return { attempt: Number(match[1]), total: Number(match[2]) };
};

const getFreeThrowRingRatio = (attempt, total) => {
  if (total <= 1) return 0.8;
  if (attempt === 1) return 0.6;
  if (attempt === 2) return 0.8;
  return 1.1;
};

export const isOneOfOneFreeThrow = (action) => {
  const text = `${action?.subType || ''} ${action?.description || ''}`;
  return FREE_THROW_ONE_OF_ONE_PATTERN.test(text);
};

const tracePolygon = (ctx, points) => {
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
};

const getShapePoints = (shape, cx, cy, size) => {
  switch (shape) {
    case 'cross': {
      const t = size * 0.35;
      return [
        { x: cx - size, y: cy - size + t },
        { x: cx - t, y: cy },
        { x: cx - size, y: cy + size - t },
        { x: cx - size + t, y: cy + size },
        { x: cx, y: cy + t },
        { x: cx + size - t, y: cy + size },
        { x: cx + size, y: cy + size - t },
        { x: cx + t, y: cy },
        { x: cx + size, y: cy - size + t },
        { x: cx + size - t, y: cy - size },
        { x: cx, y: cy - t },
        { x: cx - size + t, y: cy - size },
      ];
    }
    case 'diamond':
      return [
        { x: cx, y: cy - size },
        { x: cx + size, y: cy },
        { x: cx, y: cy + size },
        { x: cx - size, y: cy },
      ];
    case 'chevron':
      return [
        { x: cx - size * 0.6, y: cy - size },
        { x: cx + size, y: cy },
        { x: cx - size * 0.6, y: cy + size },
      ];
    case 'triangleDown':
      return [
        { x: cx, y: cy + size },
        { x: cx - size, y: cy - size * 0.7 },
        { x: cx + size, y: cy - size * 0.7 },
      ];
    case 'triangleUp':
      return [
        { x: cx, y: cy - size },
        { x: cx - size, y: cy + size * 0.7 },
        { x: cx + size, y: cy + size * 0.7 },
      ];
    case 'square': {
      const half = (size * 1.6) / 2;
      return [
        { x: cx - half, y: cy - half },
        { x: cx + half, y: cy - half },
        { x: cx + half, y: cy + half },
        { x: cx - half, y: cy + half },
      ];
    }
    case 'hexagon': {
      const points = [];
      for (let i = 0; i < 6; i += 1) {
        const angle = (i * 60 - 90) * (Math.PI / 180);
        points.push({ x: cx + size * Math.cos(angle), y: cy + size * Math.sin(angle) });
      }
      return points;
    }
    default:
      return null;
  }
};

// The chart's markers: a shape in the event colour, with a red dot for threes. `ringColor`
// adds the chart's 1.5px ring in the surface colour, drawn under the fill like the page's
// `paint-order: stroke`, so overlapping markers stay apart.
export const drawEventShape = (ctx, eventType, cx, cy, size, computedStyle, is3PT, ringColor) => {
  const config = EVENT_TYPES[eventType];
  if (!config) return;
  const color = getCssVar(computedStyle, config.colorVar, config.fallback);
  const markerColor = getCssVar(computedStyle, '--event-3pt-marker', '#DC2626');

  ctx.beginPath();
  const points = getShapePoints(config.shape, cx, cy, size);
  if (points) {
    tracePolygon(ctx, points);
  } else {
    ctx.arc(cx, cy, size, 0, Math.PI * 2);
  }
  if (ringColor) {
    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = color;
  ctx.fill();

  if (is3PT) {
    ctx.fillStyle = markerColor;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
};

export const drawFreeThrowRing = (
  ctx,
  cx,
  cy,
  size,
  description,
  subType,
  computedStyle,
  isAnd1 = false,
) => {
  if (!ctx) return;
  const isMiss = isMissDescription(description);
  const { attempt, total } = getFreeThrowAttempt(description, subType);
  const ringRatio = isAnd1 ? 1.15 : getFreeThrowRingRatio(attempt, total);
  const strokeWidth = Math.max(1, size * 0.2);
  let ringRadius = size * ringRatio;
  if (!isAnd1 && total > 1 && attempt === 1) {
    ringRadius = Math.max(0.5, ringRadius - strokeWidth / 2);
  }
  const ringColor = isMiss
    ? getCssVar(computedStyle, '--event-miss', '#475569')
    : getCssVar(computedStyle, '--event-point', '#F59E0B');
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = strokeWidth;
  ctx.beginPath();
  ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
  ctx.stroke();
};

export const drawFreeThrowLegendRing = (ctx, cx, cy, size, computedStyle, isMiss) => {
  if (!ctx) return;
  const ringColor = isMiss
    ? getCssVar(computedStyle, '--event-miss', '#475569')
    : getCssVar(computedStyle, '--event-point', '#F59E0B');
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = Math.max(1, size * 0.35);
  ctx.beginPath();
  ctx.arc(cx, cy, size, 0, Math.PI * 2);
  ctx.stroke();
};

export const drawScoreLeadIcon = (ctx, cx, cy, size, computedStyle) => {
  if (!ctx) return;
  const color = getCssVar(computedStyle, '--text-secondary', '#6b7280');
  const left = cx - size;
  const top = cy - size;
  const width = size * 2;
  const height = size * 2;
  const px = (value) => left + value * width;
  const py = (value) => top + value * height;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(0.05), py(0.55));
  ctx.lineTo(px(0.28), py(0.3));
  ctx.lineTo(px(0.5), py(0.55));
  ctx.lineTo(px(0.73), py(0.2));
  ctx.lineTo(px(0.95), py(0.42));
  ctx.stroke();

  ctx.globalAlpha = 0.3;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px(0.05), py(0.55));
  ctx.lineTo(px(0.28), py(0.3));
  ctx.lineTo(px(0.5), py(0.55));
  ctx.lineTo(px(0.73), py(0.2));
  ctx.lineTo(px(0.95), py(0.42));
  ctx.lineTo(px(0.95), py(0.9));
  ctx.lineTo(px(0.05), py(0.9));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

export const drawOddsLineIcon = (ctx, cx, cy, size, computedStyle) => {
  if (!ctx) return;
  const color = getCssVar(computedStyle, '--odds-line-color', '#0f766e');
  const left = cx - size;
  const top = cy - size;
  const width = size * 2;
  const height = size * 2;
  const px = (value) => left + value * width;
  const py = (value) => top + value * height;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.22);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px(0.05), py(0.8));
  ctx.lineTo(px(0.32), py(0.63));
  ctx.lineTo(px(0.52), py(0.5));
  ctx.lineTo(px(0.75), py(0.26));
  ctx.lineTo(px(0.95), py(0.12));
  ctx.stroke();
  ctx.restore();
};

export const drawPeriodCaps = (ctx, xStart, xEnd, centerY, color) => {
  if (!ctx) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(xStart, centerY - 6);
  ctx.lineTo(xStart, centerY + 6);
  ctx.moveTo(xEnd, centerY - 6);
  ctx.lineTo(xEnd, centerY + 6);
  ctx.stroke();
  ctx.restore();
};
