import { describe, expect, it } from 'vitest';
import { buildBpmChart, pickTicks } from './bpmChart';

const point = (date, recent, season) => ({ row: { date }, recent, season });

describe('BPM chart', () => {
  it('picks round ticks around the values and 0', () => {
    expect(pickTicks(1.6, 8.9)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(pickTicks(-3.2, 4.1)).toEqual([-4, -2, 0, 2, 4, 6]);
    expect(pickTicks(-7, -2)).toEqual([-8, -6, -4, -2, 0]);
    expect(pickTicks(0, 0)).toEqual([0, 1]);
  });

  it('puts games evenly apart, with room for the labels where the lines end together', () => {
    const points = [
      point('2025-11-20', 2, 2),
      point('2025-11-22', 6, 3),
      point('2026-01-05', -1, 2.5),
      point('2026-01-07', 2.4, 2.5),
    ];
    const chart = buildBpmChart(points, { width: 300, height: 150 });
    expect(chart.step).toBe(100);
    expect([chart.high, chart.low]).toEqual([1, 2]);
    expect(chart.months).toEqual([
      { label: 'Nov', x: 0 },
      { label: 'Jan', x: 200 },
    ]);
    expect(chart.endLabels.recent - chart.endLabels.season).toBeCloseTo(15);
  });
});
