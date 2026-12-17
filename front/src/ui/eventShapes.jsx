import { EVENT_TYPES, getShapePoints, getRingGeometry } from '../domain/chart/markers';

export { EVENT_TYPES };

function getColor(config) {
  return `var(${config.colorVar}, ${config.fallback})`;
}

export function renderFreeThrowRing({
  cx,
  cy,
  size,
  key,
  description,
  subType,
  isAnd1 = false,
  actionNumber = null,
  className = '',
}) {
  const { isMiss, strokeWidth, ringRadius } = getRingGeometry(size, description, subType, isAnd1);
  const ringColor = isMiss ? 'var(--event-miss, #475569)' : 'var(--event-point, #F59E0B)';
  const dataAttrs =
    actionNumber !== null
      ? {
          ...(actionNumber !== null ? { 'data-action-number': actionNumber } : {}),
          'data-event-type': 'free-throw',
          style: { cursor: 'pointer' },
        }
      : {};

  return (
    <circle
      key={key}
      cx={cx}
      cy={cy}
      r={ringRadius}
      fill="transparent"
      stroke={ringColor}
      strokeWidth={strokeWidth}
      pointerEvents="all"
      className={className || undefined}
      {...dataAttrs}
    />
  );
}

export function renderEventShape(
  eventType,
  cx,
  cy,
  size,
  key,
  is3PT = false,
  actionNumber = null,
  markerScaleOverride = null,
  className = '',
) {
  const config = EVENT_TYPES[eventType];
  if (!config) return null;

  const color = getColor(config);
  const { shape } = config;
  const s = size;

  const dataAttrs =
    actionNumber !== null
      ? {
          ...(actionNumber !== null ? { 'data-action-number': actionNumber } : {}),
          'data-event-type': eventType,
          style: { cursor: 'pointer' },
        }
      : {};

  const markerColor = 'var(--event-3pt-marker, #DC2626)';
  const markerRadius = s * (markerScaleOverride ?? 0.6);
  const shapeClassName = !is3PT && className ? className : undefined;
  const shapeDataAttrs = is3PT ? {} : dataAttrs;

  const wrapWith3PT = (mainShape) => {
    if (!is3PT) return mainShape;
    return (
      <g key={key} className={className || undefined} {...dataAttrs}>
        {mainShape}
        <circle
          cx={cx}
          cy={cy}
          r={markerRadius}
          fill={markerColor}
          style={{ pointerEvents: 'none' }}
        />
      </g>
    );
  };

  const vertices = getShapePoints(shape, cx, cy, s);
  const attrs = { fill: color, className: shapeClassName, ...shapeDataAttrs };
  if (!vertices) return wrapWith3PT(<circle key={key} cx={cx} cy={cy} r={s} {...attrs} />);
  if (shape === 'square') {
    const { x, y } = vertices[0];
    return wrapWith3PT(
      <rect
        key={key}
        x={x}
        y={y}
        width={vertices[2].x - x}
        height={vertices[2].y - y}
        {...attrs}
      />,
    );
  }
  const points = vertices.map(({ x, y }) => `${x},${y}`).join(' ');
  if (shape === 'cross') return wrapWith3PT(<path key={key} d={`M${points}Z`} {...attrs} />);
  return wrapWith3PT(<polygon key={key} points={points} {...attrs} />);
}

export function renderRowMarker(marker, cy, size, key, actionNumber = null, className = '') {
  const { action, x, eventType, is3PT, sizeScale, dotScale, isAnd1 } = marker;
  if (eventType === 'free-throw')
    return renderFreeThrowRing({
      cx: x,
      cy,
      size,
      key,
      description: action.description,
      subType: action.subType,
      isAnd1,
      actionNumber,
      className,
    });
  return renderEventShape(
    eventType,
    x,
    cy,
    size * sizeScale,
    key,
    is3PT,
    actionNumber,
    dotScale,
    className,
  );
}

export function LegendShape({ eventType, size = 12, is3PT = false }) {
  const config = EVENT_TYPES[eventType];
  if (!config) return null;

  const padding = 2;
  const viewSize = size + padding * 2;
  const center = viewSize / 2;

  return (
    <svg
      width={viewSize}
      height={viewSize}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      {renderEventShape(eventType, center, center, size / 2, 'legend-shape', is3PT)}
    </svg>
  );
}
