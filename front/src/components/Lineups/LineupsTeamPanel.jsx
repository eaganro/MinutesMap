import { useState } from 'react';
import {
  DEFAULT_VISIBLE_COUNT,
  MAX_SELECTED_PLAYERS,
  SORT_LABELS,
  buildOnOffRows,
  formatPlayerName,
  formatPlusMinus,
  formatSeconds,
  getNextSortConfig,
  plusMinusPerMinute,
  sortLineups,
} from './lineupsUtils';

const SORT_NAMES = {
  minutes: 'Minutes',
  plusMinus: 'Plus/minus',
  perMinute: 'Plus/minus per minute',
};

function StatHeaders({ sortConfig, onSortChange, inTable = false }) {
  return Object.entries(SORT_LABELS).map(([key, label]) => {
    const active = sortConfig?.key === key;
    const order = sortConfig?.direction === 'desc' ? 'descending' : 'ascending';
    const button = (
      <button
        key={key}
        type="button"
        className={`lineupsSortButton${active ? ' isActive' : ''}`}
        onClick={() => onSortChange((prev) => getNextSortConfig(prev, key))}
        aria-label={`${SORT_NAMES[key]}${active && !inTable ? ', sorted ' + order : ''}`}
        title={SORT_NAMES[key]}
      >
        {label}
        {active && (
          <span className="lineupsSortIndicator" aria-hidden="true">
            {sortConfig.direction === 'desc' ? '▼' : '▲'}
          </span>
        )}
      </button>
    );
    return inTable ? (
      <th key={key} scope="col" aria-sort={active ? order : undefined}>
        {button}
      </th>
    ) : (
      button
    );
  });
}

function PlusMinus({ stats, perMinute = false }) {
  const value = perMinute ? plusMinusPerMinute(stats) : stats?.plusMinus;
  const tone = value > 0 ? ' isPositive' : value < 0 ? ' isNegative' : '';
  let text = '—';
  if (value != null) {
    text = perMinute ? `${value > 0 ? '+' : ''}${value.toFixed(2)}` : formatPlusMinus(value);
  }
  return <span className={`lineupsStat lineupsPlusMinus${tone}`}>{text}</span>;
}

