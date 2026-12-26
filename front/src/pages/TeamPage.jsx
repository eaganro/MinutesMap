import { useMemo, useState } from 'react';
import Choices from '../components/Controls/Choices';
import { buildAverageColumns } from '../components/DataTable/averageColumns';
import DataTable from '../components/DataTable/DataTable';
import { ADVANCED_COLUMNS, getRateFactor, RATES } from '../components/DataTable/playerRates';
import ResultsStrip from '../components/ResultsStrip/ResultsStrip';
import RotationRows from '../components/Rotation/RotationRows';
import { useTeamRotation } from '../components/Rotation/useTeamRotation';
import TeamLogo from '../components/Schedule/TeamLogo';
import ChartFrame from '../components/SeasonChart/ChartFrame';
import { ROTATION_COLUMNS } from '../components/SeasonChart/statColumns';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { useTheme } from '../components/hooks/ui/useTheme';
import { loadLeague, loadTeamSeason } from '../data/seasonData';
import { parseGameStatus } from '../domain/game-selection/status';
import {
  buildTeamGames,
  formatShortDate,
  NBA_TEAM_NAMES,
} from '../domain/game-selection/teamSchedule';
import { buildAdvancedStats } from '../domain/season/advanced';
import { formatDecimal, formatSigned, scaleBox, signClass, sumBoxes } from '../domain/season/box';
import { ADVANCED_MINUTES, getRegulars } from '../domain/season/regulars';
import { getCurrentSeason, getSeasonTypeGroup, SEASON_TYPE_LABELS } from '../domain/season/seasons';
import { CUP_FINAL_NOTE, isCupFinal } from '../domain/season/seasonTypes';
import {
  buildStandings,
  countRecord,
  describeUpcoming,
  formatOrdinal,
  formatRecord,
  formatRest,
} from '../domain/season/standings';
import { getMatchupColors } from '../helpers/teamColors';
import { formatStatusText } from '../helpers/utils';
import Link from '../routing/Link';
import { getGamePath, getPlayerPath, getTeamPath, getTeamsPath } from '../routing/routes';
import { DataMessage, PageCard, SeasonSelect } from './PageParts';
import { useDayGames, useSeasonPage } from './useSeasonPage';

const ROTATION_SIZES = [
  ...[5, 10, 20].map((value) => ({
    value,
    label: `Last ${value}`,
    shortLabel: value,
    name: `Last ${value}`,
  })),
  { value: Infinity, label: 'All' },
];
const TEAM_STATS = [
  ['net', 'Net rating', formatSigned],
  ['ortg', 'Offense'],
  ['drtg', 'Defense'],
  ['pace', 'Pace'],
  ['pts', 'Points'],
  ['opp', 'Allowed'],
  ['tp', '3P%'],
  ['reb', 'Rebounds'],
  ['ast', 'Assists'],
  ['to', 'Turnovers'],
];

/** The season's games from the team's side, with leaders, and today's as it stands. */
function buildGames(artifact, team, todayGames) {
  const rows = new Map(artifact.games.map((row) => [row.gameId, row]));
  return buildTeamGames({ payload: artifact, team, schedule: todayGames }).map((game) => {
    const row = rows.get(game.id);
    return {
      ...game,
      margin: game.result ? Number(game.teamScore) - Number(game.oppScore) : null,
      group: getSeasonTypeGroup(game.seasonType),
      leaders: row?.leaders || {},
      players: row?.players || [],
    };
  });
}

