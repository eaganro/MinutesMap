import { useMemo, useState } from 'react';
import Choices from '../components/Controls/Choices';
import DataTable from '../components/DataTable/DataTable';
import ResultsStrip, { getLargestMargin } from '../components/ResultsStrip/ResultsStrip';
import TeamLogo from '../components/Schedule/TeamLogo';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import Link from '../routing/Link';
import { getGamePath, getTeamPath, getTeamsPath } from '../routing/routes';
import { loadLeague } from '../data/seasonData';
import { NBA_CONFERENCES, formatShortDate } from '../domain/game-selection/teamSchedule';
import { getCurrentSeason } from '../domain/season/seasons';
import { buildStandings, formatRecord } from '../domain/season/standings';
import { formatDecimal, formatSigned, signClass } from '../domain/season/box';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { useSeasonPage } from './useSeasonPage';
import { DataMessage, PageCard, PageHead } from './PageParts';

const VIEWS = [
  { value: 'standings', label: 'Standings' },
  { value: 'stats', label: 'Team stats', shortLabel: 'Stats' },
];
// The last places that reach the playoffs outright, and the play-in tournament.
const STANDINGS_CUTOFFS = [6, 10];

const teamColumn = (season) => ({
  key: 'team',
  label: 'TEAM',
  isText: true,
  value: (row) => row.name,
  render: (row) => (
    <Link className="teamCell" href={getTeamPath(row.abbr, season)}>
      <TeamLogo team={row.abbr} size={20} />
      <span className="teamCellName">{row.name}</span>
      <span className="teamCellCode">{row.abbr}</span>
    </Link>
  ),
});

const recordColumn = {
  key: 'record',
  label: 'W-L',
  isHighlight: true,
  value: (row) => row.record.pct,
  render: (row) => formatRecord(row.record),
};

const formatGamesBack = (value) => (value <= 0 ? '–' : value % 1 ? value.toFixed(1) : value);

const getStandingsColumns = (season, scaleMargin) => [
  teamColumn(season),
  recordColumn,
  {
    key: 'gb',
    label: 'GB',
    title: 'Games behind the conference leader',
    sortsLowFirst: true,
    value: (row) => row.gamesBack,
    render: (row) => formatGamesBack(row.gamesBack),
  },
  {
    key: 'net',
    label: 'NET',
    title: 'Points better than opponents per 100 possessions',
    value: (row) => row.stats?.net,
    render: (row) => formatSigned(row.stats?.net, 1),
    toneOf: (row) => signClass(row.stats?.net),
  },
  {
    key: 'home',
    label: 'HOME',
    value: (row) => row.home.pct,
    render: (row) => formatRecord(row.home),
  },
  {
    key: 'away',
    label: 'AWAY',
    value: (row) => row.away.pct,
    render: (row) => formatRecord(row.away),
  },
  {
    key: 'l10',
    label: 'L10',
    title: 'Last 10 games',
    value: (row) => row.lastTen.pct,
    render: (row) => formatRecord(row.lastTen),
  },
  {
    key: 'streak',
    label: 'STRK',
    title: 'Current streak',
    value: (row) =>
      row.streak ? Number(row.streak.slice(1)) * (row.streak[0] === 'W' ? 1 : -1) : null,
    render: (row) => row.streak || '–',
    toneOf: (row) => signClass({ W: 1, L: -1 }[row.streak?.[0]]),
  },
  {
    key: 'recent',
    label: 'LAST 10 MARGINS',
    render: (row) => (
      <ResultsStrip games={row.recent} team={row.abbr} scaleMargin={scaleMargin} isMini />
    ),
  },
  {
    key: 'next',
    label: 'NEXT',
    isText: true,
    render: (row) =>
      row.next ? (
        <Link href={getGamePath(row.next.id, { team: row.abbr })}>
          {formatShortDate(row.next.date)} {row.next.isHome ? 'v' : '@'} {row.next.opponent}
        </Link>
      ) : (
        '–'
      ),
  },
];

const STAT_COLUMNS = [
  ['net', 'NET', 'Points better than opponents per 100 possessions', formatSigned],
  ['ortg', 'ORTG', 'Points scored per 100 possessions'],
  ['drtg', 'DRTG', 'Points allowed per 100 possessions'],
  ['pace', 'PACE', 'Possessions per 48 minutes'],
  ['pts', 'PTS', 'Points per game'],
  ['opp', 'OPP', 'Points allowed per game'],
  ['fg', 'FG%'],
  ['tp', '3P%'],
  ['tpa', '3PA', 'Three-pointers attempted per game'],
  ['ft', 'FT%'],
  ['reb', 'REB'],
  ['ast', 'AST'],
  ['stl', 'STL'],
  ['blk', 'BLK'],
  ['to', 'TO'],
];
const LOW_FIRST = new Set(['drtg', 'opp', 'to']);

const getStatColumns = (season) => [
  teamColumn(season),
  recordColumn,
  ...STAT_COLUMNS.map(([key, label, title, format = formatDecimal]) => ({
    key,
    label,
    title,
    sortsLowFirst: LOW_FIRST.has(key),
    value: (row) => row.stats?.[key],
    render: (row) => format(row.stats?.[key], 1),
  })),
];

export default function TeamsPage({ season }) {
  const [view, setView] = useState('standings');
  const isCurrent = season === getCurrentSeason();
  const linkSeason = isCurrent ? null : season;
  const {
    status,
    data: league,
    retry,
  } = useAsyncData(`league/${season}`, () => loadLeague(season));
  const standings = useMemo(() => league && buildStandings(league), [league]);
  const columns = useMemo(() => {
    if (view === 'stats') return getStatColumns(linkSeason);
    const recentGames = (standings?.rows || []).flatMap((row) => row.recent);
    return getStandingsColumns(linkSeason, getLargestMargin(recentGames));
  }, [view, linkSeason, standings]);
  useSeasonPage({
    title: `NBA standings and team stats, ${season} | MinutesMap`,
    description: `${season} NBA standings with recent form, net rating and pace, and every team’s rotation, roster and games.`,
    url: `${SITE_URL}${getTeamsPath(linkSeason)}`,
  });

  const conferences = useMemo(
    () =>
      NBA_CONFERENCES.map(({ name }) => ({
        label: name,
        rows: (standings?.rows || [])
          .filter((row) => row.conference === name)
          .sort((a, b) => a.place - b.place),
      })),
    [standings],
  );
  const isStats = view === 'stats';
  const isPreseason = standings?.seasonType === 'preseason';
  const notes = [
    isPreseason && 'Preseason.',
    isStats && 'Per game. Ratings are per 100 possessions.',
    !isStats && !isPreseason && 'Lines mark the playoff and play-in places.',
  ];

  return (
    <>
      <PageHead
        title="Teams"
        note={standings && notes.filter(Boolean).join(' ')}
        controls={<Choices label="Table" options={VIEWS} value={view} onChange={setView} />}
        season={season}
        getPath={getTeamsPath}
      />
      {!standings ? (
        <DataMessage status={status} retry={retry} missing={`No games in ${season} yet.`} />
      ) : (
        <PageCard>
          <DataTable
            key={view}
            ariaLabel={isStats ? 'Team stats' : 'Standings'}
            columns={columns}
            {...(isStats
              ? { rows: standings.rows, initialSort: { key: 'net', direction: 'desc' } }
              : { groups: conferences, cutoffs: isPreseason ? [] : STANDINGS_CUTOFFS })}
            getKey={(row) => row.abbr}
            showRank
          />
        </PageCard>
      )}
    </>
  );
}
