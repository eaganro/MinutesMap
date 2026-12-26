import { describe, expect, it } from 'vitest';
import { buildAdvancedStats } from './advanced';
import { buildBpmLine } from './bpmLine';
import { buildLeagueIndex, INDEX_STATS, readLeagueIndex } from './leagueIndex';

const GAME_COUNT = 14;
const STAR = 1;
const dateOf = (day) => `2025-11-${String(day).padStart(2, '0')}`;

// A starter's game; the star of PHI scores more in the second half of the schedule.
const boxOf = (playerId, day) => {
  const extra = playerId === STAR && day > 7 ? 6 : 0;
  return {
    ...{ seconds: 2880, pts: 20 + extra, fgm: 8 + extra / 2, fga: 16 + extra / 2, tpm: 2 },
    ...{ tpa: 5, ftm: 2, fta: 3, oreb: 1, reb: 7, ast: 5, stl: 1, blk: 1, to: 2, pf: 3, pm: 0 },
  };
};

function buildTeam(abbr, foe, ids, { missed = [], more = [] } = {}) {
  const games = Array.from({ length: GAME_COUNT }, (_, index) => index + 1).map((day) => {
    const players = ids
      .filter((id) => id !== STAR || !missed.includes(day))
      .map((playerId) => ({ playerId, name: `Player ${playerId}`, box: boxOf(playerId, day) }));
    const isHome = abbr === 'PHI';
    return {
      gameId: `${dateOf(day)}-nyk-phi`,
      nbaGameId: `00225000${day}`,
      date: dateOf(day),
      seasonType: 'regular',
      homeAway: isHome ? 'home' : 'away',
      opponentAbbr: foe,
      result: isHome ? 'W' : 'L',
      teamScore: isHome ? 104 : 100,
      oppScore: isHome ? 100 : 104,
      players,
    };
  });
  const byId = new Map();
  const totals = Object.fromEntries(INDEX_STATS.map((key) => [key, 0]));
  for (const { players } of games) {
    for (const { playerId, name, box } of players) {
      const line = byId.get(playerId) || { playerId, name, games: 0, box: {} };
      byId.set(playerId, line);
      line.games += 1;
      for (const key of INDEX_STATS) {
        line.box[key] = (line.box[key] || 0) + box[key];
        totals[key] += box[key];
      }
    }
  }
  return {
    team: { abbr },
    games: [...games, ...more],
    bySeasonType: { regular: { games: GAME_COUNT, totals, players: [...byId.values()] } },
  };
}

function build(options) {
  const team = buildTeam('PHI', 'NYK', [STAR, 2, 3, 4, 5], options);
  const foe = buildTeam('NYK', 'PHI', [6, 7, 8, 9, 10]);
  const league = readLeagueIndex(buildLeagueIndex('2025-26', [team, foe]));
  const bpm = buildAdvancedStats(league, 'regular').get(STAR).bpm;
  return { bpm, line: buildBpmLine(league, [team], STAR) };
}

describe('BPM through the season', () => {
  it('starts at the tenth game and ends on the season’s own BPM', () => {
    const { bpm, line } = build();
    expect(line.map(({ row }) => row.date)).toEqual([10, 11, 12, 13, 14].map(dateOf));
    expect(line[0].recent).toBeCloseTo(line[0].season, 6);
    expect(line.at(-1).season).toBeCloseTo(bpm, 6);
    // Their better games are most of the last ten, and half of the season.
    expect(line.at(-1).recent).toBeGreaterThan(line.at(-1).season);
  });

  it('counts only games they played, and ends with the season when they miss the rest', () => {
    const { bpm, line } = build({ missed: [3, 13, 14] });
    expect(line.map(({ row }) => row.date)).toEqual([11, 12].map(dateOf));
    expect(line.at(-1).season).toBeCloseTo(bpm, 6);
  });

  it('leaves out the Cup final, preseason and games not played yet', () => {
    const { players } = buildTeam('PHI', 'NYK', [STAR]).games[0];
    const row = { gameId: 'x', date: dateOf(20), seasonType: 'regular', result: 'W', players };
    const { line } = build({
      more: [
        { ...row, nbaGameId: '0062500001' },
        { ...row, seasonType: 'preseason' },
        { ...row, result: null, players: [] },
      ],
    });
    expect(line).toHaveLength(5);
  });
});
