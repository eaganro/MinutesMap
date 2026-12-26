import { useCallback, useRef, useState } from 'react';
import { formatShortDate } from '../../domain/game-selection/teamSchedule';
import { formatSigned } from '../../domain/season/box';
import { FORM_GAMES } from '../../domain/season/bpmLine';
import Link from '../../routing/Link';
import { getGamePath } from '../../routing/routes';
import { useDismiss } from '../hooks/ui/useDismiss';
import { useElementWidth } from '../hooks/ui/useElementWidth';
import TeamLogo from '../Schedule/TeamLogo';
import ChartTooltip from '../SeasonChart/ChartTooltip';
import { buildBpmChart } from './bpmChart';
import './BpmChart.scss';

const HEIGHT = 196;
const MARGIN = { top: 20, right: 88, bottom: 20, left: 32 };
const SERIES = [
  { key: 'recent', name: `Last ${FORM_GAMES}` },
  { key: 'season', name: 'Season' },
];

const format = (value) => formatSigned(value, 1);

/**
 * BPM through a season (see buildBpmLine): the last ten games over the season so far, with
 * the room between them filled. Games are spaced evenly, so weeks missed take none. A press
 * keeps a game's tooltip open, for its link.
 */
export default function BpmChart({ points, color, playerName }) {
  const [frameRef, width] = useElementWidth();
  const plotRef = useRef(null);
  const isReleasingRef = useRef(false);
  const [active, setActive] = useState(null);
  const picked = active?.index ?? null;
  const isPinned = Boolean(active?.isPinned);
  const close = useCallback(() => setActive(null), []);
  useDismiss(plotRef, isPinned, close);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const chart =
    plotWidth > 0
      ? buildBpmChart(points, {
          width: plotWidth,
          height: HEIGHT - MARGIN.top - MARGIN.bottom,
        })
      : null;
  const last = points.at(-1);
  const shown = picked === null ? null : points[picked];

  const findIndex = (event) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const index = Math.round((event.clientX - left - MARGIN.left) / chart.step);
    return Math.min(points.length - 1, Math.max(0, index));
  };
  const pickAt = (event) => setActive({ index: findIndex(event), isPinned: false });
  // With a tooltip kept open, a press anywhere only lets go of it; the next one keeps another.
  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    isReleasingRef.current = isPinned;
    if (isPinned && event.pointerType !== 'mouse') close();
    else pickAt(event);
  };
  const handlePointerMove = (event) => {
    const isMouse = event.pointerType === 'mouse';
    if (isMouse ? !isPinned : !isReleasingRef.current) pickAt(event);
  };
  const handlePointerUp = (event) => {
    if (event.button !== 0 || isReleasingRef.current) return;
    setActive({ index: findIndex(event), isPinned: true });
  };
  const handlePointerLeave = () => setActive((current) => (current?.isPinned ? current : null));

  return (
    <div className="bpmChart" ref={frameRef} style={{ height: HEIGHT, '--form-color': color }}>
      {chart && (
        <div ref={plotRef}>
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${playerName}’s BPM through the season. Over the last ${FORM_GAMES} games it is ${format(last.recent)}, from a high of ${format(points[chart.high].recent)} to a low of ${format(points[chart.low].recent)}. Over the season it is ${format(last.season)}.`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            onPointerCancel={close}
          >
            {/* Takes the pointer everywhere, not only on the lines. */}
            <rect width={width} height={HEIGHT} fill="transparent" />
            <g transform={`translate(${MARGIN.left} ${MARGIN.top})`}>
              {chart.ticks.map(({ value, y }) => (
                <g key={value}>
                  <line className={value ? 'bpmGrid' : 'bpmZero'} x2={plotWidth} y1={y} y2={y} />
                  <text className="bpmAxis" x={-8} y={y} dy="0.32em" textAnchor="end">
                    {value > 0 ? `+${value}` : value}
                  </text>
                </g>
              ))}
              {chart.months.map(({ label, x }) => (
                <g key={`${label}${x}`}>
                  <line className="bpmGrid" x1={x} x2={x} y1={chart.height} y2={chart.height + 5} />
                  <text className="bpmAxis" x={x + 4} y={chart.height + 14}>
                    {label}
                  </text>
                </g>
              ))}
              <path className="bpmGap" d={chart.gapPath} />
              <path className="bpmSeason" d={chart.seasonPath} />
              <path className="bpmRecent" d={chart.recentPath} />
              {chart.extremes.map(({ index, x, y, labelX, labelY, anchor }) => (
                <g key={index}>
                  <circle className="bpmExtreme" cx={x} cy={y} r={3} />
                  <text className="bpmExtremeLabel" x={labelX} y={labelY} textAnchor={anchor}>
                    {format(points[index].recent)}
                  </text>
                </g>
              ))}
              {shown && (
                <line
                  className="scCursor"
                  x1={picked * chart.step}
                  x2={picked * chart.step}
                  y2={chart.height}
                />
              )}
              {SERIES.map(({ key, name }) => (
                <g key={key}>
                  <circle
                    className={`bpmDot is-${key}`}
                    cx={(picked ?? points.length - 1) * chart.step}
                    cy={chart.yOf((shown || last)[key])}
                    r={3.5}
                  />
                  <text className={`bpmEnd is-${key}`} x={plotWidth + 9} y={chart.endLabels[key]}>
                    <tspan className="bpmEndValue">{format(last[key])}</tspan>
                    <tspan dx={4}>{name}</tspan>
                  </text>
                </g>
              ))}
            </g>
          </svg>
          {/* Above the plot, where it covers none of the lines. */}
          {shown && (
            <div className="bpmTooltip" style={{ left: MARGIN.left, top: MARGIN.top }}>
              <ChartTooltip
                x={picked * chart.step}
                trackWidth={plotWidth}
                isPinned={isPinned}
                label="Game details"
              >
                <BpmTooltip point={shown} playerName={playerName} isPinned={isPinned} />
              </ChartTooltip>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function BpmTooltip({ point: { row, box, recent, season }, playerName, isPinned }) {
  return (
    <>
      <div className="bpmTooltipGame">
        <strong>{formatShortDate(row.date)}</strong>
        <span>{row.homeAway === 'home' ? 'v' : '@'}</span>
        <TeamLogo team={row.opponentAbbr} size={14} />
        <span>
          {row.opponentAbbr}{' '}
          <b className={row.result === 'W' ? 'isPositive' : 'isNegative'}>{row.result}</b>{' '}
          {row.teamScore}-{row.oppScore}
        </span>
      </div>
      <p className="bpmTooltipLine">
        {box.pts} PTS · {box.reb} REB · {box.ast} AST
      </p>
      <ul>
        <li>
          <i className="bpmKey is-recent" />
          Last {FORM_GAMES} games <strong>{format(recent)}</strong>
        </li>
        <li>
          <i className="bpmKey is-season" />
          Season so far <strong>{format(season)}</strong>
        </li>
      </ul>
      {isPinned ? (
        <Link className="bpmTooltipLink" href={getGamePath(row.gameId, { playerName })}>
          Open this game
        </Link>
      ) : (
        <p>Click for the game</p>
      )}
    </>
  );
}
