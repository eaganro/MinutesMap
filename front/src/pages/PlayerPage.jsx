import { useMemo, useState } from 'react';
import BpmChart from '../components/BpmChart/BpmChart';
import Choices from '../components/Controls/Choices';
import DataTable from '../components/DataTable/DataTable';
import TeamLogo from '../components/Schedule/TeamLogo';
import ChartFrame, { useSeasonChart } from '../components/SeasonChart/ChartFrame';
import RotationRow from '../components/SeasonChart/RotationRow';
import StintRow from '../components/SeasonChart/StintRow';
import { GAME_COLUMNS, toAverageCells, toGameCells } from '../components/SeasonChart/statColumns';
import { useStatFilters } from '../components/SeasonChart/useStatFilters';
import StatButtons from '../components/StatButtons/StatButtons';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { useTheme } from '../components/hooks/ui/useTheme';
import { loadLeague, loadLiveGame, loadPlayerSeason, loadTeamSeason } from '../data/seasonData';
import { parseGameStatus } from '../domain/game-selection/status';
import {
  formatShortDate,
  NBA_TEAM_NAMES,
  normalizeTeamAbbr,
} from '../domain/game-selection/teamSchedule';
import { buildAdvancedStats, ESTIMATE_NOTE } from '../domain/season/advanced';
import { buildBpmLine, FORM_GAMES } from '../domain/season/bpmLine';
import {
  averageBoxes,
  formatDecimal,
  formatPercent,
  formatSigned,
  normalizeBox,
  scaleBox,
} from '../domain/season/box';
import { findPlayerKey } from '../domain/game-data/playerKeys';
import { ADVANCED_MINUTES, getRegulars } from '../domain/season/regulars';
import { buildShareSteps, toIntervals } from '../domain/season/rotation';
import { getCurrentSeason, getSeasonTypeGroup, SEASON_TYPE_LABELS } from '../domain/season/seasons';
import { CUP_FINAL_NOTE, getSeasonType, isCupFinal } from '../domain/season/seasonTypes';
import { buildSplits } from '../domain/season/splits';
import { formatOrdinal, formatRecord } from '../domain/season/standings';
import { getMatchupColors } from '../helpers/teamColors';
import { formatStatusText } from '../helpers/utils';
import Link from '../routing/Link';
import { getGamePath, getPlayerPath, getTeamPath } from '../routing/routes';
import { AVERAGE_COLUMNS } from '../components/DataTable/averageColumns';
import { DataMessage, PageCard, SeasonSelect } from './PageParts';
import { useDayGames, useSeasonPage } from './useSeasonPage';

const LIVE_POLL_MS = 30_000;
const SPLIT_COLUMNS = [
  { key: 'label', label: 'SPLIT', isText: true, render: (row) => row.label },
  { key: 'games', label: 'GP', render: (row) => row.games },
  { key: 'record', label: 'W-L', title: 'Team record', render: (row) => formatRecord(row.record) },
  // Slices of one season read in order, so these don't sort.
  ...AVERAGE_COLUMNS.map(({ value: _value, ...column }) => column),
];
const HEADLINE_STATS = [
  ['pts', 'Points'],
  ['reb', 'Rebounds'],
  ['ast', 'Assists'],
  ['stl', 'Steals'],
  ['blk', 'Blocks'],
];

const ADVANCED_STATS = [
  ['bpm', 'BPM*', (value) => formatSigned(value, 1)],
  ['vorp', 'VORP*', formatDecimal],
  ['per', 'PER', formatDecimal],
  ['ts', 'TS%', formatDecimal],
  ['usg', 'USG%', formatDecimal],
];

function toMapGame(row) {
  const isHome = row.homeAway === 'home';
  const seasonType = getSeasonType(row);
  return {
    id: row.gameId,
    nbaGameId: row.nbaGameId,
    date: row.date,
    season: row.season,
    seasonType,
    group: getSeasonTypeGroup(seasonType),
    isHome,
    team: row.teamAbbr,
    opponent: row.opponentAbbr,
    result: row.result,
    teamScore: row.teamScore,
    oppScore: row.oppScore,
    status: 'Final',
    periods: row.periods || 4,
    box: normalizeBox(row.box),
    actions: row.detail?.actions,
    segments: row.detail?.segments,
  };
}

