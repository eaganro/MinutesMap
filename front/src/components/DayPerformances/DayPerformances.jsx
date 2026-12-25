import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import { loadFinishedGame, loadLiveGame } from '../../data/seasonData';
import { hasStarted, parseGameStatus } from '../../domain/game-selection/status';
import { deriveSeasonLabel, formatPickerDate } from '../../domain/game-selection/teamSchedule';
import { shiftDateString } from '../../domain/game-selection/time';
import { formatDecimal } from '../../domain/season/box';
import { rankPerformances } from '../../domain/season/performances';
import { shortPlayerNames } from '../../helpers/playerNames';
import Link from '../../routing/Link';
import { getDayPath, getGamePath, getPlayerPath } from '../../routing/routes';
import CardSection from '../CardSection/CardSection';
import Select from '../Controls/Select';
import ShowMoreButton from '../Controls/ShowMoreButton';
import { useAsyncData } from '../hooks/data/useAsyncData';
import { fitName, measureNames } from '../Play/Player/nameFit';
import TeamLogo from '../Schedule/TeamLogo';
import ChartFrame, { useSeasonChart } from '../SeasonChart/ChartFrame';
import StintRow from '../SeasonChart/StintRow';
import { PERFORMANCE_COLUMNS, toGameCells } from '../SeasonChart/statColumns';
import StatButtons from '../StatButtons/StatButtons';
import { useLinkSeason } from '../TeamPageLink/TeamPageLink';
import { useHoldView } from '../ViewSwitch/ViewSwitch';
import './DayPerformances.scss';

const FIRST_ROWS = 20;
const LIVE_POLL_MS = 30_000;
const SHORT_NAME_FONT = { size: 11, min: 8 };
// What the day can be ranked by: chart columns, and the number behind each.
const RANKINGS = [
  { value: 'score', label: 'Game score', of: (line) => line.gameScore },
  { value: 'pts', label: 'Points', of: (line) => line.box.pts },
  { value: 'reb', label: 'Rebounds', of: (line) => line.box.reb },
  { value: 'ast', label: 'Assists', of: (line) => line.box.ast },
  { value: 'stl', label: 'Steals', of: (line) => line.box.stl },
  { value: 'blk', label: 'Blocks', of: (line) => line.box.blk },
  { value: 'tp', label: 'Threes made', of: (line) => line.box.tpm },
  { value: 'pm', label: 'Plus-minus', of: (line) => line.box.pm },
];

const RANKED_COLUMNS = PERFORMANCE_COLUMNS.map((column) => ({
  ...column,
  isSortable: RANKINGS.some(({ value }) => value === column.key),
}));

/**
 * The chart's columns with the one the day is ranked by among the first shown. Points
 * otherwise have that place on narrow charts, where each column takes room from the plays.
 */
const getColumns = (ranking) =>
  ranking === 'score'
    ? RANKED_COLUMNS
    : RANKED_COLUMNS.map((column) => {
        if (column.key === ranking) return { ...column, level: 1, highlight: true };
        return column.level === 1 ? { ...column, level: 2 } : column;
      });

const isLive = (game) => parseGameStatus(game.status).isLive;

/** A last name for narrow charts, in smaller type if it is too long for its space. */
function ShortName({ name }) {
  const textRef = useRef(null);
  const [fontSize, setFontSize] = useState(SHORT_NAME_FONT.size);
  useLayoutEffect(() => {
    const text = textRef.current;
    const fit = fitName({
      widths: measureNames(text, [name], SHORT_NAME_FONT),
      maxWidth: text.parentElement.clientWidth,
      font: SHORT_NAME_FONT,
    });
    // Measuring clears the size, which React only sets again when it changes.
    const size = fit?.fontSize ?? SHORT_NAME_FONT.size;
    text.style.fontSize = `${size}px`;
    setFontSize(size);
  }, [name]);
  return (
    <span ref={textRef} style={{ fontSize }}>
      {name}
    </span>
  );
}

function PerformanceLabel({ line, rank, shortName }) {
  const { isShort } = useSeasonChart();
  const season = useLinkSeason();
  return (
    <span className={`performanceLabel${isShort ? ' isShort' : ''}`}>
      <span className="rowRank">{rank}</span>
      <TeamLogo team={line.team} size={isShort ? 14 : 16} />
      <Link className="performanceName" href={getPlayerPath(line.playerId, line.name, season)}>
        {isShort ? <ShortName name={shortName} /> : line.name}
      </Link>
      {!isShort && (
        <Link
          className="performanceGame"
          href={getGamePath(line.gameId, { playerName: line.name })}
          aria-label={`${line.name}, ${line.isHome ? 'vs' : 'at'} ${line.opponent}: open the game`}
        >
          {line.result ? (
            <b className={line.result === 'W' ? 'isPositive' : 'isNegative'}>{line.result}</b>
          ) : (
            <span className="liveDot" />
          )}{' '}
          {line.isHome ? 'v' : '@'} {line.opponent}
        </Link>
      )}
    </span>
  );
}

