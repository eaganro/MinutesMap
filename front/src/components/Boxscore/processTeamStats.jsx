import UnfoldMore from '@mui/icons-material/esm/UnfoldMore';
import UnfoldLess from '@mui/icons-material/esm/UnfoldLess';
import IconButton from '@mui/material/IconButton';
import TeamPageLink from '../TeamPageLink/TeamPageLink';
import { getPlayerPageUrl } from '../../helpers/teamPages';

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
      return '0.0';
    }
    if (made === attempted) {
      return 100;
    }
    return (Math.round((made / attempted) * 100 * 10) / 10).toFixed(1);
  };

  if (!team) return '';
  const teamTotals = {
    fgm: 0,
    fga: 0,
    tpm: 0,
    tpa: 0,
    ftm: 0,
    fta: 0,
    oreb: 0,
    dreb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    to: 0,
    pf: 0,
    pts: 0,
    pm: 0,
  };

  const columnOrder = isCompact ? COMPACT_COLUMN_ORDER : DEFAULT_COLUMN_ORDER;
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
        seconds: minutesToSeconds(minutes),
      };
    })
    .filter((item) => item.seconds > 0);

  const sortedPlayers = sortPlayers(playersWithMinutes);

  let playerRows = sortedPlayers.map((item, i) => {
    const p = item.player;
    const stats = item.stats;
    const rowKey = `${team?.abbr || team?.id || 'team'}-${p?.first || ''}-${p?.last || ''}-${i}`;
    const getStat = (key) => Number(stats[key] ?? 0);
    teamTotals.fgm += getStat('fgm');
    teamTotals.fga += getStat('fga');
    teamTotals.tpm += getStat('tpm');
    teamTotals.tpa += getStat('tpa');
    teamTotals.ftm += getStat('ftm');
    teamTotals.fta += getStat('fta');
    teamTotals.oreb += getStat('oreb');
    teamTotals.dreb += getStat('dreb');
    teamTotals.ast += getStat('ast');
    teamTotals.stl += getStat('stl');
    teamTotals.blk += getStat('blk');
    teamTotals.to += getStat('to');
    teamTotals.pf += getStat('pf');
    teamTotals.pts += getStat('pts');
    teamTotals.pm += getStat('pm');
    const minutes = item.minutes;
    const getPlayerValue = (key) => {
      switch (key) {
        case 'player': {
          const href = getPlayerPageUrl(p?.id, [p?.first, p?.last].filter(Boolean).join(' '));
          const displayName = getDisplayName(p);
          return href ? (
            <a className="teamPageLink" href={href}>
              {displayName}
            </a>
          ) : (
            displayName
          );
        }
        case 'min':
          return isCompact ? formatCompactMinutes(item.seconds) : minutes;
        case 'pts':
          return getStat('pts');
        case 'fgm-a':
          return `${getStat('fgm')}-${getStat('fga')}`;
        case 'fg%':
          return formatPercentage(getStat('fgm'), getStat('fga'));
        case '3pm-a':
          return `${getStat('tpm')}-${getStat('tpa')}`;
        case '3p%':
          return formatPercentage(getStat('tpm'), getStat('tpa'));
        case 'ftm-a':
          return `${getStat('ftm')}-${getStat('fta')}`;
        case 'ft%':
          return formatPercentage(getStat('ftm'), getStat('fta'));
        case 'reb':
          return getStat('oreb') + getStat('dreb');
        case 'oreb':
          return getStat('oreb');
        case 'dreb':
          return getStat('dreb');
        case 'ast':
          return getStat('ast');
        case 'stl':
          return getStat('stl');
        case 'blk':
          return getStat('blk');
        case 'to':
          return getStat('to');
        case 'pf':
          return getStat('pf');
        case 'pm':
          return `${getStat('pm') > 0 ? '+' : ''}${getStat('pm')}`;
        default:
          return '';
      }
    };
    return (
      <div key={rowKey} className={'rowGrid stat ' + (i % 2 === 0 ? 'even' : 'odd')} role="row">
        {columnOrder.map((key) => {
          const plusMinus = getStat('pm');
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

  const fg = formatPercentage(teamTotals.fgm, teamTotals.fga);
  const pt3 = formatPercentage(teamTotals.tpm, teamTotals.tpa);
  const ft = formatPercentage(teamTotals.ftm, teamTotals.fta);
  const totalRow = playerRows && (
    <div
      key="team-total-row"
      className={'rowGrid stat ' + (playerRows.length % 2 === 0 ? 'even' : 'odd')}
      role="row"
    >
      {columnOrder.map((key) => {
        let value = '';
        switch (key) {
          case 'player':
            value = 'TEAM';
            break;
          case 'pts':
            value = teamTotals.pts;
            break;
          case 'fgm-a':
            value = `${teamTotals.fgm}-${teamTotals.fga}`;
            break;
          case 'fg%':
            value = fg;
            break;
          case '3pm-a':
            value = `${teamTotals.tpm}-${teamTotals.tpa}`;
            break;
          case '3p%':
            value = pt3;
            break;
          case 'ftm-a':
            value = `${teamTotals.ftm}-${teamTotals.fta}`;
            break;
          case 'ft%':
            value = ft;
            break;
          case 'reb':
            value = teamTotals.oreb + teamTotals.dreb;
            break;
          case 'oreb':
            value = teamTotals.oreb;
            break;
          case 'dreb':
            value = teamTotals.dreb;
            break;
          case 'ast':
            value = teamTotals.ast;
            break;
          case 'stl':
            value = teamTotals.stl;
            break;
          case 'blk':
            value = teamTotals.blk;
            break;
          case 'to':
            value = teamTotals.to;
            break;
          case 'pf':
            value = teamTotals.pf;
            break;
          default:
            value = '';
            break;
        }
        return (
          <span
            key={`team-${key}`}
            className={getCellClassName(key)}
            role={key === 'player' ? 'rowheader' : 'cell'}
          >
            {value}
          </span>
        );
      })}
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
      {/* Boxscore marks this frame isScrolled / hasMoreRight as the table scrolls. */}
      <div className="tableFrame">
        <div
          ref={tableWrapperRef}
          className="tableWrapper"
          role="table"
          aria-label={`${team?.name || team?.abbr || 'Team'} box score`}
          aria-colcount={columnOrder.length}
          tabIndex={0}
          onScroll={onScroll}
        >
          {teamBox}
        </div>
      </div>
    </div>
  );
}
