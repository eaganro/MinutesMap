import { useCallback, useId, useMemo, useRef, useState } from 'react';
import NavigateBefore from '@mui/icons-material/esm/NavigateBefore';
import NavigateNext from '@mui/icons-material/esm/NavigateNext';
import DatePickerPanel from '../components/Schedule/DatePickerPanel';
import TeamLogo from '../components/Schedule/TeamLogo';
import ChartFrame, { useSeasonChart } from '../components/SeasonChart/ChartFrame';
import StintRow from '../components/SeasonChart/StintRow';
import { PERFORMANCE_COLUMNS, toGameCells } from '../components/SeasonChart/statColumns';
import { useStatFilters } from '../components/SeasonChart/useStatFilters';
import StatButtons from '../components/StatButtons/StatButtons';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { loadDaySchedule, loadFinishedGame, loadLiveGame } from '../data/seasonData';
import { hasStarted, parseGameStatus } from '../domain/game-selection/status';
import { deriveSeasonLabel, formatPickerDate } from '../domain/game-selection/teamSchedule';
import { getNbaTodayString, shiftDateString } from '../domain/game-selection/time';
import { formatDecimal } from '../domain/season/box';
import { rankPerformances } from '../domain/season/performances';
import { shortPlayerNames } from '../helpers/playerNames';
import { formatStatusText } from '../helpers/utils';
import Link from '../routing/Link';
import { navigate, useScrollRestore } from '../routing/router';
import { getDayPath, getGamePath, getPlayerPath } from '../routing/routes';
import { DataMessage, PageCard } from './PageParts';
import { useDayGames, useSeasonPage } from './useSeasonPage';

const FIRST_ROWS = 20;
const LIVE_POLL_MS = 30_000;
// Longer than the All-Star break; past that it is the off-season.
const MAX_LOOKBACK_DAYS = 12;

/** The latest day, up to today, with games under way or finished. */
async function findLatestDay() {
  let date = getNbaTodayString();
  for (let day = 0; day <= MAX_LOOKBACK_DAYS; day += 1) {
    if ((await loadDaySchedule(date)).some(hasStarted)) return date;
    date = shiftDateString(date, -1);
  }
  return null;
}

function DayNav({ date }) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef(null);
  const panelId = useId();
  const close = useCallback(({ restoreFocus = false } = {}) => {
    setIsOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);
  const isToday = date >= getNbaTodayString();
  return (
    <div className="dayNav">
      <Link
        className="dayNavArrow"
        href={getDayPath(shiftDateString(date, -1))}
        aria-label="Previous day"
      >
        <NavigateBefore fontSize="small" />
      </Link>
      <button
        type="button"
        ref={triggerRef}
        className="dayNavDate"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen(!isOpen)}
      >
        {formatPickerDate(date)}
      </button>
      {isToday ? (
        <span className="dayNavArrow isOff" />
      ) : (
        <Link
          className="dayNavArrow"
          href={getDayPath(shiftDateString(date, 1))}
          aria-label="Next day"
        >
          <NavigateNext fontSize="small" />
        </Link>
      )}
      {isOpen && (
        <DatePickerPanel
          id={panelId}
          date={date}
          triggerRef={triggerRef}
          onClose={close}
          onSelect={(next) => {
            setIsOpen(false);
            navigate(getDayPath(next));
          }}
        />
      )}
    </div>
  );
}