/**
 * The best individual games of a day, on the same clock as the game chart. `games` is the
 * day's schedule, which the page keeps current while games are on.
 */
export default function DayPerformances({ date, games, scheduleStatus, statOn, changeStatOn }) {
  const [emphasizedStat, setEmphasizedStat] = useState(null);
  const [showsAll, setShowsAll] = useState(false);
  const [ranking, setRanking] = useState(RANKINGS[0].value);
  const columns = useMemo(() => getColumns(ranking), [ranking]);
  // While the date changes, the schedule can still hold the last one's games.
  const dayGames = games.filter((game) => String(game.id).startsWith(date));
  const started = dayGames.filter(hasStarted);
  // Which games are live is part of the key, so a game is read again when it ends.
  const key = started.length
    ? `day/${started.map((game) => `${game.id}${isLive(game) ? '*' : ''}`).sort()}`
    : null;
  const { status, data, previous, retry } = useAsyncData(
    key,
    async () => {
      const gamepacks = await Promise.all(
        started.map((game) => (isLive(game) ? loadLiveGame(game.id) : loadFinishedGame(game.id))),
      );
      const lines = rankPerformances(
        started.map((scheduled, index) => ({ scheduled, gamepack: gamepacks[index] })),
      );
      return { date, lines };
    },
    { pollMs: started.some(isLive) ? LIVE_POLL_MS : null },
  );

  const isScheduleLoading =
    ['idle', 'loading'].includes(scheduleStatus) || (games.length > 0 && !dayGames.length);
  const isLoading = started.length ? status === 'loading' : isScheduleLoading;
  useHoldView(isLoading);
  // The last lines stay up until another day's are in, as between two games.
  const day = data || (isLoading ? previous : null);
  const shown = useMemo(() => {
    const { of } = RANKINGS.find(({ value }) => value === ranking);
    // They come in game score order, which settles ties.
    const ranked = [...(day?.lines || [])].sort((a, b) => of(b) - of(a));
    return ranked.slice(0, showsAll ? Infinity : FIRST_ROWS);
  }, [day, ranking, showsAll]);
  const shortNames = shortPlayerNames(shown.map((line) => line.name));

  if (!day) {
    if (isLoading) {
      return (
        <div className="performancesNote appearsLate" role="status">
          <CircularProgress size={20} thickness={5} />
          <span>Loading performances…</span>
        </div>
      );
    }
    if (started.length) {
      return (
        <div className="performancesNote" role="alert">
          <span>Couldn’t load the performances. Check your connection and try again.</span>
          <button type="button" className="controlButton" onClick={retry}>
            Retry
          </button>
        </div>
      );
    }
    // The schedule above says when it is what failed to load.
    if (scheduleStatus === 'error') return null;
    const dayBefore = shiftDateString(date, -1);
    return (
      <div className="performancesNote" role="status">
        <span>{dayGames.length ? 'No game has started yet.' : 'No games this day.'}</span>
        <Link href={getDayPath(dayBefore)}>See {formatPickerDate(dayBefore)}</Link>
      </div>
    );
  }
  return (
    <CardSection
      className={`dayPerformances${day.date === date ? '' : ' isWaitingForData'}`}
      aria-label={`Top performances, ${formatPickerDate(day.date)}`}
      aria-busy={isLoading}
      style={{ '--rank-digits': Math.max(2, String(shown.length).length) }}
      lead={
        <div className="performancesRanking">
          <span aria-hidden="true">Ranked by</span>
          <Select label="Ranked by" options={RANKINGS} value={ranking} onChange={setRanking} />
        </div>
      }
      legend={
        <StatButtons
          statOn={statOn}
          changeStatOn={changeStatOn}
          onStatHoverChange={setEmphasizedStat}
          showOverlays={false}
        />
      }
    >
      <ChartFrame
        ariaLabel="Top performances"
        labelHeader="Player"
        labelWidth={245}
        shortLabelWidth={shown.length > 99 ? 113 : 107}
        columns={columns}
        sortedBy={ranking}
        onSort={setRanking}
        periodCount={Math.max(4, ...shown.map((line) => line.periods))}
      >
        {shown.map((line, index) => (
          <StintRow
            key={line.key}
            name={line.name}
            playerName={line.name}
            label={
              <PerformanceLabel line={line} rank={index + 1} shortName={shortNames[line.name]} />
            }
            actions={line.actions}
            segments={line.segments}
            cells={{ score: formatDecimal(line.gameScore), ...toGameCells(line.box) }}
            game={{
              nbaGameId: line.nbaGameId,
              season: deriveSeasonLabel(day.date),
              away: line.away,
              home: line.home,
            }}
            statOn={statOn}
            emphasizedStat={emphasizedStat}
          />
        ))}
      </ChartFrame>
      {day.lines.length > FIRST_ROWS && (
        <ShowMoreButton isExpanded={showsAll} onClick={() => setShowsAll(!showsAll)}>
          {showsAll ? `Show the top ${FIRST_ROWS}` : `Show all ${day.lines.length} players`}
        </ShowMoreButton>
      )}
    </CardSection>
  );
}
