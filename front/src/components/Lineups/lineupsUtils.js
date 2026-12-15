// Name formatting constraints for compact lineup pills.
const COMPACT_LAST_NAME_MAX = 12;
const COMPACT_LAST_NAME_KEEP = 10;
const DISPLAY_NAME_MAX = 14;

// Known suffixes/particles to preserve readable last-name parsing.
const SUFFIXES = new Set(['Jr.', 'Sr.', 'II', 'III', 'IV', 'V']);
const LAST_NAME_PARTICLES = new Set([
  'da',
  'de',
  'del',
  'della',
  'di',
  'du',
  'la',
  'le',
  'van',
  'von',
  'ten',
  'ter',
  'st.',
  'saint',
]);

export const DEFAULT_VISIBLE_COUNT = 5;
export const MAX_SELECTED_PLAYERS = 5;
export const SORT_LABELS = {
  minutes: 'MIN',
  plusMinus: '+/-',
  perMinute: '±/MIN',
};

// Convert seconds into M:SS for lineup minutes display.
export const formatSeconds = (seconds) => {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

// Normalize plus/minus values with explicit positive sign.
export const formatPlusMinus = (value) => {
  if (!Number.isFinite(value) || value === 0) return '0';
  return value > 0 ? `+${value}` : `${value}`;
};

// Use elapsed seconds before rounding for display, including fractional stints.
export const plusMinusPerMinute = (stats) =>
  stats?.seconds > 0 ? (stats.plusMinus * 60) / stats.seconds : null;

// Build a sorted unique player list from lineup rows.
export const buildPlayerOptions = (lineups) => {
  const players = new Set();
  (lineups || []).forEach((lineup) => {
    (lineup?.players || []).forEach((player) => {
      if (player) players.add(player);
    });
  });
  return Array.from(players).sort((a, b) => a.localeCompare(b));
};

// Filter to 5-man lineups containing every selected player.
export const filterLineupsByPlayers = (lineups, selectedPlayers) => {
  const selected = selectedPlayers || [];
  if (!selected.length) return lineups || [];
  return (lineups || []).filter((lineup) => {
    const players = lineup?.players || [];
    if (players.length !== 5) return false;
    return selected.every((player) => players.includes(player));
  });
};

// Order the exact combinations by group size, then by selection order.
// For four or five picks, pool every lineup missing at least one pick.
export const buildOnOffRows = (lineups, selected) => {
  if (!selected.length) return [];
  const groups = [selected];
  if (selected.length === 3) {
    const [a, b, c] = selected;
    groups.push([a, b], [a, c], [b, c]);
  }
  if (selected.length === 2 || selected.length === 3) {
    groups.push(...selected.map((player) => [player]));
  }
  groups.push([]);

  // Groups are most specific first, so each five-man lineup counts exactly once.
  const rows = groups.map((on) => ({ on, stats: null }));
  for (const lineup of lineups || []) {
    if (lineup?.players?.length !== 5) continue;
    const row = rows.find(({ on }) => on.every((player) => lineup.players.includes(player)));
    // Even a zero-second lineup can score between substitutions at the same clock.
    row.stats ??= { seconds: 0, plusMinus: 0 };
    row.stats.seconds += lineup.seconds;
    row.stats.plusMinus += lineup.plusMinus;
  }
  return selected.length === 3 ? rows.filter((row) => row.stats) : rows;
};

// Split a full name into parts used for compact display disambiguation.
const parseNameParts = (rawName) => {
  const cleaned = String(rawName || '').trim();
  if (!cleaned) {
    return { cleaned: '', first: '', last: '', baseLast: '' };
  }
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) {
    return { cleaned, first: '', last: parts[0], baseLast: parts[0] };
  }
  const first = parts[0];
  const lastToken = parts[parts.length - 1];
  const hasSuffix = SUFFIXES.has(lastToken) && parts.length >= 3;
  const lastIndex = hasSuffix ? parts.length - 2 : parts.length - 1;
  let baseLast = parts[lastIndex];
  let startIndex = lastIndex;
  while (startIndex - 1 > 0) {
    const candidate = parts[startIndex - 1];
    if (!candidate) break;
    if (!LAST_NAME_PARTICLES.has(candidate.toLowerCase())) break;
    startIndex -= 1;
  }
  if (startIndex < lastIndex) {
    baseLast = parts.slice(startIndex, lastIndex + 1).join(' ');
  }
  const last = hasSuffix ? `${baseLast} ${lastToken}` : baseLast;
  return { cleaned, first, last, baseLast };
};

// Cap the rendered player name length while keeping a trailing period.
const clampDisplay = (value) => {
  if (value.length <= DISPLAY_NAME_MAX) return value;
  const clipped = value.slice(0, DISPLAY_NAME_MAX - 1).replace(/\.+$/, '');
  return `${clipped}.`;
};

const buildCompactLast = (parts) => {
  if (!parts?.last) return '';
  if (parts.last.length <= COMPACT_LAST_NAME_MAX) return parts.last;
  return `${parts.last.slice(0, COMPACT_LAST_NAME_KEEP)}.`;
};

