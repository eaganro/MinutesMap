import { useMemo } from 'react';
import DataTable from '../DataTable/DataTable';
import ResultsStrip, { getLargestMargin } from '../ResultsStrip/ResultsStrip';
import RotationRows from '../Rotation/RotationRows';
import { useTeamRotation } from '../Rotation/useTeamRotation';
import TeamLogo from '../Schedule/TeamLogo';
import ChartFrame from '../SeasonChart/ChartFrame';
import { ROTATION_COLUMNS } from '../SeasonChart/statColumns';
import TeamPageLink from '../TeamPageLink/TeamPageLink';
import { useAsyncData } from '../hooks/data/useAsyncData';
import { useTheme } from '../hooks/ui/useTheme';
import { loadLeague, loadTeamSeason } from '../../data/seasonData';
import {
  deriveSeasonLabel,
  formatShortDate,
  NBA_TEAM_NAMES,
} from '../../domain/game-selection/teamSchedule';
import { formatDecimal, formatSigned, signClass } from '../../domain/season/box';
import {
  buildStandings,
  formatOrdinal,
  formatRecord,
  getTeamGames,
} from '../../domain/season/standings';
import { getMatchupColors } from '../../helpers/teamColors';
import Link from '../../routing/Link';
import { getGamePath } from '../../routing/routes';
import './MatchupPreview.scss';

const ROTATION_GAMES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const RANKED_STATS = [
  ['net', 'NET', 'Points better than opponents per 100 possessions', formatSigned],
  ['ortg', 'OFF', 'Points scored per 100 possessions'],
  ['drtg', 'DEF', 'Points allowed per 100 possessions'],
  ['pace', 'PACE', 'Possessions per 48 minutes'],
  ['tp', '3P%', 'Three-point percentage'],
  ['reb', 'REB', 'Rebounds per game'],
  ['ast', 'AST', 'Assists per game'],
  ['to', 'TO', 'Turnovers per game'],
];

/** What the season says about a game: each team's form, their meetings and recent games. */
export function describeMatchup(league, { gameId, away, home }) {
  const { rows } = buildStandings(league);
  const date = gameId.slice(0, 10);
  const describeTeam = (abbr, isHome) => {
    const played = getTeamGames(league, abbr).filter((game) => game.isPlayed && game.date < date);
    const counted = played.filter((game) => game.seasonType !== 'preseason');
    const last = played.at(-1);
    return {
      ...rows.find((row) => row.abbr === abbr),
      isHome,
      // Full days off between the last game and this one.
      rest: last ? Math.round((Date.parse(date) - Date.parse(last.date)) / DAY_MS) - 1 : null,
      rotationIds: (counted.length ? counted : played)
        .slice(-ROTATION_GAMES)
        .map((game) => game.id),
    };
  };
  return {
    teams: [describeTeam(away, false), describeTeam(home, true)],
    meetings: getTeamGames(league, away).filter(
      (game) => game.opponent === home && game.isPlayed && game.seasonType !== 'preseason',
    ),
  };
}

function describeSeries(meetings, away, home) {
  const awayWins = meetings.filter((game) => game.result === 'W').length;
  const homeWins = meetings.length - awayWins;
  if (awayWins === homeWins) return `Season series tied ${awayWins}-${homeWins}`;
  return awayWins > homeWins
    ? `${away} leads the season series ${awayWins}-${homeWins}`
    : `${home} leads the season series ${homeWins}-${awayWins}`;
}

