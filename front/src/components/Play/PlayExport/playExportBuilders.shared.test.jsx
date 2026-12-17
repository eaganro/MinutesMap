import { afterEach, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { buildRowMarkers } from '../../../domain/chart/markers';
import { createTimeScale } from '../../../domain/chart/timeline';
import { renderRowMarker } from '../../../ui/eventShapes';
import { createExportCanvasContext, drawPlayerRow } from './playExportBuilders.shared';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [1, 2.5],
  [2, 3],
])('keeps high resolution export at device pixel ratio %s', (ratio, scale) => {
  vi.stubGlobal('devicePixelRatio', ratio);
  const ctx = { scale: vi.fn(), fillRect: vi.fn(), translate: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  const { canvas } = createExportCanvasContext({ contentWidth: 1235, contentHeight: 400 });
  expect(canvas.width).toBe(Math.round(1259 * scale));
  expect(canvas.height).toBe(Math.round(424 * scale));
  expect(ctx.scale).toHaveBeenCalledWith(scale, scale);
});

it('draws the same and-one basket and three-point dot in SVG and Canvas, with rings on top', () => {
  const scale = createTimeScale({ startSeconds: 0, durationSeconds: 720 }, 360, 10);
  const play = { period: 1, clock: '0600.00' };
  const actions = [
    { ...play, actionType: 'freethrow', description: 'FT 1 of 1' },
    { ...play, actionType: '3pt', description: '3PT' },
    { ...play, actionType: 'substitution' },
    { ...play, actionType: 'freethrow', description: 'FT 1 of 2' },
    { ...play, period: 2, actionType: '2pt' },
  ];
  const markers = buildRowMarkers(actions, scale, 1);
  expect(markers.map((m) => m.eventType)).toEqual(['point', 'free-throw', 'free-throw']);
  expect(markers.map((m) => m.isAnd1)).toEqual([false, true, false]);
  const { container } = render(<svg>{markers.map((m, i) => renderRowMarker(m, 14, 4, i))}</svg>);
  const svg = Array.from(container.querySelectorAll('circle'), (circle) =>
    Number(circle.getAttribute('r')),
  );
  const ctx = {
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
  };
  drawPlayerRow({ ctx, scale, actions, period: 1, size: 4, centerY: 14 });
  const arcs = ctx.arc.mock.calls;
  expect(arcs).toHaveLength(4);
  expect(arcs.every(([x, y]) => x === 190 && y === 14)).toBe(true);
  expect(svg.slice(0, 2)).toEqual([3.52, 1.76]);
  expect(arcs.slice(0, 2).map((call) => call[2])).toEqual(svg.slice(0, 2));
  // Canvas uses slightly larger rings for readability in the exported image.
  expect(arcs[2][2]).toBeCloseTo(4 * 1.1 * 1.15);
  expect(arcs[3][2]).toBeCloseTo(4 * 1.1 * 0.6 - 0.5);
});