/** The player's game in progress from its gamepack, or null when they aren't in it. */
function toLiveGame(gamepack, scheduled, playerId, season) {
  for (const side of ['away', 'home']) {
    const teams = gamepack?.box?.teams;
    const player = teams?.[side]?.players?.find(({ id }) => Number(id) === playerId);
    if (!player) continue;
    const isHome = side === 'home';
    const { flow } = gamepack;
    const scores = [Number(flow?.last?.awayScore) || 0, Number(flow?.last?.homeScore) || 0];
    return {
      id: scheduled.id,
      nbaGameId: gamepack.nbaGameId || gamepack.id,
      date: scheduled.date || scheduled.id.slice(0, 10),
      season,
      seasonType: scheduled.seasonType,
      group: getSeasonTypeGroup(scheduled.seasonType),
      isHome,
      team: teams[side].abbr,
      opponent: teams[isHome ? 'away' : 'home'].abbr,
      result: null,
      teamScore: scores[isHome ? 1 : 0],
      oppScore: scores[isHome ? 0 : 1],
      status: scheduled.status,
      periods: flow?.periods || 4,
      box: normalizeBox(player.stats),
      actions: flow?.players?.[side]?.[findPlayerKey(flow?.players?.[side], player)],
      segments: flow?.segments?.[side]?.[findPlayerKey(flow?.segments?.[side], player)],
    };
  }
  return null;
}

function useLiveGame(playerId, teams, season, isEnabled) {
  const { games } = useDayGames(undefined, { isEnabled });
  const scheduled = games.find(
    (game) =>
      parseGameStatus(game.status).isLive &&
      (teams.includes(game.awayteam) || teams.includes(game.hometeam)),
  );
  const { data } = useAsyncData(
    scheduled ? `live/${scheduled.id}` : null,
    () => loadLiveGame(scheduled.id),
    { pollMs: LIVE_POLL_MS },
  );
  return useMemo(
    () => (scheduled && data ? toLiveGame(data, scheduled, playerId, season) : null),
    [scheduled, data, playerId, season],
  );
}

function GameLabel({ game, playerName }) {
  const { isShort } = useSeasonChart();
  const href = getGamePath(game.id, { playerName });
  // As little as says which game it was, to leave the chart the room.
  if (isShort) {
    return (
      <Link className="gameCell isShort" href={href}>
        {game.result ? (
          <span>{`${Number(game.date.slice(5, 7))}/${Number(game.date.slice(8))}`}</span>
        ) : (
          <span className="isLive">Live</span>
        )}
        <span>{game.opponent}</span>
      </Link>
    );
  }
  return (
    <Link className="gameCell" href={href}>
      <span>{formatShortDate(game.date)}</span>
      <span className="gameCellSide">{game.isHome ? 'v' : '@'}</span>
      <TeamLogo team={game.opponent} size={15} />
      <span>{game.opponent}</span>
      {game.result ? (
        <span>
          <b className={game.result === 'W' ? 'isPositive' : 'isNegative'}>{game.result}</b>{' '}
          {game.teamScore}-{game.oppScore}
          {isCupFinal(game) && <small title={CUP_FINAL_NOTE}> Cup</small>}
        </span>
      ) : (
        <span className="gameCellLive">
          <span className="liveDot" /> {formatStatusText(game.status)}
        </span>
      )}
    </Link>
  );
}

function SeasonMap({ player, games, color }) {
  const { statOn, changeStatOn, emphasizedStat, setEmphasizedStat } = useStatFilters();
  const [showsOvertime, setShowsOvertime] = useState(false);
  const newestFirst = useMemo(() => [...games].reverse(), [games]);
  const finished = useMemo(() => games.filter((game) => game.result && !isCupFinal(game)), [games]);
  const summary = useMemo(
    () => ({
      steps: buildShareSteps(finished.map((game) => toIntervals(game.segments))),
      cells: finished.length
        ? toAverageCells(averageBoxes(finished.map((game) => game.box)))
        : null,
    }),
    [finished],
  );
  const mostPeriods = Math.max(4, ...games.map((game) => game.periods));
  const overtimeGames = games.filter((game) => game.periods > 4).length;

  return (
    <PageCard
      title="Season map"
      note="A row per game: the line is time on court, each symbol a play. Open a game to see everyone else’s."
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
        ariaLabel={`${player.name} minutes and plays, game by game`}
        labelHeader="Game"
        labelWidth={games.some(isCupFinal) ? 214 : 200}
        shortLabelWidth={76}
        hasLabelChoice
        columns={GAME_COLUMNS}
        periodCount={showsOvertime ? mostPeriods : 4}
        controls={
          overtimeGames > 0 && (
            <button
              type="button"
              className="toggleControl"
              aria-pressed={showsOvertime}
              title={`Show overtime, which ${overtimeGames} of these games had`}
              onClick={() => setShowsOvertime(!showsOvertime)}
            >
              Overtime
            </button>
          )
        }
      >
        {finished.length > 1 && (
          <RotationRow
            className="scSummary"
            label={`All ${finished.length}`}
            name={player.name}
            steps={summary.steps}
            games={finished.length}
            cells={summary.cells}
            color={color}
          />
        )}
        {newestFirst.map((game) => (
          <StintRow
            key={game.id}
            name={`${formatShortDate(game.date)} ${game.isHome ? 'vs' : 'at'} ${game.opponent}`}
            playerName={player.name}
            label={<GameLabel game={game} playerName={player.name} />}
            actions={game.actions}
            segments={game.segments}
            cells={toGameCells(game.box)}
            game={{
              nbaGameId: game.nbaGameId,
              season: game.season,
              away: game.isHome ? game.opponent : game.team,
              home: game.isHome ? game.team : game.opponent,
            }}
            statOn={statOn}
            emphasizedStat={emphasizedStat}
          />
        ))}
      </ChartFrame>
    </PageCard>
  );
}

