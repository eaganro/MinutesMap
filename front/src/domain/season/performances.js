import { parseGameStatus } from '../game-selection/status';
import { getGameScore, normalizeBox } from './box';
import { findPlayerKey } from '../game-data/playerKeys';

/**
 * Everyone who played in a day's games, best game score first. `games` pairs each
 * schedule entry with its gamepack: [{scheduled, gamepack}].
 */
export function rankPerformances(games) {
  const lines = [];
  for (const { scheduled, gamepack } of games) {
    const { box, flow } = gamepack || {};
    if (!box?.teams) continue;
    const { away, home } = box.teams;
    const scores = {
      away: Number(flow?.last?.awayScore ?? scheduled.awayscore) || 0,
      home: Number(flow?.last?.homeScore ?? scheduled.homescore) || 0,
    };
    const { isFinal } = parseGameStatus(scheduled.status);
    for (const side of ['away', 'home']) {
      const other = side === 'away' ? 'home' : 'away';
      for (const player of box.teams[side]?.players || []) {
        const stats = normalizeBox(player.stats);
        if (stats.seconds <= 0) continue;
        lines.push({
          key: `${scheduled.id}/${player.id}`,
          gameId: scheduled.id,
          nbaGameId: gamepack.nbaGameId || gamepack.id,
          playerId: player.id,
          name: [player.first, player.last].filter(Boolean).join(' '),
          team: box.teams[side].abbr,
          opponent: box.teams[other]?.abbr,
          isHome: side === 'home',
          away: away?.abbr,
          home: home?.abbr,
          result: isFinal ? (scores[side] > scores[other] ? 'W' : 'L') : null,
          status: scheduled.status,
          periods: flow?.periods || 4,
          box: stats,
          gameScore: getGameScore(stats),
          actions: flow?.players?.[side]?.[findPlayerKey(flow.players[side], player)],
          segments: flow?.segments?.[side]?.[findPlayerKey(flow.segments[side], player)],
        });
      }
    }
  }
  return lines.sort(
    (a, b) => b.gameScore - a.gameScore || b.box.pts - a.box.pts || a.name.localeCompare(b.name),
  );
}
