const CUP_FINAL = 'cup';

/**
 * The season type of a team or player file's row. The NBA Cup final is told by its NBA id:
 * older rows have it as a regular-season game, which the NBA doesn't count it as.
 */
export const getSeasonType = (row) =>
  String(row?.nbaGameId || '').startsWith('006') ? CUP_FINAL : row?.seasonType || null;

/** The NBA Cup final is listed with the regular season but left out of records and stats. */
export const isCupFinal = (game) => game?.seasonType === CUP_FINAL;

export const CUP_FINAL_NOTE = 'NBA Cup final: not part of season records and stats';
