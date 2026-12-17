import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { normalizePlayByPlay } from '../../../domain/game-data/normalizePlayByPlay';
import { computePlayerBoxScore } from './playExportCore.boxscore';

const fixtures = '../functions/tests/fixtures/page_artifacts';
const games = readdirSync(fixtures).filter((name) => /^\d{4}-.*\.json\.gz$/.test(name));

describe.each(games)('%s', (file) => {
  it('matches every player’s official full-game box score, including overtime', () => {
    const game = JSON.parse(gunzipSync(readFileSync(`${fixtures}/${file}`)).toString());
    const data = normalizePlayByPlay(game.flow);
    for (const teamKey of ['away', 'home']) {
      const timelines = data[`${teamKey}PlayerTimeline`];
      for (const { first, last, stats } of game.box.teams[teamKey].players) {
        const full = `${first} ${last}`;
        const name = full in timelines ? full : `${first[0]}. ${last}`;
        const result = computePlayerBoxScore({
          actions: data[`${teamKey}ActionsAll`][name],
          timeline: timelines[name],
          scoreTimeline: data.scoreTimeline,
          teamKey,
        });
        const { min, ...counts } = stats;
        const [minutes, seconds] = min.split(':').map(Number);
        expect(result, full).toMatchObject({ ...counts, reb: stats.oreb + stats.dreb });
        expect(Math.abs(result.seconds - (minutes * 60 + seconds)), full).toBeLessThanOrEqual(1);
      }
    }
  });
});
