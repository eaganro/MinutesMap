import Link from '../../routing/Link';
import { getPlayerPath } from '../../routing/routes';
import { shortPlayerNames } from '../../helpers/playerNames';
import { useSeasonChart } from '../SeasonChart/ChartFrame';
import RotationRow from '../SeasonChart/RotationRow';
import { toAverageCells } from '../SeasonChart/statColumns';

/**
 * A team's rotation as chart rows (inside a ChartFrame), each linking to the player: everyone
 * who played, or the `limit` with the most minutes.
 */
export default function RotationRows({ rotation, color, season = null, limit = Infinity }) {
  const { isShort } = useSeasonChart();
  const shortNames = shortPlayerNames(rotation.players.map((player) => player.name));
  return rotation.players
    .slice(0, limit)
    .map((player) => (
      <RotationRow
        key={player.id}
        name={player.name}
        label={
          <Link href={getPlayerPath(player.id, player.name, season)}>
            {isShort ? shortNames[player.name] : player.name}
          </Link>
        }
        steps={player.steps}
        games={rotation.games}
        cells={{ gp: player.gamesPlayed, ...toAverageCells(player.averages) }}
        color={color}
      />
    ));
}