/** Advanced stats as tiles, ranked among the regulars of the Players page’s advanced view. */
function buildAdvancedTiles(league, playerId) {
  const advanced = league && buildAdvancedStats(league, 'regular');
  const regulars = league ? getRegulars(league.players.regular || [], ADVANCED_MINUTES) : [];
  const own = advanced?.get(playerId);
  const isRanked = regulars.some(({ id }) => id === playerId);
  return ADVANCED_STATS.map(([key, label, format]) => [
    label,
    format(own?.[key]),
    isRanked ? regulars.filter(({ id }) => advanced.get(id)?.[key] > own[key]).length + 1 : null,
  ]);
}

/**
 * Averages with where they rank among the league's regular players. The advanced stats are for
 * the regular season only.
 */
function PlayerStatLine({ playerId, games, league, isRegularSeason }) {
  const advancedTiles = useMemo(
    () => (isRegularSeason ? buildAdvancedTiles(league, playerId) : []),
    [league, playerId, isRegularSeason],
  );
  const averages = averageBoxes(games.map((game) => game.box));
  if (!averages) return null;
  const peers = (league?.players.regular || []).filter(
    (other) => other.games >= 5 && other.total.seconds / other.games >= 10 * 60,
  );
  const perGame = peers.map((other) => ({
    id: other.id,
    line: scaleBox(other.total, 1 / other.games),
  }));
  const own = perGame.find(({ id }) => id === playerId);
  const rankOf = (key) =>
    own ? perGame.filter(({ line }) => line[key] > own.line[key]).length + 1 : null;
  const tiles = [
    ['Games', games.length],
    ['Minutes', formatDecimal(averages.seconds / 60)],
    ...HEADLINE_STATS.map(([key, label]) => [label, formatDecimal(averages[key]), rankOf(key)]),
    ['FG%', formatPercent(averages.fgm, averages.fga)],
    ['3P%', formatPercent(averages.tpm, averages.tpa)],
    ['+/-', formatSigned(averages.pm, 1)],
    ...advancedTiles,
  ];
  return (
    <dl className={`statTiles${isRegularSeason ? ' hasAdvanced' : ''}`}>
      {tiles.map(([label, value, rank]) => (
        <div key={label} title={label.endsWith('*') ? ESTIMATE_NOTE : undefined}>
          <dt>{label}</dt>
          <dd>
            {value} {rank && rank <= 100 && <span>{formatOrdinal(rank)}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The teams to load for a BPM chart, or null for a player with too little to draw one. */
function getBpmTeams(games) {
  const played = games.filter((game) => game.seasonType === 'regular' && game.box.seconds > 0);
  const seconds = played.reduce((sum, game) => sum + game.box.seconds, 0);
  const isRegular = seconds >= played.length * ADVANCED_MINUTES * 60;
  return isRegular && played.length >= FORM_GAMES + 2
    ? [...new Set(played.map((game) => game.team))]
    : null;
}

function BpmCard({ player, teamSeasons, league, color }) {
  const points = useMemo(
    () => buildBpmLine(league, teamSeasons, player.id),
    [league, teamSeasons, player.id],
  );
  if (points.length < 2) return null;
  return (
    <PageCard
      title={<span title={ESTIMATE_NOTE}>BPM* through the season</span>}
      note={`The last ${FORM_GAMES} games at each point, against the season so far. An average player is 0.`}
    >
      <BpmChart points={points} color={color} playerName={player.name} />
    </PageCard>
  );
}

export default function PlayerPage({ playerId, season }) {
  const isCurrent = season === getCurrentSeason();
  const linkSeason = isCurrent ? null : season;
  const { isDarkMode } = useTheme();
  const { status, data, retry } = useAsyncData(`player/${playerId}/${season}`, () =>
    loadPlayerSeason(playerId, season),
  );
  const { data: league } = useAsyncData(`league/${season}`, () => loadLeague(season));

  const player = data?.player;
  const finished = useMemo(
    () =>
      (data?.games || [])
        // All-Star sides aren't teams, and their games are filed as regular season.
        .filter((row) => normalizeTeamAbbr(row.teamAbbr) in NBA_TEAM_NAMES)
        .map(toMapGame)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data],
  );
  const team = normalizeTeamAbbr(finished.at(-1)?.team);
  const bpmTeams = useMemo(() => getBpmTeams(finished), [finished]);
  const { data: teamSeasons } = useAsyncData(
    bpmTeams && `bpm/${bpmTeams.join()}/${season}`,
    async () => {
      const files = await Promise.all(bpmTeams.map((abbr) => loadTeamSeason(abbr, season)));
      return files.every(Boolean) ? files : null;
    },
  );
  const liveGame = useLiveGame(playerId, team ? [team] : [], season, isCurrent && Boolean(team));
  const games = useMemo(
    () => (liveGame ? [...finished.filter(({ id }) => id !== liveGame.id), liveGame] : finished),
    [finished, liveGame],
  );
  const groups = ['regular', 'playoffs', 'other'].filter((group) =>
    games.some((game) => game.group === group),
  );
  const [pickedGroup, setPickedGroup] = useState(null);
  const group = pickedGroup || groups[0];
  const shownGames = useMemo(() => games.filter((game) => game.group === group), [games, group]);
  const shownFinished = useMemo(
    () => shownGames.filter((game) => game.result && !isCupFinal(game)),
    [shownGames],
  );
  const splits = useMemo(
    () => (shownFinished.length ? buildSplits(shownFinished) : []),
    [shownFinished],
  );
  const color = getMatchupColors(team, null, isDarkMode, true).away;

  useSeasonPage(
    player && {
      title: `${player.name} game log and minutes map, ${season} | MinutesMap`,
      description: `Every ${season} game ${player.name} has played, on one clock: when they were on court, every play, box scores and splits.`,
      url: `${SITE_URL}${getPlayerPath(playerId, player.name, linkSeason)}`,
    },
  );

  if (!data) {
    return (
      <DataMessage
        status={status}
        retry={retry}
        loading="Loading player…"
        missing={
          <>
            <h1>No games in {season}</h1>
            <SeasonSelect season={season} getPath={(value) => getPlayerPath(playerId, '', value)} />
          </>
        }
      />
    );
  }

  return (
    <>
      <div className="pageCard teamHead" style={{ '--team-color': color }}>
        <div className="teamHeadTop">
          <TeamLogo team={team} size={52} />
          <div>
            <h1>{player.name}</h1>
            {team && (
              <p>
                <Link href={getTeamPath(team, linkSeason)}>{NBA_TEAM_NAMES[team]}</Link>
              </p>
            )}
          </div>
          <div className="pageHeadControls">
            {groups.length > 1 && (
              <Choices
                label="Season part"
                options={groups.map((value) => ({ value, label: SEASON_TYPE_LABELS[value] }))}
                value={group}
                onChange={setPickedGroup}
              />
            )}
            <SeasonSelect
              season={season}
              getPath={(value) => getPlayerPath(playerId, player.name, value)}
            />
          </div>
        </div>
        <PlayerStatLine
          playerId={playerId}
          games={shownFinished}
          league={group === 'regular' ? league : null}
          isRegularSeason={group === 'regular'}
        />
      </div>
      {group === 'regular' && league && teamSeasons && (
        <BpmCard player={player} teamSeasons={teamSeasons} league={league} color={color} />
      )}
      {shownGames.length > 0 && (
        <SeasonMap key={group} player={player} games={shownGames} color={color} />
      )}
      {splits.length > 1 && (
        <PageCard title="Splits">
          <DataTable
            ariaLabel={`${player.name} splits`}
            columns={SPLIT_COLUMNS}
            rows={splits}
            getKey={(row) => row.label}
          />
        </PageCard>
      )}
    </>
  );
}