function PerformanceLabel({ line, rank, shortName, season }) {
  const { isShort } = useSeasonChart();
  return (
    <span className="performanceLabel">
      <span className="rowRank">{rank}</span>
      {!isShort && <TeamLogo team={line.team} size={16} />}
      <Link className="performanceName" href={getPlayerPath(line.playerId, line.name, season)}>
        {isShort ? shortName : line.name}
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

function DayGameLink({ game }) {
  const { isLive, isUpcoming } = parseGameStatus(game.status);
  return (
    <Link className="dayGame" href={getGamePath(game.id)}>
      <TeamLogo team={game.awayteam} size={16} />
      <b>{isUpcoming ? game.awayteam : game.awayscore}</b>
      <span>–</span>
      <b>{isUpcoming ? game.hometeam : game.homescore}</b>
      <TeamLogo team={game.hometeam} size={16} />
      {(isLive || isUpcoming) && <span>{formatStatusText(game.status)}</span>}
      {isLive && <span className="liveDot" />}
    </Link>
  );
}

function DayPerformances({ date }) {
  const { games, status, retry } = useDayGames(date);
  const { statOn, changeStatOn, emphasizedStat, setEmphasizedStat } = useStatFilters();
  const [showsAll, setShowsAll] = useState(false);
  const started = games.filter(hasStarted);
  const hasLive = started.some((game) => parseGameStatus(game.status).isLive);
  // A game's status is part of the key, so its last data is read again when it ends.
  const key = started.length
    ? `day/${started.map((game) => `${game.id}${parseGameStatus(game.status).isLive ? '*' : ''}`)}`
    : null;
  const lines = useAsyncData(
    key,
    async () => {
      const gamepacks = await Promise.all(
        started.map((game) =>
          parseGameStatus(game.status).isLive ? loadLiveGame(game.id) : loadFinishedGame(game.id),
        ),
      );
      return rankPerformances(
        started.map((scheduled, index) => ({ scheduled, gamepack: gamepacks[index] })),
      );
    },
    { pollMs: hasLive ? LIVE_POLL_MS : null },
  );
  const shown = useMemo(
    () => (lines.data || []).slice(0, showsAll ? Infinity : FIRST_ROWS),
    [lines.data, showsAll],
  );
  const shortNames = shortPlayerNames(shown.map((line) => line.name));
  const season = deriveSeasonLabel(date);
  const linkSeason = season === deriveSeasonLabel(getNbaTodayString()) ? null : season;
  useScrollRestore(Boolean(lines.data));

  if (status !== 'success') {
    return <DataMessage status={status} retry={retry} missing="No games." />;
  }
  if (!started.length) {
    return (
      <>
        {games.length > 0 && (
          <div className="dayGames">
            {games.map((game) => (
              <DayGameLink key={game.id} game={game} />
            ))}
          </div>
        )}
        <DataMessage
          status="missing"
          missing={games.length ? 'No game has started yet.' : 'No games this day.'}
        />
      </>
    );
  }
  return (
    <>
      <div className="dayGames">
        {games.map((game) => (
          <DayGameLink key={game.id} game={game} />
        ))}
      </div>
      <PageCard
        title="By game score"
        note="One number for a whole box-score line. Open a game to see everyone else’s."
      >
        {lines.data ? (
          <>
            <ChartFrame
              ariaLabel="Top performances"
              labelHeader="Player"
              labelWidth={245}
              shortLabelWidth={104}
              columns={PERFORMANCE_COLUMNS}
              periodCount={Math.max(4, ...shown.map((line) => line.periods))}
            >
              {shown.map((line, index) => (
                <StintRow
                  key={line.key}
                  name={line.name}
                  playerName={line.name}
                  label={
                    <PerformanceLabel
                      line={line}
                      rank={index + 1}
                      shortName={shortNames[line.name]}
                      season={linkSeason}
                    />
                  }
                  actions={line.actions}
                  segments={line.segments}
                  cells={{ score: formatDecimal(line.gameScore), ...toGameCells(line.box) }}
                  game={{ nbaGameId: line.nbaGameId, season, away: line.away, home: line.home }}
                  statOn={statOn}
                  emphasizedStat={emphasizedStat}
                />
              ))}
            </ChartFrame>
            {lines.data.length > shown.length && (
              <button type="button" className="showAllRows" onClick={() => setShowsAll(true)}>
                Show all {lines.data.length} players
              </button>
            )}
            <StatButtons
              statOn={statOn}
              changeStatOn={changeStatOn}
              onStatHoverChange={setEmphasizedStat}
              showOverlays={false}
            />
          </>
        ) : (
          <DataMessage status={lines.status} retry={lines.retry} loading="Loading games…" />
        )}
      </PageCard>
    </>
  );
}

export default function DayPage({ date: routeDate }) {
  const latest = useAsyncData(routeDate ? null : 'latest-day', findLatestDay);
  const date = routeDate || latest.data;
  useSeasonPage(
    date && {
      title: `Top NBA performances, ${formatPickerDate(date)} | MinutesMap`,
      description: `The best individual games of ${formatPickerDate(date)}, ranked and mapped minute by minute.`,
      url: `${SITE_URL}${getDayPath(date)}`,
    },
  );
  return (
    <>
      <div className="pageHead">
        <h1>Top performances</h1>
        <div className="pageHeadControls">{date && <DayNav key={date} date={date} />}</div>
      </div>
      {date ? (
        <DayPerformances key={date} date={date} />
      ) : (
        <DataMessage
          status={latest.status}
          retry={latest.retry}
          missing={<DayNav date={getNbaTodayString()} />}
        />
      )}
    </>
  );
}