function TeamStatLine({ standing }) {
  if (!standing?.stats) return null;
  return (
    <dl className="statTiles">
      {TEAM_STATS.map(([key, label, format = formatDecimal]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            {format(standing.stats[key], 1)} <span>{formatOrdinal(standing.ranks[key])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The game being played, or the next one, at the end of the team's record. */
function CurrentGame({ game, team }) {
  if (!game) return null;
  const { isLive } = parseGameStatus(game.status);
  const matchup = `${game.isHome ? 'vs' : '@'} ${game.opponent}`;
  const href = getGamePath(game.id, { team });
  if (!isLive) {
    return (
      <span>
        Next{' '}
        <Link href={href}>
          {matchup} {formatShortDate(game.date, { weekday: true })}, {game.status}
        </Link>
      </span>
    );
  }
  return (
    <Link className="currentGame" href={href}>
      <span className="liveDot" />
      <b>
        {matchup} {game.teamScore}-{game.oppScore}
      </b>
      {formatStatusText(game.status)}
    </Link>
  );
}

function RotationCard({ team, artifact, games, color, season }) {
  const [size, setSize] = useState(Infinity);
  const finished = games.filter((game) => game.result);
  const real = finished.filter((game) => game.group !== 'other');
  const pool = (real.length ? real : finished).filter((game) => !isCupFinal(game));
  const picked = pool.slice(-size);
  const {
    status,
    data: loaded,
    previous,
    retry,
  } = useTeamRotation(
    team,
    picked.map((game) => game.id),
    async () => artifact,
  );
  // Another number of games keeps the rows up until its own are in.
  const data = loaded || (status === 'loading' ? previous : null);
  const span = data && `${data.games === pool.length ? 'All' : 'Last'} ${data.games}`;
  return (
    <PageCard
      title="Rotation"
      note="The taller the shape, the more of these games the player was on court at that point."
    >
      {data ? (
        <ChartFrame
          ariaLabel={`${NBA_TEAM_NAMES[team]} rotation, ${span.toLowerCase()} games`}
          labelHeader={span}
          labelWidth={160}
          columns={ROTATION_COLUMNS}
          controls={
            <Choices
              label="Games in the rotation"
              prefix="Games"
              options={ROTATION_SIZES}
              value={size}
              onChange={setSize}
            />
          }
        >
          <div role="rowgroup" className={loaded ? undefined : 'isWaitingForData'}>
            <RotationRows rotation={data} color={color} season={season} />
          </div>
        </ChartFrame>
      ) : (
        <DataMessage
          status={status}
          retry={retry}
          loading="Loading rotation…"
          missing="No finished games to show yet."
        />
      )}
    </PageCard>
  );
}

function buildRoster(games) {
  const players = new Map();
  for (const game of games) {
    for (const { playerId, name, box } of game.players) {
      const entry = players.get(playerId) || { id: playerId, name, boxes: [] };
      entry.boxes.push(box);
      players.set(playerId, entry);
    }
  }
  return [...players.values()].map(({ boxes, ...player }) => ({
    ...player,
    games: boxes.length,
    total: sumBoxes(boxes),
  }));
}

// Minutes stay per game at 36 minutes' rate, where they would all be 36.
const getSeconds = (row) => row.total.seconds / row.games;
const ROSTER_STAT_COLUMNS = {
  game: buildAverageColumns(),
  per36: buildAverageColumns({ getSeconds }),
  total: buildAverageColumns({ digits: 0 }),
};
ROSTER_STAT_COLUMNS.advanced = [ROSTER_STAT_COLUMNS.per36[0], ...ADVANCED_COLUMNS];

const getRosterColumns = (rate, season) => [
  {
    key: 'name',
    label: 'PLAYER',
    isText: true,
    value: (row) => row.name,
    render: (row) => <Link href={getPlayerPath(row.id, row.name, season)}>{row.name}</Link>,
  },
  { key: 'games', label: 'GP', value: (row) => row.games },
  ...ROSTER_STAT_COLUMNS[rate],
];

/** Everyone who has played for the team, over the games given. */
function PlayersCard({ team, games, league, season, isRegularSeason }) {
  const [pickedRate, setRate] = useState('game');
  // The advanced stats are for the regular season only.
  const rates = isRegularSeason ? RATES : RATES.filter(({ value }) => value !== 'advanced');
  const rate = rates.some(({ value }) => value === pickedRate) ? pickedRate : 'game';
  const roster = useMemo(() => buildRoster(games.filter((game) => !isCupFinal(game))), [games]);
  const advanced = useMemo(
    () => league && isRegularSeason && buildAdvancedStats(league, 'regular', team),
    [league, isRegularSeason, team],
  );
  const rows = useMemo(() => {
    const regulars = new Set(getRegulars(roster, ADVANCED_MINUTES));
    return roster.map((player) => ({
      ...player,
      averages: scaleBox(player.total, getRateFactor(player, rate)),
      advanced: advanced ? advanced.get(player.id) : null,
      isRegular: regulars.has(player),
    }));
  }, [roster, advanced, rate]);
  const columns = useMemo(() => getRosterColumns(rate, season), [rate, season]);
  return (
    <PageCard
      title="Players"
      controls={
        rows.length > 0 && (
          <Choices label="Player stats shown" options={rates} value={rate} onChange={setRate} />
        )
      }
    >
      {rows.length ? (
        <DataTable
          // The two sets of columns share too little to keep the same order.
          key={rate === 'advanced' ? 'advanced' : 'box'}
          ariaLabel={`${NBA_TEAM_NAMES[team]} player stats`}
          columns={columns}
          rows={rows}
          getKey={(row) => row.id}
          initialSort={{ key: rate === 'advanced' ? 'bpm' : 'min', direction: 'desc' }}
        />
      ) : (
        <DataMessage status="missing" missing="No finished games yet." />
      )}
    </PageCard>
  );
}

const leaderColumn = (key, label, season) => ({
  key,
  label,
  isText: true,
  value: (game) => game.leaders[key]?.value ?? null,
  render: (game) => {
    const leader = game.leaders[key];
    if (!leader) return '';
    return (
      <>
        <b>{leader.value}</b>{' '}
        <Link href={getPlayerPath(leader.id, leader.name, season)}>{leader.name}</Link>
      </>
    );
  },
});

const gameColumn = (team, { weekday = false } = {}) => ({
  key: 'date',
  label: 'GAME',
  isText: true,
  value: (game) => game.date,
  render: (game) => (
    <Link
      className={`gameCell${weekday ? ' hasWeekday' : ''}`}
      href={getGamePath(game.id, { team })}
    >
      <span className="gameCellDate">{formatShortDate(game.date, { weekday })}</span>
      <span className="gameCellSide">{game.isHome ? 'v' : '@'}</span>
      <TeamLogo team={game.opponent} size={16} />
      {game.opponent}
      {isCupFinal(game) && <small title={CUP_FINAL_NOTE}>Cup final</small>}
    </Link>
  ),
});

const getResultColumns = (team, season) => [
  gameColumn(team),
  {
    key: 'result',
    label: 'RESULT',
    isText: true,
    render: (game) => (
      <>
        <b className={signClass(game.margin)}>{game.result}</b> {game.teamScore}-{game.oppScore}
      </>
    ),
  },
  {
    key: 'margin',
    label: '+/-',
    title: 'Margin',
    value: (game) => game.margin,
    render: (game) => formatSigned(game.margin),
    toneOf: (game) => signClass(game.margin),
  },
  leaderColumn('pts', 'POINTS', season),
  leaderColumn('reb', 'REBOUNDS', season),
  leaderColumn('ast', 'ASSISTS', season),
];

/** Games to come: when they are, and how each opponent has been playing (`foe`). */
const getUpcomingColumns = (team) => [
  gameColumn(team, { weekday: true }),
  {
    key: 'time',
    label: 'TIME (ET)',
    isText: true,
    render: (game) => formatStatusText(game.status).replace(/\s+ET$/i, ''),
  },
  {
    key: 'rest',
    label: 'REST',
    title: `Days off for ${team} before the game`,
    value: (game) => game.rest,
    render: (game) => formatRest(game.rest),
  },
  {
    key: 'series',
    label: 'SERIES',
    title: `${team}’s record against them this season`,
    render: (game) => (game.meetings.length ? formatRecord(countRecord(game.meetings)) : '–'),
  },
  {
    key: 'foeRecord',
    label: 'OPP W-L',
    isHighlight: true,
    value: (game) => game.foe?.record.pct,
    render: (game) => (game.foe ? formatRecord(game.foe.record) : '–'),
  },
  {
    key: 'foeNet',
    label: 'OPP NET',
    title: 'Points better than opponents per 100 possessions, with the league rank',
    value: (game) => game.foe?.stats?.net,
    render: (game) =>
      game.foe?.stats ? (
        <>
          {formatSigned(game.foe.stats.net, 1)} <small>{formatOrdinal(game.foe.ranks.net)}</small>
        </>
      ) : (
        '–'
      ),
    toneOf: (game) => signClass(game.foe?.stats?.net),
  },
  {
    key: 'foeLastTen',
    label: 'OPP L10',
    title: 'Their last 10 games',
    value: (game) => game.foe?.lastTen.pct,
    render: (game) => (game.foe ? formatRecord(game.foe.lastTen) : '–'),
  },
  {
    key: 'foeStreak',
    label: 'OPP STRK',
    title: 'Their current streak',
    render: (game) => game.foe?.streak || '–',
  },
];

export default function TeamPage({ team, season }) {
  const name = NBA_TEAM_NAMES[team];
  const isCurrent = season === getCurrentSeason();
  const linkSeason = isCurrent ? null : season;
  const { isDarkMode } = useTheme();
  const color = getMatchupColors(team, null, isDarkMode, true).away;
  const page = useAsyncData(`team/${team}/${season}`, () => loadTeamSeason(team, season));
  const league = useAsyncData(`league/${season}`, () => loadLeague(season));
  const today = useDayGames(undefined, { isEnabled: isCurrent });

  const games = useMemo(
    () => (page.data ? buildGames(page.data, team, today.games) : []),
    [page.data, team, today.games],
  );
  const standings = useMemo(() => league.data && buildStandings(league.data), [league.data]);
  const standing = standings?.rows.find((row) => row.abbr === team);
  const groups = ['regular', 'playoffs', 'other'].filter((group) =>
    games.some((game) => game.group === group && (game.result || group === 'regular')),
  );
  const [pickedGroup, setPickedGroup] = useState(null);
  const group = pickedGroup || groups[0] || 'regular';
  const shownGames = useMemo(() => games.filter((game) => game.group === group), [games, group]);
  const finished = useMemo(() => shownGames.filter((game) => game.result), [shownGames]);
  const [picksUpcoming, setPicksUpcoming] = useState(false);
  // Only while there are any: another part of the season may have none.
  const hasUpcoming = finished.length < shownGames.length;
  const showsUpcoming = picksUpcoming && hasUpcoming;
  const listedGames = useMemo(
    () => (showsUpcoming ? describeUpcoming(shownGames, standings) : [...finished].reverse()),
    [showsUpcoming, shownGames, standings, finished],
  );
  const gameColumns = useMemo(
    () => (showsUpcoming ? getUpcomingColumns(team) : getResultColumns(team, linkSeason)),
    [showsUpcoming, team, linkSeason],
  );
  const current =
    games.find((game) => parseGameStatus(game.status).isLive) || games.find((game) => !game.result);

  useSeasonPage({
    title: `${name} rotation, stats and schedule, ${season} | MinutesMap`,
    description: `The ${name}’ ${season} season: who plays when, player averages, ratings with league ranks, and a minutes map of every game.`,
    url: `${SITE_URL}${getTeamPath(team, linkSeason)}`,
  });

  if (!page.data) {
    return (
      <>
        <h1 className="visuallyHidden">{name}</h1>
        <DataMessage
          status={page.status}
          retry={page.retry}
          loading={`Loading ${name}…`}
          missing={`No ${name} games in ${season} yet.`}
        />
      </>
    );
  }

  return (
    <>
      <div className="pageCard teamHead" style={{ '--team-color': color }}>
        <div className="teamHeadTop">
          <TeamLogo team={team} size={52} />
          <div>
            <h1>{name}</h1>
            <p>
              {standing && (
                <>
                  <b>{formatRecord(standing.record)}</b>
                  <Link href={getTeamsPath(linkSeason)}>
                    {formatOrdinal(standing.place)} in the {standing.conference}
                  </Link>
                  <span>
                    {formatRecord(standing.home)} home, {formatRecord(standing.away)} away
                  </span>
                  <span>{formatRecord(standing.lastTen)} last 10</span>
                </>
              )}
              {isCurrent && <CurrentGame game={current} team={team} />}
            </p>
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
            <SeasonSelect season={season} getPath={(value) => getTeamPath(team, value)} />
          </div>
        </div>
        <TeamStatLine standing={standing} />
        {shownGames.length > 0 && <ResultsStrip games={shownGames} team={team} />}
      </div>

      {finished.length > 0 && (
        <RotationCard
          team={team}
          artifact={page.data}
          games={shownGames}
          color={color}
          season={linkSeason}
        />
      )}

      <PlayersCard
        team={team}
        games={finished}
        league={league.data}
        season={linkSeason}
        isRegularSeason={group === 'regular'}
      />

      <PageCard
        title="Games"
        note={
          showsUpcoming
            ? 'Each opens a preview of the two teams.'
            : 'Each opens its full minutes map.'
        }
        controls={
          hasUpcoming && (
            <Choices
              label="Games shown"
              options={[
                { value: false, label: 'Results' },
                { value: true, label: 'Upcoming' },
              ]}
              value={showsUpcoming}
              onChange={setPicksUpcoming}
            />
          )
        }
      >
        <DataTable
          key={String(showsUpcoming)}
          ariaLabel={`${name} games`}
          columns={gameColumns}
          rows={listedGames}
          getKey={(game) => game.id}
        />
      </PageCard>
    </>
  );
}
