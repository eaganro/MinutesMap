import UnfoldMore from '@mui/icons-material/esm/UnfoldMore';
import UnfoldLess from '@mui/icons-material/esm/UnfoldLess';
import IconButton from '@mui/material/IconButton';
import { formatSigned } from '../../domain/season/box';
import ScrollFrame from '../ScrollFrame/ScrollFrame';
import TeamPageLink, { PlayerPageLink } from '../TeamPageLink/TeamPageLink';

const COMPACT_LAST_NAME_MAX = 12;
const COMPACT_LAST_NAME_KEEP = 10;
const DEFAULT_COLUMN_ORDER = [
  'player',
  'min',
  'pts',
  'fgm-a',
  'fg%',
  '3pm-a',
  '3p%',
  'ftm-a',
  'ft%',
  'reb',
  'oreb',
  'dreb',
  'ast',
  'stl',
  'blk',
  'to',
  'pf',
  'pm',
];
// Phones: the most-read stats first (all on screen before any scrolling), +/- among
// them, and made-attempts without the percentage columns.
const COMPACT_COLUMN_ORDER = [
  'player',
  'min',
  'pts',
  'reb',
  'ast',
  'pm',
  'fgm-a',
  '3pm-a',
  'ftm-a',
  'stl',
  'blk',
  'to',
  'pf',
  'oreb',
  'dreb',
];
const COLUMN_LABELS = {
  player: 'PLAYER',
  games: 'GP',
  min: 'MIN',
  pts: 'PTS',
  'fgm-a': 'FGM-A',
  'fg%': 'FG%',
  '3pm-a': '3PM-A',
  '3p%': '3P%',
  'ftm-a': 'FTM-A',
  'ft%': 'FT%',
  reb: 'REB',
  oreb: 'OREB',
  dreb: 'DREB',
  ast: 'AST',
  stl: 'STL',
  blk: 'BLK',
  to: 'TO',
  pf: 'PF',
  pm: '+/-',
};
// Shorter headings for the narrower phone columns.
const COMPACT_COLUMN_LABELS = {
  ...COLUMN_LABELS,
  'fgm-a': 'FG',
  '3pm-a': '3P',
  'ftm-a': 'FT',
};
const HIGHLIGHT_COLUMNS = new Set(['pts', 'reb', 'ast']);
const TOTALED_STATS = [
  'fgm',
  'fga',
  'tpm',
  'tpa',
  'ftm',
  'fta',
  'oreb',
  'dreb',
  'ast',
  'stl',
  'blk',
  'to',
  'pf',
  'pts',
];

// Season averages also say over how many games. Beside the minutes, in the room those leave
// when they aren't to the second, or last on phones: every other column stays where it was.
const withGames = (order, isCompact) =>
  isCompact ? [...order, 'games'] : order.flatMap((key) => (key === 'min' ? ['games', key] : key));

/**
 * One team's table: its game, or with `isAverages` its players' season averages (see
 * SeasonAverages), where `stats` holds averages and `totals` the team's own. `startsAt` is
 * a ref to how far sideways the table starts.
 */