function OnOffComparison({ teamLabel, lineups, players, displayNames, onRemove }) {
  const [sortConfig, setSortConfig] = useState(null);
  const splits = buildOnOffRows(lineups, players);
  const rows = sortLineups(splits, sortConfig, (row) => row.stats);
  const display = (name) => displayNames.get(name) || name;
  const selection = (
    <span className="lineupsSelection">
      {players.map((name, index) => (
        <span key={name}>
          {index > 0 && '+ '}
          <button
            type="button"
            className="lineupsPill isSelected"
            title={name}
            aria-label={name}
            aria-pressed="true"
            onClick={() => onRemove(name)}
          >
            {display(name)}
          </button>
        </span>
      ))}
      {players.length === 1 && ' on'}
    </span>
  );

  const labelFor = (on) => {
    if (on.length === players.length) return selection;
    if (players.length === 1) return `${display(players[0])} off`;
    if (players.length >= 4) return 'All other lineups';
    if (!on.length) return players.length === 2 ? 'Neither' : 'None of the three';
    return `${on.map(display).join(' + ')} only`;
  };

  return (
    <table className="lineupsComparison" aria-label={`${teamLabel} on/off comparison`}>
      {/* Keep all three picks removable even when they never shared the court. */}
      {players.length === 3 && splits[0]?.on.length !== 3 && <caption>{selection}</caption>}
      <thead>
        <tr>
          <th scope="col">On / off</th>
          <StatHeaders sortConfig={sortConfig} onSortChange={setSortConfig} inTable />
        </tr>
      </thead>
      <tbody>
        {rows.map(({ on, stats }) => (
          <tr
            key={on.join('|')}
            className={on.length === players.length ? 'isTogether' : undefined}
          >
            <th scope="row">{labelFor(on)}</th>
            <td>{stats ? formatSeconds(stats.seconds) : '—'}</td>
            <td>
              <PlusMinus stats={stats} />
            </td>
            <td>
              <PlusMinus stats={stats} perMinute />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function LineupsTeamPanel({
  teamLabel,
  allLineups,
  lineups,
  isExpanded,
  onToggle,
  lastNameCounts,
  teamColor,
  selectedPlayers,
  onSelectionChange,
  playerOptions,
  playerDisplayNames,
  sortConfig,
  onSortChange,
  topSectionRef,
  topSectionMinHeight,
  isCompact = false,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const showFilters = !isCompact || filtersOpen;
  const visible = isExpanded ? lineups : lineups.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasMore = lineups.length > DEFAULT_VISIBLE_COUNT;
  const selectionLimitReached = selectedPlayers.length >= MAX_SELECTED_PLAYERS;
  const selectedPlayersSet = new Set(selectedPlayers);
  const togglePlayerSelection = (player) => {
    const isSelected = selectedPlayersSet.has(player);
    if (!isSelected && selectionLimitReached) return;
    if (isSelected) {
      onSelectionChange(selectedPlayers.filter((name) => name !== player));
      return;
    }
    onSelectionChange([...selectedPlayers, player]);
  };

  return (
    <div className={`lineupsTeamPanel${isCompact ? ' isCompact' : ''}`}>
      <div
        className="lineupsPanelTop"
        ref={topSectionRef}
        style={topSectionMinHeight ? { minHeight: `${topSectionMinHeight}px` } : undefined}
      >
        <div className="lineupsTeamHeader">
          {!isCompact && (
            <span className="lineupsTeamName">
              {teamColor && <i className="teamSwatch" style={{ background: teamColor }} />}
              {teamLabel}
            </span>
          )}
          {lineups.length > 0 && (
            <span className="lineupsCount">
              {lineups.length} {lineups.length === 1 ? 'lineup' : 'lineups'}
            </span>
          )}
          {isCompact && (
            <button
              type="button"
              className={`lineupsFilterToggle${filtersOpen ? ' isOpen' : ''}`}
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
            >
              {selectedPlayers.length
                ? `Filter players (${selectedPlayers.length})`
                : 'Filter players'}
            </button>
          )}
        </div>
        {showFilters && (
          <div className="lineupsFilters">
            <span className="lineupsFilterLabel">
              {isCompact
                ? `Pick up to ${MAX_SELECTED_PLAYERS}`
                : `Filter players (max ${MAX_SELECTED_PLAYERS})`}
            </span>
            <div
              className="lineupsFilterPills"
              role="group"
              aria-label={`${teamLabel} player filters`}
            >
              {playerOptions.map((player) => {
                const isSelected = selectedPlayersSet.has(player);
                const isDisabled = !isSelected && selectionLimitReached;
                return (
                  <button
                    key={`${teamLabel}-${player}`}
                    type="button"
                    className={`lineupsFilterPill${isSelected ? ' isSelected' : ''}${isDisabled ? ' isDisabled' : ''}`}
                    onClick={() => togglePlayerSelection(player)}
                    aria-pressed={isSelected}
                    disabled={isDisabled}
                    title={player}
                  >
                    {player}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="lineupsFilterClear"
              onClick={() => onSelectionChange([])}
              disabled={selectedPlayers.length === 0}
            >
              Clear
            </button>
          </div>
        )}
      </div>
      {selectedPlayers.length > 0 && (
        <OnOffComparison
          key={teamLabel}
          teamLabel={teamLabel}
          lineups={allLineups}
          players={selectedPlayers}
          displayNames={playerDisplayNames}
          onRemove={togglePlayerSelection}
        />
      )}
      {lineups.length === 0 ? (
        <div className="lineupsEmpty">
          {selectedPlayers.length
            ? 'No 5-man lineups match that selection.'
            : 'No lineup data yet.'}
        </div>
      ) : (
        <>
          <div className="lineupsTable">
            <div className="lineupsRow lineupsRowHeader">
              <span>Lineup</span>
              <StatHeaders sortConfig={sortConfig} onSortChange={onSortChange} />
            </div>
            {visible.map((lineup) => (
              <div className="lineupsRow" key={lineup.key}>
                <div className="lineupsPlayers">
                  {lineup.players.length !== 5 && (
                    <span className="lineupsBadge">{lineup.players.length}-man</span>
                  )}
                  <span className="lineupsNames">
                    {[
                      ...lineup.players.filter((player) => selectedPlayersSet.has(player)),
                      ...lineup.players.filter((player) => !selectedPlayersSet.has(player)),
                    ].map((player) => {
                      const isSelected = selectedPlayersSet.has(player);
                      const isDisabled = !isSelected && selectionLimitReached;
                      return (
                        <button
                          type="button"
                          className={`lineupsPill${isSelected ? ' isSelected' : ''}${isDisabled ? ' isDisabled' : ''}`}
                          key={`${lineup.key}-${player}`}
                          onClick={() => togglePlayerSelection(player)}
                          aria-pressed={isSelected}
                          disabled={isDisabled}
                          title={player}
                          aria-label={player}
                        >
                          {formatPlayerName(player, lastNameCounts, playerDisplayNames)}
                        </button>
                      );
                    })}
                  </span>
                </div>
                <span className="lineupsStat">{formatSeconds(lineup.seconds)}</span>
                <PlusMinus stats={lineup} />
                <PlusMinus stats={lineup} perMinute />
              </div>
            ))}
          </div>
          {hasMore && (
            <button type="button" className="lineupsToggle" onClick={onToggle}>
              {isExpanded ? 'Show top lineups' : `Show all (${lineups.length})`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
