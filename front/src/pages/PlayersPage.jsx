import { useMemo, useState } from 'react';
import Choices from '../components/Controls/Choices';
import Select from '../components/Controls/Select';
import ShowMoreButton from '../components/Controls/ShowMoreButton';
import DataTable from '../components/DataTable/DataTable';
import { ADVANCED_COLUMNS, getRateFactor, RATES } from '../components/DataTable/playerRates';
import TeamLogo from '../components/Schedule/TeamLogo';
import { useAsyncData } from '../components/hooks/data/useAsyncData';
import { useMediaQuery } from '../components/hooks/ui/useMediaQuery';
import { SITE_URL } from '../components/hooks/ui/usePageMeta';
import { loadLeague } from '../data/seasonData';
import {
  NBA_TEAM_ABBRS,
  NBA_TEAM_NAMES,
  normalizeTeamAbbr,
} from '../domain/game-selection/teamSchedule';
import { buildAdvancedStats } from '../domain/season/advanced';
import { formatDecimal, formatPercent, formatSigned, scaleBox } from '../domain/season/box';
import { ADVANCED_MINUTES, getRegulars, REGULAR_MINUTES } from '../domain/season/regulars';
import { getCurrentSeason } from '../domain/season/seasons';
import { getMainSeasonType } from '../domain/season/standings';
import Link from '../routing/Link';
import { updateSearch, useSearch } from '../routing/router';
import { getPlayerPath, getPlayersPath, getTeamPath } from '../routing/routes';
import { DataMessage, PageCard, PageHead } from './PageParts';
import { useSeasonPage } from './useSeasonPage';

const FIRST_ROWS = 100;
const TEAM_OPTIONS = [
  { value: '', label: 'All teams' },
  ...NBA_TEAM_ABBRS.map((abbr) => ({ value: abbr, label: NBA_TEAM_NAMES[abbr] })),
];
const SCOPES = [
  { value: 'regulars', label: 'Regulars' },
  { value: 'everyone', label: 'Everyone' },
];
// Shooting percentages rank only players on pace for the NBA's own minimums for its
// leaders: 300 field goals, 82 threes or 125 free throws made over 82 games.
const MIN_MAKES_PER_GAME = { fg: 300 / 82, tp: 1, ft: 125 / 82 };

const pickOption = (options, value) => options.find((option) => option.value === value)?.value;

/** How the address says to show the players, as in `?stats=advanced&team=PHI&sort=ts`. */
function parseView(search) {
  const params = new URLSearchParams(search);
  const rate = pickOption(RATES, params.get('stats')) || 'game';
  const team = normalizeTeamAbbr(params.get('team')) || '';
  const [sortKey, direction] = (params.get('sort') || '').split('-');
  return {
    rate,
    team,
    // One team's list is short enough for everyone, unless the reader has said otherwise.
    scope: pickOption(SCOPES, params.get('show')) || (team ? 'everyone' : 'regulars'),
    sort: { key: sortKey, direction: direction === 'asc' ? 'asc' : 'desc' },
  };
}

const getDefaultSort = (rate) => ({ key: rate === 'advanced' ? 'bpm' : 'pts', direction: 'desc' });

const getMinutes = (rate) => (rate === 'advanced' ? ADVANCED_MINUTES : REGULAR_MINUTES);

/** Rows for one season type: players with enough minutes, with stats at the chosen rate. */
function buildRows(league, advanced, rate, team, includesAll) {
  const players = league.players[getMainSeasonType(league)] || [];
  const mostGames = Math.max(1, ...players.map((player) => player.games));
  const regulars = new Set(getRegulars(players, getMinutes(rate)));
  return players
    .filter((player) => player.total.seconds > 0 && (!team || player.team === team))
    .filter((player) => includesAll || regulars.has(player))
    .map((player) => ({
      ...player,
      advanced: advanced.get(player.id),
      isRegular: regulars.has(player),
      line: scaleBox(player.total, getRateFactor(player, rate)),
      isQualified: {
        fg: player.total.fgm >= MIN_MAKES_PER_GAME.fg * mostGames,
        tp: player.total.tpm >= MIN_MAKES_PER_GAME.tp * mostGames,
        ft: player.total.ftm >= MIN_MAKES_PER_GAME.ft * mostGames,
      },
    }));
}