export default function (
  team,
  showButton,
  showMore,
  setShowMore,
  tableWrapperRef,
  onScroll,
  isCompact,
  teamColor,
  sortConfig,
  onSort,
  { isAverages = false, startsAt = null } = {},
) {
  const getDisplayName = (player) => {
    const firstName = (player.first || '').trim();
    const familyName = (player.last || '').trim();
    if (!isCompact) {
      return [firstName, familyName].filter(Boolean).join(' ');
    }
    const firstInitial = firstName ? `${firstName.charAt(0)}.` : '';
    let compactLast = familyName;
    if (familyName.length > COMPACT_LAST_NAME_MAX) {
      compactLast = `${familyName.slice(0, COMPACT_LAST_NAME_KEEP)}.`;
    }
    return [firstInitial, compactLast].filter(Boolean).join(' ');
  };

  const getCellClassName = (key) => {
    const classes = [];
    if (key === 'player') {
      classes.push('playerNameCol');
    }
    if (HIGHLIGHT_COLUMNS.has(key)) {
      classes.push('highlight-col');
    }
    if (isAverages && ['games', 'min'].includes(key)) {
      classes.push('isTight');
    }
    return classes.join(' ');
  };

  const normalizeMinutes = (value) => {
    if (!value) {
      return '00:00';
    }
    const raw = String(value).trim();
    if (raw.startsWith('PT') && raw.endsWith('S')) {
      const stripped = raw.slice(2, -1);
      if (stripped.includes('M')) {
        const [mins, secs] = stripped.split('M');
        const seconds = secs ? Math.floor(Number.parseFloat(secs)) : 0;
        return `${String(mins).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      const seconds = Math.floor(Number.parseFloat(stripped));
      return `00:${String(seconds).padStart(2, '0')}`;
    }
    return raw;
  };

  const minutesToSeconds = (value) => {
    const [mins, secs] = normalizeMinutes(value).split(':');
    return (Number(mins) || 0) * 60 + (Number(secs) || 0);
  };

  // Phones show whole minutes ("43"), and "<1" for under half a minute.
  const formatCompactMinutes = (seconds) =>
    seconds < 30 ? '<1' : String(Math.round(seconds / 60));

  const formatPercentage = (made, attempted) => {
    if (!attempted) {
      return isAverages ? '–' : '0.0';
    }
    if (made === attempted) {
      return 100;
    }
    return (Math.round((made / attempted) * 100 * 10) / 10).toFixed(1);
  };

  const formatCount = (value) => (isAverages ? value.toFixed(1) : value);

  if (!team) return '';

  const baseOrder = isCompact ? COMPACT_COLUMN_ORDER : DEFAULT_COLUMN_ORDER;
  const columnOrder = isAverages ? withGames(baseOrder, isCompact) : baseOrder;
  const columnLabels = isCompact ? COMPACT_COLUMN_LABELS : COLUMN_LABELS;

  const getSortName = (player) => {
    const last = (player?.last || '').trim();
    const first = (player?.first || '').trim();
    return `${last}, ${first}`.trim().toLowerCase();
  };

  const getSortData = (item, key) => {
    const stats = item.stats || {};
    const getStat = (statKey) => Number(stats[statKey] ?? 0);
    switch (key) {
      case 'player':
        return { type: 'string', primary: getSortName(item.player) };
      case 'min':
        return { type: 'number', primary: item.seconds };
      case 'fgm-a':
        return { type: 'number', primary: getStat('fgm'), secondary: getStat('fga') };
      case 'fg%':
        return { type: 'number', primary: getStat('fga') ? getStat('fgm') / getStat('fga') : 0 };
      case '3pm-a':
        return { type: 'number', primary: getStat('tpm'), secondary: getStat('tpa') };
      case '3p%':
        return { type: 'number', primary: getStat('tpa') ? getStat('tpm') / getStat('tpa') : 0 };
      case 'ftm-a':
        return { type: 'number', primary: getStat('ftm'), secondary: getStat('fta') };
      case 'ft%':
        return { type: 'number', primary: getStat('fta') ? getStat('ftm') / getStat('fta') : 0 };
      case 'reb':
        return { type: 'number', primary: getStat('oreb') + getStat('dreb') };
      default:
        return { type: 'number', primary: getStat(key) };
    }
  };

  const sortPlayers = (items) => {
    const { key = 'min', direction = 'desc' } = sortConfig || {};
    const directionFactor = direction === 'desc' ? -1 : 1;
    return (items || []).slice().sort((a, b) => {
      const aData = getSortData(a, key);
      const bData = getSortData(b, key);

      if (aData.type === 'string') {
        const compare = (aData.primary || '').localeCompare(bData.primary || '', undefined, {
          sensitivity: 'base',
        });
        if (compare !== 0) return compare * directionFactor;
      } else {
        if (aData.primary !== bData.primary) {
          return (aData.primary - bData.primary) * directionFactor;
        }
        if (Number.isFinite(aData.secondary) && Number.isFinite(bData.secondary)) {
          if (aData.secondary !== bData.secondary) {
            return (aData.secondary - bData.secondary) * directionFactor;
          }
        }
      }

      const fallback = (a.seconds - b.seconds) * directionFactor;
      if (fallback !== 0) return fallback;
      return getSortName(a.player).localeCompare(getSortName(b.player), undefined, {
        sensitivity: 'base',
      });
    });
  };

  const playersWithMinutes = (team.players || [])
    .map((player) => {
      const stats = player?.stats || {};
      const minutes = normalizeMinutes(stats.min);
      return {
        player,
        stats,
        minutes,
        seconds: isAverages ? stats.seconds : minutesToSeconds(minutes),
      };
    })
    .filter((item) => item.seconds > 0);

  const sortedPlayers = sortPlayers(playersWithMinutes);
  const teamTotals = isAverages
    ? team.totals
    : Object.fromEntries(
        TOTALED_STATS.map((key) => [
          key,
          playersWithMinutes.reduce((sum, { stats }) => sum + Number(stats[key] ?? 0), 0),
        ]),
      );

  // The columns that players and the team's totals share.
  const formatStat = (key, stats) => {
    const count = (statKey) => Number(stats[statKey] ?? 0);
    const madeOf = (made, attempted) =>
      `${formatCount(count(made))}-${formatCount(count(attempted))}`;
    switch (key) {
      case 'fgm-a':
        return madeOf('fgm', 'fga');
      case 'fg%':
        return formatPercentage(count('fgm'), count('fga'));
      case '3pm-a':
        return madeOf('tpm', 'tpa');
      case '3p%':
        return formatPercentage(count('tpm'), count('tpa'));
      case 'ftm-a':
        return madeOf('ftm', 'fta');
      case 'ft%':
        return formatPercentage(count('ftm'), count('fta'));
      case 'reb':
        return formatCount(count('oreb') + count('dreb'));
      default:
        return formatCount(count(key));
    }
  };

  let playerRows = sortedPlayers.map((item, i) => {
    const p = item.player;
    const stats = item.stats;
    const rowKey = `${team?.abbr || team?.id || 'team'}-${p?.first || ''}-${p?.last || ''}-${i}`;
    const plusMinus = Number(stats.pm ?? 0);
    const getPlayerValue = (key) => {
      switch (key) {
        case 'player': {
          const fullName = [p?.first, p?.last].filter(Boolean).join(' ');
          return (
            <PlayerPageLink id={p?.id} name={fullName}>
              {getDisplayName(p)}
            </PlayerPageLink>
          );
        }
        case 'games':
          return stats.games;
        case 'min':
          if (isAverages) return formatCount(item.seconds / 60);
          return isCompact ? formatCompactMinutes(item.seconds) : item.minutes;
        case 'pm':
          return formatSigned(plusMinus, isAverages ? 1 : 0);
        default:
          return formatStat(key, stats);
      }
    };
    return (
      <div key={rowKey} className={'rowGrid stat ' + (i % 2 === 0 ? 'even' : 'odd')} role="row">
        {columnOrder.map((key) => {
          const plusMinusClass =
            key === 'pm' && plusMinus ? (plusMinus > 0 ? ' isPositive' : ' isNegative') : '';
          return (
            <span
              key={`${rowKey}-${key}`}
              className={getCellClassName(key) + plusMinusClass}
              role={key === 'player' ? 'rowheader' : 'cell'}
            >
              {getPlayerValue(key)}
            </span>
          );
        })}
      </div>
    );
  });
  if (!showMore) {
    playerRows = playerRows.slice(0, 5);
  }

  const getTotal = (key) => {
    if (key === 'player') return 'TEAM';
    return ['games', 'min', 'pm'].includes(key) ? '' : formatStat(key, teamTotals);
  };
  const totalRow = playerRows && (
    <div
      key="team-total-row"
      className={'rowGrid stat ' + (playerRows.length % 2 === 0 ? 'even' : 'odd')}
      role="row"
    >
      {columnOrder.map((key) => (
        <span
          key={`team-${key}`}
          className={getCellClassName(key)}
          role={key === 'player' ? 'rowheader' : 'cell'}
        >
          {getTotal(key)}
        </span>
      ))}
    </div>
  );

  const statHeadings = (
    <div key="stat-headings" className="rowGrid statHeadings" role="row">
      {columnOrder.map((key) => {
        const isActiveSort = sortConfig?.key === key;
        const sortDirection = isActiveSort
          ? sortConfig?.direction === 'desc'
            ? 'descending'
            : 'ascending'
          : 'none';
        const nextDirection =
          isActiveSort && sortConfig?.direction === 'desc' ? 'ascending' : 'descending';

        return (
          <span
            key={`heading-${key}`}
            className={`${getCellClassName(key)} statHeadingCell`}
            role="columnheader"
            aria-sort={sortDirection}
          >
            <button
              type="button"
              className={`statHeadingButton${isActiveSort ? ' isActive' : ''}`}
              onClick={() => onSort?.(key)}
              data-indicator={
                isActiveSort ? (sortConfig?.direction === 'desc' ? '▼' : '▲') : undefined
              }
              aria-label={`${columnLabels[key]}${isActiveSort ? `, sorted ${sortDirection}` : ''}. Sort ${nextDirection}.`}
            >
              {columnLabels[key]}
            </button>
          </span>
        );
      })}
    </div>
  );
  const teamBox = playerRows;
  teamBox && teamBox.unshift(statHeadings);
  teamBox && teamBox.push(totalRow);

  return (
    <div>
      <div className="teamRow">
        <div className="team">
          <span className="teamLabel">
            {teamColor && <i className="teamSwatch" style={{ background: teamColor }} />}
            <TeamPageLink abbr={team?.abbr}>{team?.name}</TeamPageLink>
          </span>
          {showButton && (
            <div className="showMore">
              <IconButton
                aria-label={showMore ? 'Show fewer stats' : 'Show more stats'}
                onClick={() => setShowMore(!showMore)}
              >
                {showMore ? <UnfoldLess /> : <UnfoldMore />}
              </IconButton>
            </div>
          )}
        </div>
      </div>
      <ScrollFrame
        className={isAverages ? 'isAverages' : ''}
        scrollerRef={tableWrapperRef}
        startsAt={startsAt}
        role="table"
        aria-label={`${team?.name || team?.abbr || 'Team'} ${isAverages ? 'season averages' : 'box score'}`}
        aria-colcount={columnOrder.length}
        tabIndex={0}
        onScroll={onScroll}
      >
        {teamBox}
      </ScrollFrame>
    </div>
  );
}
