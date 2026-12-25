import { createContext, useContext, useMemo } from 'react';
import {
  getGameTotalSeconds,
  getPeriodDurationSeconds,
  getPeriodStartSeconds,
} from '../../helpers/playTimeline';
import { createTimeScale } from '../../domain/chart/timeline';
import { formatPeriod } from '../../helpers/utils';
import { SectionControls } from '../CardSection/CardSection';
import Choices from '../Controls/Choices';
import { useElementWidth } from '../hooks/ui/useElementWidth';
import { useLocalStorageState } from '../hooks/state/useLocalStorageState';
import { MEDIUM_WIDTH, pickColumns } from './chartFrame';
import './SeasonChart.scss';

export const ROW_HEIGHT = 28;
const TRACK_GAP = 8;
const STAT_CHOICES = [
  { value: 'none', label: 'None' },
  { value: 'main', label: 'Main' },
  { value: 'full', label: 'All' },
];
const LABEL_CHOICES = [
  { value: 'short', label: 'Short', name: 'Short labels' },
  { value: 'full', label: 'Full', name: 'Full labels' },
];
const isOneOf = (choices) => ({
  validate: (value) => choices.some((choice) => choice.value === value),
});
const STATS_OPTIONS = isOneOf(STAT_CHOICES);
const LABELS_OPTIONS = isOneOf(LABEL_CHOICES);
// Label widths are for wide charts; the type of narrow ones is this much smaller.
const NARROW_LABEL_SCALE = 0.9;

const ChartContext = createContext(null);
export const useSeasonChart = () => useContext(ChartContext);

/** A stat's heading, which sorts by it where its column is `isSortable`. */
function StatHeading({ column, isSorted, onSort }) {
  return (
    <div
      className="scCell"
      role="columnheader"
      title={column.title}
      aria-sort={isSorted ? 'descending' : undefined}
    >
      {column.isSortable ? (
        <button type="button" onClick={() => onSort(column.key)}>
          {column.label}
          {isSorted && <span aria-hidden="true">▼</span>}
        </button>
      ) : (
        column.label
      )}
    </div>
  );
}

/**
 * A chart of rows on one game clock, with a label before each and stats after: a player's
 * games, a team's rotation, or a night's best lines. Rows read the scale and columns
 * from context. Labels are full on wide charts and short on narrow ones; `hasLabelChoice`
 * lets the reader pick, separately for each. Its controls, after any given as `controls`, go
 * in the heading row of the CardSection it is in. Rows that can be put in another order are
 * the caller's to sort: `sortedBy` is the column they are in order of, most first.
 */
export default function ChartFrame({
  ariaLabel,
  labelHeader,
  labelWidth = 178,
  shortLabelWidth = 80,
  hasLabelChoice = false,
  columns,
  periodCount = 4,
  controls = null,
  sortedBy = null,
  onSort = null,
  children,
}) {
  const [frameRef, width] = useElementWidth();
  const [statMode, setStatMode] = useLocalStorageState('seasonStats', 'main', STATS_OPTIONS);
  const [wideLabels, setWideLabels] = useLocalStorageState('seasonLabels', 'full', LABELS_OPTIONS);
  const [narrowLabels, setNarrowLabels] = useLocalStorageState(
    'seasonLabelsNarrow',
    'short',
    LABELS_OPTIONS,
  );
  const isNarrow = width < MEDIUM_WIDTH;
  const [labels, setLabels] = isNarrow
    ? [narrowLabels, setNarrowLabels]
    : [wideLabels, setWideLabels];
  const isShort = hasLabelChoice ? labels === 'short' : isNarrow;
  const columnWidth = isNarrow ? 30 : 42;
  const totalSeconds = getGameTotalSeconds(periodCount);

  const chart = useMemo(() => {
    const shownColumns = pickColumns(columns, width, statMode);
    const labelColumn = Math.round(
      (isShort ? shortLabelWidth : labelWidth) * (isNarrow ? NARROW_LABEL_SCALE : 1),
    );
    const trackWidth = Math.max(
      0,
      width - labelColumn - TRACK_GAP * 2 - shownColumns.length * columnWidth,
    );
    return {
      columns: shownColumns,
      isShort,
      isNarrow,
      totalSeconds,
      trackWidth,
      scale: createTimeScale({ startSeconds: 0, durationSeconds: totalSeconds }, trackWidth),
      rowStyle: {
        // Not repeat(): with no stats it would be repeat(0, …), which drops the whole rule.
        gridTemplateColumns: [labelColumn, trackWidth, ...shownColumns.map(() => columnWidth)]
          .map((columnPx) => `${columnPx}px`)
          .join(' '),
      },
      gridLeft: labelColumn + TRACK_GAP,
    };
  }, [
    columns,
    width,
    statMode,
    isShort,
    isNarrow,
    shortLabelWidth,
    labelWidth,
    columnWidth,
    totalSeconds,
  ]);
  const periods = Array.from({ length: periodCount }, (_, index) => index + 1);

  return (
    <div className="scFrame" ref={frameRef}>
      <SectionControls>
        {controls}
        {hasLabelChoice && (
          <Choices
            label="Game labels"
            prefix="Labels"
            options={LABEL_CHOICES}
            value={labels}
            onChange={setLabels}
          />
        )}
        <Choices
          label="Stats beside the chart"
          prefix="Stats"
          options={STAT_CHOICES}
          value={statMode}
          onChange={setStatMode}
        />
      </SectionControls>
      {width > 0 && (
        <ChartContext.Provider value={chart}>
          <div
            className={`scChart${isNarrow ? ' isNarrow' : ''}`}
            role="table"
            aria-label={ariaLabel}
          >
            <div className="scGrid" style={{ left: chart.gridLeft }} aria-hidden="true">
              {periods.map((period) => (
                <i
                  key={period}
                  style={{ left: chart.scale.atSeconds(getPeriodStartSeconds(period)) }}
                />
              ))}
              <i style={{ left: chart.trackWidth }} />
            </div>
            <div className="scRow scHeader" role="row" style={chart.rowStyle}>
              <div className="scLabel" role="columnheader">
                {labelHeader}
              </div>
              <div className="scTrack" role="columnheader" aria-label="Game clock">
                {periods.map((period) => (
                  <span
                    key={period}
                    className="scPeriod"
                    style={{
                      left: chart.scale.atSeconds(
                        getPeriodStartSeconds(period) + getPeriodDurationSeconds(period) / 2,
                      ),
                    }}
                  >
                    {formatPeriod(period)}
                  </span>
                ))}
              </div>
              {chart.columns.map((column) => (
                <StatHeading
                  key={column.key}
                  column={column}
                  isSorted={column.key === sortedBy}
                  onSort={onSort}
                />
              ))}
            </div>
            {children}
          </div>
        </ChartContext.Provider>
      )}
    </div>
  );
}

/** A row's stats, from `values` keyed like the columns. */
export function StatCells({ values }) {
  const { columns } = useSeasonChart();
  return columns.map((column) => {
    const value = values?.[column.key];
    const tone = column.toneOf?.(values);
    return (
      <div
        key={column.key}
        role="cell"
        className={`scCell${column.highlight ? ' isHighlight' : ''}${tone ? ` ${tone}` : ''}`}
      >
        {value ?? ''}
      </div>
    );
  });
}