// On phones a logo beside the name does for the team, to leave room for the stats.
function getColumns(rate, season, isPhone) {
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
  const boxColumns = [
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
  return [
    {
      key: 'name',
      label: 'PLAYER',
      isText: true,
      value: (row) => row.name,
      render: (row) => (
        <Link className="teamCell" href={getPlayerPath(row.id, row.name, season)}>
          {isPhone && <TeamLogo team={row.team} size={16} />}
          {row.name}
        </Link>
      ),
    },
    !isPhone && {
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
    ...(rate === 'advanced' ? ADVANCED_COLUMNS : boxColumns),
  ].filter(Boolean);
}

export default function PlayersPage({ season }) {
  const search = useSearch();
  const { rate, team, scope, sort: pickedSort } = useMemo(() => parseView(search), [search]);
  const [showsAllRows, setShowsAllRows] = useState(false);
  const isPhone = useMediaQuery('(max-width: 640px)');
  const linkSeason = season === getCurrentSeason() ? null : season;
  const {
    status,
    data: league,
    retry,
  } = useAsyncData(`league/${season}`, () => loadLeague(season));
  const isAdvanced = rate === 'advanced';
  const advanced = useMemo(
    () => league && buildAdvancedStats(league, getMainSeasonType(league)),
    [league],
  );
  const rows = useMemo(
    () => league && buildRows(league, advanced, rate, team, scope === 'everyone'),
    [league, advanced, rate, team, scope],
  );
  const columns = useMemo(() => getColumns(rate, linkSeason, isPhone), [rate, linkSeason, isPhone]);
  const defaultSort = getDefaultSort(rate);
  const sort = columns.some(({ key }) => key === pickedSort.key) ? pickedSort : defaultSort;
  const changeRate = (next) =>
    updateSearch({
      stats: next === 'game' ? null : next,
      // The two sets of columns share too little to keep the same order.
      ...((next === 'advanced') !== isAdvanced && { sort: null }),
    });
  const changeSort = ({ key, direction }) => {
    const isDefault = key === defaultSort.key && direction === defaultSort.direction;
    updateSearch({ sort: isDefault ? null : `${key}${direction === 'asc' ? '-asc' : ''}` });
  };
  useSeasonPage({
    title: `NBA player stats, ${season} | MinutesMap`,
    description: `Every NBA player’s ${season} minutes and stats, per game, per 36 minutes, in total or advanced, each with a map of their whole season.`,
    url: `${SITE_URL}${getPlayersPath(linkSeason)}`,
  });

  return (
    <>
      <PageHead
        title="Players"
        note={
          rows &&
          (scope === 'regulars'
            ? `${rows.length} regulars: ${getMinutes(rate)}+ minutes a game in a quarter of games.`
            : `${rows.length} players.`)
        }
        controls={
          <>
            <Select
              label="Team"
              options={TEAM_OPTIONS}
              value={team}
              onChange={(next) => updateSearch({ team: next || null })}
            />
            <Choices
              label="Players shown"
              options={SCOPES}
              value={scope}
              onChange={(next) => updateSearch({ show: next })}
            />
            <Choices label="Stats shown" options={RATES} value={rate} onChange={changeRate} />
          </>
        }
        season={season}
        getPath={(value) => `${getPlayersPath(value)}${search}`}
      />
      {!rows ? (
        <DataMessage status={status} retry={retry} missing={`No games in ${season} yet.`} />
      ) : (
        <PageCard>
          <DataTable
            // Another set of columns starts from its first one.
            key={isAdvanced ? 'advanced' : 'box'}
            ariaLabel="Player stats"
            columns={columns}
            rows={rows}
            getKey={(row) => row.id}
            sort={sort}
            onSort={changeSort}
            showRank
            limit={showsAllRows ? Infinity : FIRST_ROWS}
          />
          {rows.length > FIRST_ROWS && !showsAllRows && (
            <ShowMoreButton onClick={() => setShowsAllRows(true)}>
              Show all {rows.length} players
            </ShowMoreButton>
          )}
        </PageCard>
      )}
    </>
  );
}
