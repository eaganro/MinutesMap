import { describe, expect, it } from 'vitest';
import {
  EMPTY_TIMELINE_DATA,
  normalizePlayByPlay,
  isLegacyPlayByPlayPayload,
  isCompactPlayByPlayPayload,
  normalizeCompactScoreTimeline,
  normalizeCompactTimeline,
} from './normalizePlayByPlay';
import {
  compactPlayByPlayPayload,
  expectedCompactNormalized,
  expectedLegacyNormalized,
  legacyPlayByPlayPayload,
} from './__fixtures__/playByPlayFixtures';

describe('play order', () => {
  it('keeps play order on score changes and stint edges when the gamepack has it', () => {
    expect(
      normalizeCompactScoreTimeline([
        { quarter: 1, time: '0640.00', awayScore: '1', homeScore: '0', order: 85, foulOrder: 80 },
        { quarter: 1, time: '0600.00', awayScore: '1', homeScore: '2' },
      ]),
    ).toEqual([
      { period: 1, clock: '0640.00', away: '1', home: '0', order: 85, foulOrder: 80 },
      { period: 1, clock: '0600.00', away: '1', home: '2' },
    ]);
    expect(
      normalizeCompactTimeline({
        A: [{ quarter: 1, start: '1200.00', end: '0640.00', endOrder: 84 }],
      }),
    ).toEqual({ A: [{ period: 1, start: '1200.00', end: '0640.00', endOrder: 84 }] });
  });
});

it('leaves out scores and odds whose clock has more left than the period lasts', () => {
  const { scoreTimeline, oddsTimeline } = normalizePlayByPlay({
    v: 2,
    players: {},
    segments: {},
    score: [
      { quarter: 3, time: '0007.00', awayScore: '82', homeScore: '95' },
      { quarter: 4, time: '1926.00', awayScore: '122', homeScore: '128' },
      { quarter: 4, time: '1200.00', awayScore: '82', homeScore: '96' },
      { quarter: 5, time: '0530.00', awayScore: '130', homeScore: '128' },
      { quarter: 5, time: '0500.00', awayScore: '130', homeScore: '130' },
    ],
    odds: [
      { quarter: 2, time: '1459.00', awayWinProb: 0.9 },
      { quarter: 2, time: '1130.00', awayWinProb: 0.4 },
    ],
  });
  expect(scoreTimeline.map(({ period, clock }) => [period, clock])).toEqual([
    [3, '0007.00'],
    [4, '1200.00'],
    [5, '0500.00'],
  ]);
  expect(oddsTimeline.map(({ clock }) => clock)).toEqual(['1130.00']);
});

describe('normalizePlayByPlay', () => {
  it('returns empty timeline shape for unsupported payloads', () => {
    expect(normalizePlayByPlay(null)).toEqual(EMPTY_TIMELINE_DATA);
    expect(normalizePlayByPlay([])).toEqual(EMPTY_TIMELINE_DATA);
    expect(normalizePlayByPlay({ schemaVersion: 2 })).toEqual(EMPTY_TIMELINE_DATA);
  });

  it('detects legacy and compact payload formats', () => {
    expect(isLegacyPlayByPlayPayload(legacyPlayByPlayPayload)).toBe(true);
    expect(isCompactPlayByPlayPayload(legacyPlayByPlayPayload)).toBe(false);

    expect(isLegacyPlayByPlayPayload(compactPlayByPlayPayload)).toBe(false);
    expect(isCompactPlayByPlayPayload(compactPlayByPlayPayload)).toBe(true);
  });

  it('normalizes legacy payload without changing core shape', () => {
    expect(normalizePlayByPlay(legacyPlayByPlayPayload)).toEqual(expectedLegacyNormalized);
  });

  it('normalizes compact payload to the legacy-compatible contract', () => {
    expect(normalizePlayByPlay(compactPlayByPlayPayload)).toEqual(expectedCompactNormalized);
  });

  it('normalizes compact payloads with sparse/malformed player actions safely', () => {
    const sparsePayload = {
      v: 2,
      score: [{ quarter: 1, time: 'PT12M00.00S', awayScore: 0, homeScore: 0 }],
      players: {
        away: {
          'Away Guard': [
            null,
            {
              quarter: 1,
              time: 'PT11M20.00S',
              type: '2pt',
              text: 'Away Guard makes layup',
              r: 'm',
              seq: 5001,
              awayScore: 2,
              homeScore: 0,
            },
          ],
        },
        home: null,
      },
      segments: {
        away: {
          'Away Guard': [{ quarter: 1, start: 'PT12M00.00S', end: 'PT00M00.00S' }],
        },
        home: null,
      },
    };

    const normalized = normalizePlayByPlay(sparsePayload);

    expect(normalized.scoreTimeline).toEqual([
      {
        period: 1,
        clock: 'PT12M00.00S',
        away: 0,
        home: 0,
      },
    ]);
    expect(normalized.awayActionsAll['Away Guard']).toHaveLength(1);
    expect(normalized.homeActionsAll).toEqual({});
    expect(normalized.allActions.map((entry) => entry.actionNumber)).toEqual([5001]);
  });
});
