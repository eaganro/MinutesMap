import { useMemo } from 'react';
import DataTable from '../DataTable/DataTable';
import { AVERAGE_COLUMNS } from '../DataTable/averageColumns';
import TeamPageLink, { PlayerPageLink } from '../TeamPageLink/TeamPageLink';
import { useAsyncData } from '../hooks/data/useAsyncData';
import { loadTeamSeason } from '../../data/seasonData';
import { averageBoxes, normalizeBox } from '../../domain/season/box';
import { getSeasonTypeGroup } from '../../domain/season/seasons';

const COLUMNS = [
  {
    key: 'name',
    label: 'PLAYER',
    isText: true,
    value: (row) => row.name,
    render: (row) => (
      <PlayerPageLink id={row.id} name={row.name}>
        {row.name}
      </PlayerPageLink>
    ),
  },
  { key: 'games', label: 'GP', value: (row) => row.games },
  ...AVERAGE_COLUMNS,
];

/** Season averages with this team for everyone who got into the game, in its minutes order. */
export function buildAverageRows(team, artifact) {
  const games = (artifact?.games || []).filter((game) => game.result);
  const regular = games.filter((game) => getSeasonTypeGroup(game.seasonType) !== 'other');
  const boxes = new Map();
  for (const game of regular.length ? regular : games) {
    for (const { playerId, box } of game.players || []) {
      boxes.set(playerId, [...(boxes.get(playerId) || []), box]);
    }
  }
  return (team?.players || [])
    .map((player) => ({ player, seconds: normalizeBox(player.stats).seconds }))
    .filter(({ player, seconds }) => seconds > 0 && boxes.has(player.id))
    .sort((a, b) => b.seconds - a.seconds)
    .map(({ player }) => ({
      id: player.id,
      name: [player.first, player.last].filter(Boolean).join(' '),
      games: boxes.get(player.id).length,
      averages: averageBoxes(boxes.get(player.id)),
    }));
}

export default function SeasonAverages({ team, season, color }) {
  const { status, data } = useAsyncData(`team/${team.abbr}/${season}`, () =>
    loadTeamSeason(team.abbr, season),
  );
  const rows = useMemo(() => buildAverageRows(team, data), [team, data]);
  return (
    <div>
      <div className="teamRow">
        <div className="team">
          <span className="teamLabel">
            {color && <i className="teamSwatch" style={{ background: color }} />}
            <TeamPageLink abbr={team.abbr}>{team.name}</TeamPageLink>
          </span>
        </div>
      </div>
      {rows.length ? (
        <DataTable
          ariaLabel={`${team.name || team.abbr} season averages`}
          columns={COLUMNS}
          rows={rows}
          getKey={(row) => row.id}
        />
      ) : (
        <p className="statusMessage" role="status">
          {status === 'loading' ? 'Loading season averages…' : 'No season averages to show.'}
        </p>
      )}
    </div>
  );
}