const buildUniqueFirstPrefix = (partsList, firstName) => {
  const first = String(firstName || '').trim();
  if (!first) return '';

  const normalizedFirst = first.toLowerCase();
  const normalizedNames = (partsList || [])
    .map((entry) =>
      String(entry?.first || '')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);

  const uniqueNames = new Set(normalizedNames);
  if (uniqueNames.size <= 1) return first.length === 1 ? `${first}.` : first;

  for (let length = 1; length <= first.length; length += 1) {
    const prefix = normalizedFirst.slice(0, length);
    const collisions = normalizedNames.filter((candidate) => candidate.startsWith(prefix));
    if (collisions.length <= 1) {
      const token = first.slice(0, length);
      return length >= first.length ? token : `${token}.`;
    }
  }

  return first;
};

export const buildPlayerDisplayNames = (lineups) => {
  const uniquePlayers = new Set();
  (lineups || []).forEach((lineup) => {
    (lineup?.players || []).forEach((player) => {
      if (player) uniquePlayers.add(player);
    });
  });

  const partsByPlayer = new Map();
  const playersByLast = new Map();

  uniquePlayers.forEach((player) => {
    const parts = parseNameParts(player);
    partsByPlayer.set(player, parts);
    if (!parts?.baseLast) return;
    if (!playersByLast.has(parts.baseLast)) {
      playersByLast.set(parts.baseLast, []);
    }
    playersByLast.get(parts.baseLast).push(player);
  });

  const displayNames = new Map();
  uniquePlayers.forEach((player) => {
    const parts = partsByPlayer.get(player);
    if (!parts?.cleaned || !parts?.last) {
      displayNames.set(player, player);
      return;
    }

    const sameLastPlayers = playersByLast.get(parts.baseLast) || [];
    const compactLast = buildCompactLast(parts);

    if (sameLastPlayers.length <= 1 || !parts.first) {
      displayNames.set(player, clampDisplay(compactLast || parts.cleaned));
      return;
    }

    const sameLastParts = sameLastPlayers.map((name) => partsByPlayer.get(name));
    const firstPrefix = buildUniqueFirstPrefix(sameLastParts, parts.first);
    const display = [firstPrefix, compactLast].filter(Boolean).join(' ');
    displayNames.set(player, clampDisplay(display || parts.cleaned));
  });

  return displayNames;
};

// Render a compact player label, adding first initial when last names collide.
export const formatPlayerName = (rawName, lastNameCounts, playerDisplayNames) => {
  if (playerDisplayNames?.has(rawName)) {
    return clampDisplay(playerDisplayNames.get(rawName));
  }
  const parts = parseNameParts(rawName);
  if (!parts.cleaned) return '';
  if (!parts.baseLast || !parts.last) return parts.cleaned;

  const count = lastNameCounts?.get(parts.baseLast) || 0;
  const needsInitial = count > 1 && parts.first;
  const firstInitial = needsInitial ? `${parts.first.charAt(0)}.` : '';
  const compactLast = buildCompactLast(parts);

  const display = [firstInitial, compactLast].filter(Boolean).join(' ');
  return clampDisplay(display);
};

// Count base last names to know when disambiguating initials are needed.
export const buildLastNameCounts = (lineups) => {
  const uniquePlayers = new Set();
  (lineups || []).forEach((lineup) => {
    (lineup?.players || []).forEach((player) => {
      if (player) uniquePlayers.add(player);
    });
  });

  const counts = new Map();
  uniquePlayers.forEach((player) => {
    const parts = parseNameParts(player);
    if (!parts.baseLast) return;
    counts.set(parts.baseLast, (counts.get(parts.baseLast) || 0) + 1);
  });
  return counts;
};

const sortValue = (stats, key) => {
  if (key === 'perMinute') return plusMinusPerMinute(stats);
  return key === 'minutes' ? stats?.seconds : stats?.plusMinus;
};

// Comparison rows wrap their totals in stats. Keep missing values last in either direction.
export const sortLineups = (lineups, sortConfig, getStats = (row) => row) => {
  const sorted = (lineups || []).slice();
  if (!sortConfig) return sorted;
  const { key, direction } = sortConfig;
  const directionFactor = direction === 'desc' ? -1 : 1;
  const tieBreaker = key === 'minutes' ? 'plusMinus' : 'seconds';
  return sorted.sort((left, right) => {
    const a = getStats(left);
    const b = getStats(right);
    const primaryA = sortValue(a, key);
    const primaryB = sortValue(b, key);
    if (primaryA == null) return primaryB == null ? 0 : 1;
    if (primaryB == null) return -1;
    return (primaryA - primaryB || a[tieBreaker] - b[tieBreaker]) * directionFactor;
  });
};

// A third click clears the explicit sort and restores the table's default order.
export const getNextSortConfig = (previousConfig, nextKey) => {
  if (previousConfig?.key !== nextKey) return { key: nextKey, direction: 'desc' };
  if (previousConfig.direction === 'desc') return { key: nextKey, direction: 'asc' };
  return null;
};
