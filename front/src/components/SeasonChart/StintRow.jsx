import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { getActionStatToggleIndex } from '../../domain/game-data/filterActions';
import {
  normalizeCompactAction,
  normalizeCompactTimeline,
} from '../../domain/game-data/normalizePlayByPlay';
import { buildRowMarkers } from '../../domain/chart/markers';
import { buildStints } from '../../domain/chart/timeline';
import { getSecondsElapsed } from '../../helpers/playTimeline';
import { buildNbaEventUrl, resolveVideoAction } from '../../helpers/nbaEvents';
import { shortPlayerName } from '../../helpers/playerNames';
import { formatClock, formatPeriod } from '../../helpers/utils';
import { LegendShape, renderFreeThrowRing, renderRowMarker } from '../../ui/eventShapes.jsx';
import { ROW_HEIGHT, StatCells, useSeasonChart } from './ChartFrame';
import ChartTooltip from './ChartTooltip';

const MIDDLE = ROW_HEIGHT / 2;
const MARKER_SIZE = 4;
const ACTIVE_MARKER_SIZE = 6.5;
// How far, in pixels, a pointer may be from a play and still pick it.
const PICK_RADIUS = 14;

// "J. Tatum 3PT Jump Shot" → "3PT Jump Shot": the row already says who it is.
function describePlay(description, name) {
  const text = String(description || '').trim();
  const last = shortPlayerName(name);
  const variants = [name, `${name.charAt(0)}. ${last}`, last];
  const found = variants.find((variant) => text.toLowerCase().startsWith(variant.toLowerCase()));
  const rest = found ? text.slice(found.length).trim() : text;
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : text;
}

function PlayIcon({ marker }) {
  if (marker.eventType !== 'free-throw') {
    return <LegendShape eventType={marker.eventType} is3PT={marker.is3PT} size={10} />;
  }
  return (
    <svg width={14} height={14} viewBox="0 0 14 14">
      {renderFreeThrowRing({
        cx: 7,
        cy: 7,
        size: 5,
        description: marker.action.description,
        subType: marker.action.subType,
      })}
    </svg>
  );
}

/**
 * One player's game on the clock: a line while they are on court and a symbol for each
 * play. `game` is {nbaGameId, season, home, away}, for the tooltip's score and video link.
 */
function StintRow({
  label,
  name,
  playerName,
  actions,
  segments,
  cells,
  game,
  statOn,
  emphasizedStat = null,
}) {
  const { rowStyle, scale, trackWidth, totalSeconds } = useSeasonChart();
  const [active, setActive] = useState(null);
  const trackRef = useRef(null);
  const isPinned = Boolean(active?.isPinned);

  const plays = useMemo(
    () => (actions || []).map((action) => normalizeCompactAction(action)).filter(Boolean),
    [actions],
  );
  const stints = useMemo(() => {
    const timeline = normalizeCompactTimeline({ row: segments }).row;
    // Overtime can be hidden; its stints would otherwise pile up at the chart's end.
    return buildStints(
      timeline.filter((entry) => getSecondsElapsed(entry.period, entry.start) < totalSeconds),
      scale,
    );
  }, [segments, scale, totalSeconds]);
  const markers = useMemo(
    () =>
      buildRowMarkers(plays, scale).filter(({ action }) => {
        const stat = getActionStatToggleIndex(action);
        return (
          stat !== null &&
          statOn[stat] &&
          getSecondsElapsed(action.period, action.clock) <= totalSeconds
        );
      }),
    [plays, scale, statOn, totalSeconds],
  );

  useEffect(() => {
    if (!isPinned) return undefined;
    const handlePointerDown = (event) => {
      if (!trackRef.current?.contains(event.target)) setActive(null);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setActive(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPinned]);

  const pickKey = (event) => {
    const x = event.clientX - trackRef.current.getBoundingClientRect().left;
    let best = null;
    for (const marker of markers) {
      const distance = Math.abs(marker.x - x);
      if (distance <= (best?.distance ?? PICK_RADIUS)) best = { key: marker.key, distance };
    }
    return best?.key ?? null;
  };
  const handlePointerMove = (event) => {
    if (isPinned || event.pointerType !== 'mouse') return;
    const key = pickKey(event);
    setActive((current) => (current?.key === key ? current : key && { key, isPinned: false }));
  };
  const handleClick = (event) => {
    if (event.target.closest('a')) return;
    const key = pickKey(event);
    setActive((current) =>
      !key || (current?.isPinned && current.key === key) ? null : { key, isPinned: true },
    );
  };

  const activeMarkers = active ? markers.filter((marker) => marker.key === active.key) : [];
  const lastAction = activeMarkers.at(-1)?.action;

  return (
    <div className={`scRow${activeMarkers.length ? ' isActive' : ''}`} role="row" style={rowStyle}>
      <div className="scLabel" role="rowheader">
        {label}
      </div>
      <div
        className="scTrack isPickable"
        role="cell"
        ref={trackRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => !isPinned && setActive(null)}
        onClick={handleClick}
      >
        <svg
          width={trackWidth}
          height={ROW_HEIGHT}
          overflow="visible"
          role="img"
          aria-label={`Minutes and plays: ${name}`}
        >
          {stints.map(({ x1, x2 }, index) => (
            <line key={index} className="scStint" x1={x1} x2={x2} y1={MIDDLE} y2={MIDDLE} />
          ))}
          {markers.map((marker, index) => {
            const isFaded =
              emphasizedStat !== null && getActionStatToggleIndex(marker.action) !== emphasizedStat;
            return (
              <g key={index} className={isFaded ? 'scFaded' : undefined}>
                {renderRowMarker(
                  marker,
                  MIDDLE,
                  marker.key === active?.key ? ACTIVE_MARKER_SIZE : MARKER_SIZE,
                  'marker',
                )}
              </g>
            );
          })}
        </svg>
        {activeMarkers.length > 0 && (
          <ChartTooltip x={activeMarkers[0].x} trackWidth={trackWidth} isPinned={isPinned}>
            <div className="scTooltipHead">
              <strong>
                {formatPeriod(lastAction.period)} {formatClock(lastAction.clock)}
              </strong>
              {game && lastAction.scoreAway != null && lastAction.scoreHome != null && (
                <span>
                  {game.away} {lastAction.scoreAway}–{lastAction.scoreHome} {game.home}
                </span>
              )}
            </div>
            <ul>
              {activeMarkers.map((marker, index) => {
                const video =
                  isPinned && game?.nbaGameId ? resolveVideoAction(marker.action, plays) : null;
                const videoUrl =
                  video &&
                  buildNbaEventUrl({
                    gameId: game.nbaGameId,
                    actionNumber: video.actionNumber,
                    description: video.description,
                    season: game.season,
                  });
                return (
                  <li key={index}>
                    <PlayIcon marker={marker} />
                    <span>{describePlay(marker.action.description, playerName)}</span>
                    {videoUrl && (
                      <a href={videoUrl} target="_blank" rel="noopener noreferrer">
                        Video
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
            {!isPinned && game?.nbaGameId && <p>Click for the video</p>}
          </ChartTooltip>
        )}
      </div>
      <StatCells values={cells} />
    </div>
  );
}

export default memo(StintRow);
