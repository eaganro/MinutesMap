import { useMemo, useState } from 'react';
import ScrollFrame from '../ScrollFrame/ScrollFrame';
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

function Heading({ column, sort, onSort }) {
  const isSorted = sort?.key === column.key;
  const isAscending = isSorted && sort.direction === 'asc';
  return (
    <th
      scope="col"
      className={column.isText ? 'isText' : undefined}
      aria-sort={isSorted ? (isAscending ? 'ascending' : 'descending') : undefined}
    >
      {column.value ? (
        <button type="button" title={column.title} onClick={() => onSort(column)}>
          {column.label}
          <span className="sortMark" aria-hidden="true">
            {isSorted ? (isAscending ? '▲' : '▼') : ''}
          </span>
        </button>
      ) : (
        <span title={column.title}>{column.label}</span>
      )}
    </th>
  );
}

/**
 * A dense table of stats. Columns are {key, label, title, value(row), render(row),
 * isText, isHighlight, toneOf(row), sortsLowFirst}; `value` makes a column sortable. The
 * first column names the row and stays put while the rest scroll sideways; the headings stay
 * at the top of the screen where the whole table fits. Without `initialSort`, rows keep the
 * order given until a heading is pressed. A page that keeps the order itself gives `sort`,
 * {key, direction}, and `onSort` instead.
 *
 * `groups`, [{label, rows}], in place of `rows` puts them under headings of their own, each
 * sorted and ranked by itself. `cutoffs` are places to draw a line after while rows are in
 * the order given.
 */
export default function DataTable({
  ariaLabel,
  columns,
  rows,
  groups = null,
  getKey,
  initialSort = null,
  sort: givenSort = null,
  onSort = null,
  showRank = false,
  cutoffs = [],
  limit = Infinity,
}) {
  const [ownSort, setOwnSort] = useState(initialSort);
  const sort = givenSort || ownSort;
  const sections = useMemo(() => {
    const column = sort && columns.find(({ key }) => key === sort.key);
    return (groups || [{ label: null, rows }]).map((group) => ({
      ...group,
      rows: sortRows(group.rows, column, sort?.direction),
    }));
  }, [groups, rows, columns, sort]);
  const changeSort = (column) => {
    const first = column.isText || column.sortsLowFirst ? 'asc' : 'desc';
    const other = first === 'asc' ? 'desc' : 'asc';
    const isRepeat = sort?.key === column.key && sort.direction === first;
    (onSort || setOwnSort)({ key: column.key, direction: isRepeat ? other : first });
  };

  return (
    // Focusable, so it can be scrolled with the keyboard.
    <ScrollFrame className="dataTableFrame" tabIndex={0} role="group" aria-label={ariaLabel}>
      <table className={`dataTable${showRank ? ' hasRank' : ''}`} aria-label={ariaLabel}>
        <thead>
          <tr>
            {columns.map((column) => (
              <Heading key={column.key} column={column} sort={sort} onSort={changeSort} />
            ))}
          </tr>
        </thead>
        {sections.map((section) => (
          <tbody key={section.label}>
            {section.label && (
              <tr className="groupRow">
                <th colSpan={columns.length} scope="rowgroup">
                  <span>{section.label}</span>
                </th>
              </tr>
            )}
            {section.rows.slice(0, limit).map((row, index) => (
              <tr
                key={getKey(row)}
                className={!sort && cutoffs.includes(index + 1) ? 'isCutoff' : undefined}
              >
                {columns.map((column, position) => {
                  const content = column.render ? column.render(row) : column.value(row);
                  if (position === 0) {
                    return (
                      <th key={column.key} scope="row">
                        <div className="rowName">
                          {showRank && <span className="rowRank">{index + 1}</span>}
                          {content}
                        </div>
                      </th>
                    );
                  }
                  const classes = [
                    column.isText && 'isText',
                    column.isHighlight && 'isHighlight',
                    sort?.key === column.key && 'isSorted',
                    column.toneOf?.(row),
                  ].filter(Boolean);
                  return (
                    <td key={column.key} className={classes.join(' ') || undefined}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </ScrollFrame>
  );
}
