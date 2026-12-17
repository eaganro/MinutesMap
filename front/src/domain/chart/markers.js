import {
  getEventType,
  getFreeThrowAttempt,
  getFreeThrowRingRatio,
  isFreeThrowAction,
  isThreePointAction,
  isMissDescription,
} from '../events/classification';

export const EVENT_TYPES = {
  point: {
    label: 'Point',
    colorVar: '--event-point',
    fallback: '#F59E0B',
    shape: 'circle',
  },
  miss: {
    label: 'Miss',
    colorVar: '--event-miss',
    fallback: '#475569',
    shape: 'cross',
  },
  rebound: {
    label: 'Rebound',
    colorVar: '--event-rebound',
    fallback: '#2563EB',
    shape: 'diamond',
  },
  assist: {
    label: 'Assist',
    colorVar: '--event-assist',
    fallback: '#059669',
    shape: 'chevron',
  },
  turnover: {
    label: 'Turnover',
    colorVar: '--event-turnover',
    fallback: '#DC2626',
    shape: 'triangleDown',
  },
  block: {
    label: 'Block',
    colorVar: '--event-block',
    fallback: '#7C3AED',
    shape: 'square',
  },
  steal: {
    label: 'Steal',
    colorVar: '--event-steal',
    fallback: '#0891B2',
    shape: 'triangleUp',
  },
  foul: {
    label: 'Foul',
    colorVar: '--event-foul',
    fallback: '#111827',
    shape: 'hexagon',
  },
};

const EXCLUDED_ACTION_TYPES = new Set(['substitution', 'jump ball', 'jumpball', 'violation']);
const ONE_OF_ONE = /\b(?:ft|free throw)\b\s*1\s*(?:of|\/)\s*1/i;

// Pair only events from the same player's row. A technical at the same clock
// must not turn every free throw into an and-one.
export function buildRowMarkers(actions, scale, period = null) {
  const shots = new Set();
  const singles = new Set();
  const shapes = [];
  const rings = [];
  for (const action of actions || []) {
    if (period !== null && Number(action.period) !== period) continue;
    const { actionType, description, result, subType, clock } = action;
    if (EXCLUDED_ACTION_TYPES.has(String(actionType).toLowerCase())) continue;
    const key = `${action.period}|${clock}`;
    const x = scale.atAction(action);
    if (isFreeThrowAction(description, actionType)) {
      const single = ONE_OF_ONE.test(`${subType || ''} ${description || ''}`);
      if (single) singles.add(key);
      rings.push({ action, key, x, single, eventType: 'free-throw' });
    } else {
      const eventType = getEventType(description, actionType, result);
      if (!eventType) continue;
      if (eventType === 'point') shots.add(key);
      shapes.push({
        action,
        key,
        x,
        eventType,
        is3PT: isThreePointAction(description, actionType),
      });
    }
  }
  // Rings paint over baskets even when the feed lists the free throw first.
  return [...shapes, ...rings].map((marker) => {
    const isAnd1 = marker.eventType === 'free-throw' && marker.single && shots.has(marker.key);
    const andOneBasket = marker.eventType === 'point' && singles.has(marker.key);
    return {
      ...marker,
      isAnd1,
      sizeScale: andOneBasket ? 0.88 : 1,
      dotScale: andOneBasket ? 0.5 : 0.6,
    };
  });
}

export function getRingGeometry(size, description, subType, isAnd1) {
  const isMiss = isMissDescription(description);
  const strokeWidth = Math.max(1, size * 0.2);
  const { attempt, total } = getFreeThrowAttempt(description, subType);
  const ringRatio = isAnd1 ? 1.15 : getFreeThrowRingRatio(attempt, total);
  let ringRadius = size * ringRatio;
  if (!isAnd1 && total > 1 && attempt === 1) {
    ringRadius = Math.max(0.5, ringRadius - strokeWidth / 2);
  }
  return { isMiss, strokeWidth, ringRadius };
}

export const getShapePoints = (shape, cx, cy, size) => {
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
