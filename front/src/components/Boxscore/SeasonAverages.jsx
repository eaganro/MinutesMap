import { useMemo } from 'react';
import { useAsyncData } from '../hooks/data/useAsyncData';
import { loadTeamSeason } from '../../data/seasonData';
import { averageBoxes, normalizeBox, scaleBox, sumBoxes } from '../../domain/season/box';
import { getSeasonTypeGroup } from '../../domain/season/seasons';
import { getSeasonType, isCupFinal } from '../../domain/season/seasonTypes';

/**
 * A box score team with its season in place of the game: for everyone who got into the game,
 * their averages with this team, and what the team averages. Null without any.
 */
export function toSeasonTeam(team, artifact) {
  const finished = (artifact?.games || [])
    .map((game) => ({ ...game, seasonType: getSeasonType(game) }))
    .filter((game) => game.result && !isCupFinal(game));
  const regular = finished.filter((game) => getSeasonTypeGroup(game.seasonType) !== 'other');
  const games = regular.length ? regular : finished;
  const lines = games.flatMap((game) => game.players || []);
  const boxes = new Map();
  for (const { playerId, box } of lines) {
    boxes.set(playerId, [...(boxes.get(playerId) || []), box]);
  }
  const players = (team?.players || [])
    .filter((player) => normalizeBox(player.stats).seconds > 0 && boxes.has(player.id))
    .map((player) => {
      const own = boxes.get(player.id);
      return { ...player, stats: { ...averageBoxes(own), games: own.length } };
    });
  if (!players.length) return null;
  return {
    ...team,
    players,
    totals: scaleBox(sumBoxes(lines.map(({ box }) => box)), 1 / games.length),
  };
}

/** Loads a team's season averages and draws them with `children`, given the team. */
export default function SeasonAverages({ team, season, children }) {
  const { status, data } = useAsyncData(`team/${team.abbr}/${season}`, () =>
    loadTeamSeason(team.abbr, season),
  );
  const seasonTeam = useMemo(() => toSeasonTeam(team, data), [team, data]);
  if (seasonTeam) return children(seasonTeam);
  return (
    <p className="statusMessage" role="status">
      {status === 'loading'
        ? 'Loading season averages…'
        : `No season averages to show for the ${team.name || team.abbr}.`}
    </p>
  );
}
