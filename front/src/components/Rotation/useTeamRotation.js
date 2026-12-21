import { loadFinishedGame } from '../../data/seasonData';
import { buildTeamRotation } from '../../domain/season/rotation';
import { useAsyncData } from '../hooks/data/useAsyncData';

/** A team's rotation over the given finished games (null while they aren't known yet). */
export function useTeamRotation(team, gameIds) {
  const key = gameIds ? `rotation/${team}/${gameIds.join()}` : null;
  return useAsyncData(key, async () => {
    const gamepacks = await Promise.all(gameIds.map(loadFinishedGame));
    const rotation = buildTeamRotation(gamepacks.filter(Boolean), team);
    return rotation.games ? rotation : null;
  });
}