const getColumns = (scaleMargin) => [
  {
    key: 'team',
    label: 'TEAM',
    isText: true,
    render: (row) => (
      <TeamPageLink abbr={row.abbr} className="previewTeam">
        <TeamLogo team={row.abbr} size={20} />
        {row.abbr}
      </TeamPageLink>
    ),
  },
  { key: 'record', label: 'W-L', isHighlight: true, render: (row) => formatRecord(row.record) },
  {
    key: 'place',
    label: 'CONF',
    title: 'Place in the conference',
    render: (row) => `${formatOrdinal(row.place)} ${row.conference}`,
  },
  {
    key: 'site',
    label: 'HOME/AWAY',
    title: 'Record at home for the home team, and on the road for the visitors',
    render: (row) =>
      row.isHome ? `${formatRecord(row.home)} home` : `${formatRecord(row.away)} away`,
  },
  { key: 'l10', label: 'L10', title: 'Last 10 games', render: (row) => formatRecord(row.lastTen) },
  { key: 'streak', label: 'STRK', title: 'Current streak', render: (row) => row.streak || '–' },
  {
    key: 'rest',
    label: 'REST',
    title: 'Days off since the last game',
    render: (row) =>
      row.rest === null ? '–' : row.rest <= 0 ? 'B2B' : `${row.rest} day${row.rest > 1 ? 's' : ''}`,
  },
  ...RANKED_STATS.map(([key, label, title, format = formatDecimal]) => ({
    key,
    label,
    title: `${title}, with the league rank`,
    toneOf: key === 'net' ? (row) => signClass(row.stats?.net) : undefined,
    render: (row) =>
      row.stats && (
        <>
          {format(row.stats[key], 1)} <small>{formatOrdinal(row.ranks[key])}</small>
        </>
      ),
  })),
  {
    key: 'recent',
    label: 'LAST 10 MARGINS',
    render: (row) => (
      <ResultsStrip games={row.recent} team={row.abbr} scaleMargin={scaleMargin} isMini />
    ),
  },
];

function RotationTeam({ abbr, color, rotation }) {
  return (
    <>
      <div className="previewRotationTeam">
        <span className="teamSwatch" style={{ background: color }} />
        <TeamPageLink abbr={abbr}>{NBA_TEAM_NAMES[abbr]}</TeamPageLink>
      </div>
      {rotation.status === 'success' ? (
        <RotationRows rotation={rotation.data} color={color} />
      ) : (
        <p className="previewNote">
          {rotation.status === 'loading' ? 'Loading rotation…' : 'No recent games to show.'}
        </p>
      )}
    </>
  );
}

/** A game that hasn't started: how the teams compare and who usually plays when. */
export default function MatchupPreview({ gameId, away, home }) {
  const { isDarkMode } = useTheme();
  const season = deriveSeasonLabel(gameId.slice(0, 10));
  const { status, data: league } = useAsyncData(`league/${season}`, () => loadLeague(season));
  const matchup = useMemo(
    () => league && describeMatchup(league, { gameId, away, home }),
    [league, gameId, away, home],
  );
  const [awayTeam, homeTeam] = matchup?.teams || [];
  const awayRotation = useTeamRotation(away, awayTeam?.rotationIds || null, () =>
    loadTeamSeason(away, season),
  );
  const homeRotation = useTeamRotation(home, homeTeam?.rotationIds || null, () =>
    loadTeamSeason(home, season),
  );
  const colors = getMatchupColors(away, home, isDarkMode, true);
  const columns = useMemo(
    () => getColumns(getLargestMargin((matchup?.teams || []).flatMap((team) => team.recent))),
    [matchup],
  );

  if (!matchup) {
    return (
      <p className="previewNote" role="status">
        {status === 'loading' ? 'Loading the matchup…' : 'The game has not started.'}
      </p>
    );
  }
  return (
    <section className="matchupPreview" aria-label="Matchup preview">
      <DataTable
        ariaLabel={`${away} and ${home} this season`}
        columns={columns}
        rows={matchup.teams}
        getKey={(row) => row.abbr}
      />
      {matchup.meetings.length > 0 && (
        <p className="previewSeries">
          <strong>{describeSeries(matchup.meetings, away, home)}</strong>
          {matchup.meetings.map((game) => (
            <Link key={game.id} href={getGamePath(game.id)}>
              {formatShortDate(game.date)}: {game.away} {game.awayScore}, {game.home}{' '}
              {game.homeScore}
            </Link>
          ))}
        </p>
      )}
      <div className="previewRotationHead">
        <h2>Recent rotations</h2>
        <p>
          The taller the shape, the more of a team’s last {ROTATION_GAMES} games the player was on
          court at that point.
        </p>
      </div>
      <ChartFrame
        ariaLabel="Both teams’ recent rotations"
        labelHeader=""
        labelWidth={160}
        columns={ROTATION_COLUMNS}
      >
        <RotationTeam abbr={away} color={colors.away} rotation={awayRotation} />
        <RotationTeam abbr={home} color={colors.home} rotation={homeRotation} />
      </ChartFrame>
    </section>
  );
}
