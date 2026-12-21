import { useMemo, useState } from 'react';
import Choices from '../components/Choices/Choices';
import DataTable from '../components/DataTable/DataTable';
import TeamLogo from '../components/Schedule/TeamLogo';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { loadLeague } from '../data/seasonData';
import { NBA_TEAM_ABBRS, NBA_TEAM_NAMES } from '../domain/game-selection/teamSchedule';
import { formatDecimal, formatPercent, formatSigned, scaleBox } from '../domain/season/box';
import { getCurrentSeason } from '../domain/season/seasons';
import { getMainSeasonType } from '../domain/season/standings';
import Link from '../routing/Link';
import { useScrollRestore } from '../routing/router';
import { getPlayerPath, getPlayersPath, getTeamPath } from '../routing/routes';
import { DataMessage, PageCard, SeasonSelect } from './PageParts';
import { useSeasonPage } from './useSeasonPage';

const FIRST_ROWS = 100;
const RATES = [
  { value: 'game', label: 'Per game' },
  { value: 'per36', label: 'Per 36' },
  { value: 'total', label: 'Totals' },
];
// Shooting percentages rank only players on pace for the NBA's own minimums for its
// leaders: 300 field goals, 82 threes or 125 free throws made over 82 games.
const MIN_MAKES_PER_GAME = { fg: 300 / 82, tp: 1, ft: 125 / 82 };

const getFactor = (player, rate) =>
  rate === 'total'
    ? 1
    : rate === 'game'
      ? 1 / player.games
      : (36 * 60) / Math.max(player.total.seconds, 1);

/** Rows for one season type: players with enough minutes, with stats at the chosen rate. */
function buildRows(league, rate, team, includesAll) {
  const players = league.players[getMainSeasonType(league)] || [];
  const mostGames = Math.max(1, ...players.map((player) => player.games));
  return players
    .filter((player) => player.total.seconds > 0 && (!team || player.team === team))
    .filter(
      (player) =>
        includesAll ||
        (player.games >= mostGames * 0.25 && player.total.seconds / player.games >= 10 * 60),
    )
    .map((player) => ({
      ...player,
      line: scaleBox(player.total, getFactor(player, rate)),
      isQualified: {
        fg: player.total.fgm >= MIN_MAKES_PER_GAME.fg * mostGames,
        tp: player.total.tpm >= MIN_MAKES_PER_GAME.tp * mostGames,
        ft: player.total.ftm >= MIN_MAKES_PER_GAME.ft * mostGames,
      },
    }));
}

function getColumns(rate, season) {
  const digits = rate === 'total' ? 0 : 1;
  const stat = (key, label, isHighlight = false) => ({
    key,
    label,
    isHighlight,
    value: (row) => row.line[key],
    render: (row) => formatDecimal(row.line[key], digits),
  });
  const percent = (key, label, made, attempted) => ({
    key,
    label,
    title: 'Sorts players with enough makes to qualify; the rest come last',
    value: (row) => (row.isQualified[key] ? row.total[made] / row.total[attempted] : null),
    render: (row) => formatPercent(row.total[made], row.total[attempted]),
  });
  return [
    {
      key: 'name',
      label: 'PLAYER',
      isText: true,
      value: (row) => row.name,
      render: (row) => <Link href={getPlayerPath(row.id, row.name, season)}>{row.name}</Link>,
    },
    {
      key: 'team',
      label: 'TEAM',
      isText: true,
      value: (row) => row.team,
      render: (row) => (
        <Link className="teamCell" href={getTeamPath(row.team, season)}>
          <TeamLogo team={row.team} size={16} />
          {row.team}
        </Link>
      ),
    },
    { key: 'games', label: 'GP', value: (row) => row.games },
    {
      key: 'min',
      label: 'MIN',
      value: (row) => (rate === 'total' ? row.total.seconds : row.total.seconds / row.games),
      render: (row) =>
        formatDecimal(row.total.seconds / 60 / (rate === 'total' ? 1 : row.games), digits),
    },
    stat('pts', 'PTS', true),
    stat('reb', 'REB', true),
    stat('ast', 'AST', true),
    stat('stl', 'STL'),
    stat('blk', 'BLK'),
    stat('to', 'TO'),
    stat('fga', 'FGA'),
    percent('fg', 'FG%', 'fgm', 'fga'),
    stat('tpm', '3PM'),
    percent('tp', '3P%', 'tpm', 'tpa'),
    stat('fta', 'FTA'),
    percent('ft', 'FT%', 'ftm', 'fta'),
    {
      key: 'pm',
      label: '+/-',
      value: (row) => row.line.pm,
      render: (row) => formatSigned(row.line.pm, digits),
    },
  ];
}

export default function PlayersPage({ season }) {
  const [rate, setRate] = useState('game');
  const [team, setTeam] = useState('');
  const [includesAll, setIncludesAll] = useState(false);
  const [showsAllRows, setShowsAllRows] = useState(false);
  const linkSeason = season === getCurrentSeason() ? null : season;
  const {
    status,
    data: league,
    retry,
  } = useAsyncData(`league/${season}`, () => loadLeague(season));
  const rows = useMemo(
    () => league && buildRows(league, rate, team, includesAll || Boolean(team)),
    [league, rate, team, includesAll],
  );
  const columns = useMemo(() => getColumns(rate, linkSeason), [rate, linkSeason]);
  useScrollRestore(Boolean(rows));
  useSeasonPage({
    title: `NBA player stats, ${season} | MinutesMap`,
    description: `Every NBA player’s ${season} minutes and stats, per game, per 36 minutes or in total, each with a map of their whole season.`,
    url: `${SITE_URL}${getPlayersPath(linkSeason)}`,
  });

  return (
    <>
      <div className="pageHead">
        <h1>Players</h1>
        <div className="pageHeadControls">
          <SeasonSelect season={season} getPath={getPlayersPath} />
        </div>
      </div>
      {!rows ? (
        <DataMessage status={status} retry={retry} missing={`No games in ${season} yet.`} />
      ) : (
        <PageCard
          title={team ? NBA_TEAM_NAMES[team] : 'League'}
          note={
            includesAll || team
              ? `${rows.length} players`
              : `${rows.length} players with 10+ minutes a game in a quarter of the season’s games`
          }
          controls={
            <>
              <select
                className="seasonSelect"
                aria-label="Team"
                value={team}
                onChange={(event) => setTeam(event.target.value)}
              >
                <option value="">All teams</option>
                {NBA_TEAM_ABBRS.map((abbr) => (
                  <option key={abbr} value={abbr}>
                    {NBA_TEAM_NAMES[abbr]}
                  </option>
                ))}
              </select>
              {!team && (
                <button
                  type="button"
                  className="scControl isStandalone"
                  aria-pressed={includesAll}
                  onClick={() => setIncludesAll(!includesAll)}
                >
                  Include everyone
                </button>
              )}
              <Choices label="Stats shown" options={RATES} value={rate} onChange={setRate} />
            </>
          }
        >
          <DataTable
            ariaLabel="Player stats"
            columns={columns}
            rows={rows}
            getKey={(row) => row.id}
            initialSort={{ key: 'pts', direction: 'desc' }}
            showRank
            limit={showsAllRows ? Infinity : FIRST_ROWS}
          />
          {rows.length > FIRST_ROWS && !showsAllRows && (
            <button type="button" className="showAllRows" onClick={() => setShowsAllRows(true)}>
              Show all {rows.length} players
            </button>
          )}
        </PageCard>
      )}
    </>
  );
}
