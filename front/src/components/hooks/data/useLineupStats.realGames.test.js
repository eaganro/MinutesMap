import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { normalizePlayByPlay } from '../../../domain/game-data/normalizePlayByPlay';
import { buildOnOffRows } from '../../Lineups/lineupsUtils';
import { useLineupStats } from './useLineupStats';

const fixtures = '../functions/tests/fixtures/page_artifacts';
const games = readdirSync(fixtures)
  .filter((name) => /^\d{4}-.*\.json\.gz$/.test(name))
  .map((name) => JSON.parse(gunzipSync(readFileSync(`${fixtures}/${name}`)).toString()));

function lineupsFor(game) {
  const timeline = normalizePlayByPlay(game.flow);
  return renderHook(() => useLineupStats(timeline)).result.current;
}

function sumStats(rows) {
  return rows.reduce(
    (total, row) => ({
      seconds: total.seconds + row.seconds,
      plusMinus: total.plusMinus + row.plusMinus,
    }),
    { seconds: 0, plusMinus: 0 },
  );
}

// Older games use initials. A single timeline must never count for two box-score rows.
function boxByLabel(game, side) {
  const box = new Map();
  for (const { first, last, stats } of game.box.teams[side].players) {
    const full = `${first} ${last}`;
    const label = full in game.flow.segments[side] ? full : `${first[0]}. ${last}`;
    expect(box.has(label), label).toBe(false);
    const [minutes, seconds] = stats.min.split(':').map(Number);
    box.set(label, { seconds: minutes * 60 + seconds, plusMinus: stats.pm });
  }
  return box;
}

describe.each(games)('$publicId', (game) => {
  it.each(['away', 'home'])(
    'reconciles %s lineups and on/off splits with the box score',
    (side) => {
      const rows = lineupsFor(game)[side];
      const opponent = side === 'away' ? 'home' : 'away';
      const { last } = game.flow;
      const margin = Number(last[`${side}Score`]) - Number(last[`${opponent}Score`]);
      const seconds = (48 + (last.quarter - 4) * 5) * 60;
      const box = boxByLabel(game, side);

      for (const row of rows) {
        expect(row.players, row.key).toHaveLength(5);
        expect(new Set(row.players).size, row.key).toBe(5);
        for (const player of row.players) expect(box.has(player), player).toBe(true);
      }

      for (const [label, expected] of box) {
        const played = sumStats(rows.filter((row) => row.players.includes(label)));
        // The box reports whole seconds, while the game clock includes fractions.
        expect(Math.abs(played.seconds - expected.seconds), label).toBeLessThan(1);
        expect(played.plusMinus, label).toBe(expected.plusMinus);
      }

      // Every selection size must partition the same game, including overtime.
      for (let size = 0; size <= 5; size += 1) {
        const selected = rows[0].players.slice(0, size);
        const splits = size
          ? buildOnOffRows(rows, selected)
              .map((row) => row.stats)
              .filter(Boolean)
          : rows;
        const total = sumStats(splits);
        expect(total.seconds, selected.join(', ')).toBeCloseTo(seconds, 6);
        expect(total.plusMinus, selected.join(', ')).toBe(margin);
      }
    },
  );
});

it('charges the basket at 10:10 in Q2 to the Warriors lineup before the double substitution', () => {
  const game = games.find((game) => game.publicId === '2026-02-03-phi-gsw');
  const rows = lineupsFor(game).home;
  // Moody and Richard leave for Santos and Hield at 39-32. The outgoing five
  // also played 13 seconds in Q1, going -2 before their 110 seconds at -8 in Q2.
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
  expect(byKey['A. Horford | B. Podziemski | D. Green | M. Moody | W. Richard']).toMatchObject({
    seconds: 123,
    plusMinus: -10,
  });
  expect(byKey['A. Horford | B. Hield | B. Podziemski | D. Green | G. Santos']).toMatchObject({
    seconds: 163,
    plusMinus: -5,
  });
});
