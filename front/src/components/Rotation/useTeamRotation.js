import { loadFinishedGame } from '../../data/seasonData';
import { buildTeamRotation, readGameLines, readSeasonLines } from '../../domain/season/rotation';
import { useAsyncData } from '../hooks/data/useAsyncData';

/**
 * A team's rotation over the given finished games (null while they aren't known yet), from
 * its season file, which `loadSeason` gives. A game's own file is only for one whose row
 * there has no stints: older files, or a game that ended a moment ago.
 */
export function useTeamRotation(team, gameIds, loadSeason) {
  const key = gameIds ? `rotation/${team}/${gameIds.join()}` : null;
  return useAsyncData(key, async () => {
    const season = await loadSeason();
    const rows = new Map((season?.games || []).map((row) => [row.gameId, row]));
    const games = await Promise.all(
      gameIds.map(
        async (id) =>
          readSeasonLines(rows.get(id)) || readGameLines(await loadFinishedGame(id), team),
      ),
    );
    const rotation = buildTeamRotation(games.filter(Boolean));
    return rotation.games ? rotation : null;
  });
}
