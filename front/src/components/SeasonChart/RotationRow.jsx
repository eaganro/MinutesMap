import { memo, useState } from 'react';
import { formatGameMoment, getCountAt } from '../../domain/season/rotation';
import { ROW_HEIGHT, StatCells, useSeasonChart } from './ChartFrame';
import { getGameTotalSeconds } from '../../helpers/playTimeline';
import ChartTooltip from './ChartTooltip';

const BASELINE = ROW_HEIGHT - 3;
const TOP = 3;
// Overtime is left out: only some games have it, so its shares would not compare.
const END_SECONDS = getGameTotalSeconds(4);

// The outline of every stretch the player is on in at least one game, up from the baseline
// and back, with a step at each change in between.
function buildStepPath(steps, games, scale) {
  const toY = (count) => (BASELINE - (count / games) * (BASELINE - TOP)).toFixed(2);
  let path = '';
  let previous = 0;
  for (const { at, count } of [...steps, { at: END_SECONDS, count: 0 }]) {
    const x = scale.atSeconds(at).toFixed(2);
    if (previous) path += `H${x}V${toY(count)}`;
    else if (count) path += `M${x},${toY(0)}V${toY(count)}`;
    previous = count;
  }
  return path;
}

/** When a player is usually on court: the taller the shape, the more of the games. */
function RotationRow({ label, name, steps, games, cells, color, className = '' }) {
  const { rowStyle, scale, trackWidth, totalSeconds } = useSeasonChart();
  const [hovered, setHovered] = useState(null);
  const line = buildStepPath(steps, games, scale);

  const handlePointerMove = (event) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    const ratio = Math.max(0, Math.min((event.clientX - left) / trackWidth, 1));
    const seconds = Math.floor(ratio * totalSeconds);
    setHovered(seconds < END_SECONDS || ratio === 1 ? Math.min(seconds, END_SECONDS - 1) : null);
  };
  const count = hovered === null ? 0 : getCountAt(steps, hovered);

  return (
    <div className={`scRow scRotation ${className}`} role="row" style={rowStyle}>
      <div className="scLabel" role="rowheader">
        {label}
      </div>
      <div
        className="scTrack"
        role="cell"
        style={{ color }}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerMove}
        onPointerLeave={() => setHovered(null)}
      >
        <svg
          width={trackWidth}
          height={ROW_HEIGHT}
          role="img"
          aria-label={`When ${name} is on court, over ${games} ${games === 1 ? 'game' : 'games'}`}
        >
          <line className="scBaseline" x1={0} x2={trackWidth} y1={BASELINE} y2={BASELINE} />
          <path className="scArea" d={line} />
          <path className="scAreaEdge" d={line} />
          {hovered !== null && (
            <line
              className="scCursor"
              x1={scale.atSeconds(hovered)}
              x2={scale.atSeconds(hovered)}
              y1={0}
              y2={BASELINE}
            />
          )}
        </svg>
        {hovered !== null && (
          <ChartTooltip x={scale.atSeconds(hovered)} trackWidth={trackWidth}>
            <strong>{formatGameMoment(hovered)}</strong> on court in {count} of {games}
          </ChartTooltip>
        )}
      </div>
      <StatCells values={cells} />
    </div>
  );
}

export default memo(RotationRow);
