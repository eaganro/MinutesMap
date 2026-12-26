import { useMemo, useState } from 'react';
import CardSection from '../CardSection/CardSection';
import ShowMoreButton from '../Controls/ShowMoreButton';
import DataTable from '../DataTable/DataTable';
import ResultsStrip, { getLargestMargin } from '../ResultsStrip/ResultsStrip';
import RotationRows from '../Rotation/RotationRows';
import { useTeamRotation } from '../Rotation/useTeamRotation';
import TeamLogo from '../Schedule/TeamLogo';
import ChartFrame from '../SeasonChart/ChartFrame';
import { ROTATION_COLUMNS } from '../SeasonChart/statColumns';
import TeamPageLink from '../TeamPageLink/TeamPageLink';
import { useAsyncData } from '../hooks/data/useAsyncData';
import { useMediaQuery } from '../hooks/ui/useMediaQuery';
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
  formatRest,
  getRestDays,
  getTeamGames,
} from '../../domain/season/standings';
import { isCupFinal } from '../../domain/season/seasonTypes';
import { getMatchupColors } from '../../helpers/teamColors';
import Link from '../../routing/Link';
import { getGamePath } from '../../routing/routes';
import './MatchupPreview.scss';

const ROTATION_GAMES = 5;
// The players of each team shown at first: past these are mostly the ends of one-sided games.
const ROTATION_PLAYERS = 10;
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
function describeMatchup(league, { gameId, away, home }) {
  const { rows } = buildStandings(league);
  const date = gameId.slice(0, 10);
  const describeTeam = (abbr, isHome) => {
    const played = getTeamGames(league, abbr).filter((game) => game.isPlayed && game.date < date);
    const counted = played.filter((game) => game.seasonType !== 'preseason');
    const last = played.at(-1);
    return {
      ...rows.find((row) => row.abbr === abbr),
      isHome,
      rest: getRestDays(date, last?.date),
      rotationIds: (counted.length ? counted : played)
        .slice(-ROTATION_GAMES)
        .map((game) => game.id),
    };
  };
  return {
    teams: [describeTeam(away, false), describeTeam(home, true)],
    meetings: getTeamGames(league, away).filter(
      (game) =>
        game.opponent === home &&
        game.isPlayed &&
        game.seasonType !== 'preseason' &&
        !isCupFinal(game),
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

// Marks the better of the two teams at something, given a number that is higher for it.
const markBetter = (teams, numberOf) => (row) => {
  const other = teams.find((team) => team !== row);
  return numberOf(row) > numberOf(other) ? 'isHighlight' : undefined;
};

const renderTeam = (row) => (
  <TeamPageLink abbr={row.abbr} className="previewTeam">
    <TeamLogo team={row.abbr} size={20} />
    {row.abbr}
  </TeamPageLink>
);

/** The tone of a ranked stat: by its sign, the better team in bold, or none for pace. */
function getStatTone(key, teams) {
  if (key === 'net') return (row) => signClass(row.stats?.net);
  return key === 'pace' ? undefined : markBetter(teams, (row) => -row.ranks[key]);
}

/** What the table compares; the better team at each is in bold. */
const getColumns = (teams) => [
  { key: 'team', label: 'TEAM', isText: true, render: renderTeam },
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
    toneOf: markBetter(teams, (row) => (row.isHome ? row.home : row.away).pct),
    render: (row) =>
      row.isHome ? `${formatRecord(row.home)} home` : `${formatRecord(row.away)} away`,
  },
  {
    key: 'l10',
    label: 'L10',
    title: 'Last 10 games',
    toneOf: markBetter(teams, (row) => row.lastTen.pct),
    render: (row) => formatRecord(row.lastTen),
  },
  { key: 'streak', label: 'STRK', title: 'Current streak', render: (row) => row.streak || '–' },
  {
    key: 'rest',
    label: 'REST',
    title: 'Days off since the last game',
    render: (row) => formatRest(row.rest),
  },
  ...RANKED_STATS.map(([key, label, title, format = formatDecimal]) => ({
    key,
    label,
    title: `${title}, with the league rank`,
    toneOf: getStatTone(key, teams),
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
      <ResultsStrip
        games={row.recent}
        team={row.abbr}
        scaleMargin={getLargestMargin(teams.flatMap((team) => team.recent))}
        isMini
      />
    ),
  },
];

/** The table turned on its side for phones: what is compared runs down between the teams. */
function SideBySide({ ariaLabel, columns, teams }) {
  const [teamColumn, ...facts] = columns;
  const [away, home] = teams;
  return (
    <table className="previewSides" aria-label={ariaLabel}>
      <thead>
        <tr>
          <th scope="col">{teamColumn.render(away)}</th>
          <td />
          <th scope="col">{teamColumn.render(home)}</th>
        </tr>
      </thead>
      <tbody>
        {facts.map((fact) => {
          const cell = (row) => (
            <td className={fact.isHighlight ? 'isHighlight' : fact.toneOf?.(row)}>
              {fact.render(row)}
            </td>
          );
          return (
            <tr key={fact.key}>
              {cell(away)}
              <th scope="row" title={fact.title}>
                {fact.label}
              </th>
              {cell(home)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** One team's part of the rotation chart, which is a table to screen readers. */
function RotationTeam({ abbr, color, rotation, limit }) {
  return (
    <>
      <div className="previewRotationTeam" role="row">
        <span role="rowheader">
          <span className="teamSwatch" style={{ background: color }} />
          <TeamPageLink abbr={abbr}>{NBA_TEAM_NAMES[abbr]}</TeamPageLink>
        </span>
      </div>
      {rotation.status === 'success' ? (
        <RotationRows rotation={rotation.data} color={color} limit={limit} />
      ) : (
        <div className="previewNote" role="row">
          <span role="cell">
            {rotation.status === 'loading' ? 'Loading rotation…' : 'No recent games to show.'}
          </span>
        </div>
      )}
    </>
  );
}

/** A game that hasn't started: how the teams compare and who usually plays when. */
export default function MatchupPreview({ gameId, away, home }) {
  const { isDarkMode } = useTheme();
  const isPhone = useMediaQuery('(max-width: 700px)');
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
  const [showsEveryone, setShowsEveryone] = useState(false);
  const colors = getMatchupColors(away, home, isDarkMode, true);
  const columns = useMemo(() => matchup && getColumns(matchup.teams), [matchup]);

  if (!matchup) {
    return (
      <p className="previewNote" role="status">
        {status === 'loading' ? 'Loading the matchup…' : 'The game has not started.'}
      </p>
    );
  }
  const tableLabel = `${away} and ${home} this season`;
  const playerCounts = [awayRotation, homeRotation].map(({ data }) => data?.players.length || 0);
  const limit = showsEveryone ? Infinity : ROTATION_PLAYERS;
  return (
    <section className="matchupPreview" aria-label="Matchup preview">
      {isPhone ? (
        <SideBySide ariaLabel={tableLabel} columns={columns} teams={matchup.teams} />
      ) : (
        <DataTable
          ariaLabel={tableLabel}
          columns={columns}
          rows={matchup.teams}
          getKey={(row) => row.abbr}
        />
      )}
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
      <CardSection
        title="Recent rotations"
        note={`The taller the shape, the more of a team’s last ${ROTATION_GAMES} games the player was on court at that point.`}
      >
        <ChartFrame
          ariaLabel="Both teams’ recent rotations"
          labelHeader="Player"
          labelWidth={160}
          columns={ROTATION_COLUMNS}
        >
          <RotationTeam abbr={away} color={colors.away} rotation={awayRotation} limit={limit} />
          <RotationTeam abbr={home} color={colors.home} rotation={homeRotation} limit={limit} />
        </ChartFrame>
        {playerCounts.some((count) => count > ROTATION_PLAYERS) && (
          <ShowMoreButton
            isExpanded={showsEveryone}
            onClick={() => setShowsEveryone(!showsEveryone)}
          >
            {showsEveryone
              ? `Show ${ROTATION_PLAYERS} a team`
              : `Show all ${playerCounts[0] + playerCounts[1]} players`}
          </ShowMoreButton>
        )}
      </CardSection>
    </section>
  );
}
