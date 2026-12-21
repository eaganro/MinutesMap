import { useMemo, useState } from 'react';
import './DataTable.scss';

const compareValues = (a, b) => {
  const isMissing = (value) => value === null || value === undefined || Number.isNaN(value);
  if (isMissing(a) || isMissing(b)) return Number(isMissing(a)) - Number(isMissing(b));
  return typeof a === 'string' ? a.localeCompare(b) : a - b;
};

function sortRows(rows, column, direction) {
  if (!column) return rows;
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const [left, right] = [column.value(a), column.value(b)];
    const result = compareValues(left, right);
    // Rows without a number stay last either way round.
    const hasGap = left == null || right == null;
    return hasGap ? result : sign * result;
  });
}

/**
 * A dense table of stats. Columns are {key, label, title, value(row), render(row),
 * isText, isHighlight, toneOf(row), sortsLowFirst}; `value` makes a column sortable. The
 * first column names the row and stays put while the rest scroll sideways. Without
 * `initialSort`, rows keep the order given until a heading is pressed.
 */
export default function DataTable({
  ariaLabel,
  columns,
  rows,
  getKey,
  initialSort = null,
  isRowActive = null,
  showRank = false,
  limit = Infinity,
}) {
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(
    () =>
      sort
        ? sortRows(
            rows,
            columns.find((column) => column.key === sort.key),
            sort.direction,
          )
        : rows,
    [rows, columns, sort],
  );
  const changeSort = (column) => {
    const first = column.isText || column.sortsLowFirst ? 'asc' : 'desc';
    const other = first === 'asc' ? 'desc' : 'asc';
    setSort((prev) => ({
      key: column.key,
      direction: prev?.key === column.key && prev.direction === first ? other : first,
    }));
  };

  return (
    // Focusable, so it can be scrolled with the keyboard.
    <div className="dataTableScroll" tabIndex={0} role="group" aria-label={ariaLabel}>
      <table className="dataTable" aria-label={ariaLabel}>
        <thead>
          <tr>
            {columns.map((column) => {
              const isSorted = sort?.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={column.isText ? 'isText' : undefined}
                  aria-sort={
                    isSorted ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                >
                  {column.value ? (
                    <button type="button" title={column.title} onClick={() => changeSort(column)}>
                      {column.label}
                      <span className="sortMark" aria-hidden="true">
                        {isSorted ? (sort.direction === 'asc' ? '▲' : '▼') : ''}
                      </span>
                    </button>
                  ) : (
                    <span title={column.title}>{column.label}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((row, index) => (
            <tr key={getKey(row)} className={isRowActive?.(row) ? 'isActive' : undefined}>
              {columns.map((column, position) => {
                const classes = [
                  column.isText && 'isText',
                  column.isHighlight && 'isHighlight',
                  sort?.key === column.key && position > 0 && 'isSorted',
                  column.toneOf?.(row),
                ].filter(Boolean);
                const Cell = position === 0 ? 'th' : 'td';
                return (
                  <Cell
                    key={column.key}
                    scope={position === 0 ? 'row' : undefined}
                    className={classes.join(' ') || undefined}
                  >
                    {position === 0 && showRank ? (
                      <span className="rowRank">{index + 1}</span>
                    ) : null}
                    {column.render ? column.render(row) : column.value(row)}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
