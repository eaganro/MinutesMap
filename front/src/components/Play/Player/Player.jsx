import { useLayoutEffect, useRef, useState } from 'react';
import { buildRowMarkers } from '../../../domain/chart/markers';
import { createTimeScale, buildStints } from '../../../domain/chart/timeline';
import { getActionStatToggleIndex } from '../../../domain/game-data/filterActions';
import { renderRowMarker } from '../../../ui/eventShapes.jsx';

import { fitCompactName, measureCompactName } from './nameFit';
import './Player.scss';

// Space between the name column and the start of the timeline.
const NAME_GAP = 6;

export default function Player({
  actions,
  timeline,
  name,
  width,
  rightMargin = 0,
  heightDivide,
  highlight,
  leftMargin,
  timelineWindow,
  onSelect,
  emphasizedStatIndex = null,
  cursorX = null,
  // Narrower charts: a short label in a narrow name column.
  compactName = false,
  // Below 1 where the chart is dense (see getMarkerScale).
  markerScale = 1,
  label = null,
  // 'focused' or 'dimmed' while a player is highlighted on the chart.
  focus = null,
  focusColor = null,
  selectLabel = null,
  // Set where the name toggles a highlight, for aria-pressed.
  selectPressed = undefined,
}) {
  const playerName = name;
  const nameText = compactName && label ? label : playerName;
  const nameWidth = leftMargin - NAME_GAP;

  // Short names shrink a little to fit, and fade out where they still don't.
  const nameTextRef = useRef(null);
  const [nameFit, setNameFit] = useState(null);
  useLayoutEffect(() => {
    const textElement = nameTextRef.current;
    setNameFit(
      compactName && textElement
        ? fitCompactName({ ...measureCompactName(textElement), maxWidth: nameWidth })
        : null,
    );
  }, [compactName, nameText, nameWidth]);

  const scale = createTimeScale(timelineWindow, width);
  const nonHighlightedDots = [];
  const highlightedDots = [];
  for (const marker of buildRowMarkers(actions, scale)) {
    const { action } = marker;
    const highlighted = highlight.includes(action.actionNumber);
    const className = Number.isInteger(emphasizedStatIndex)
      ? getActionStatToggleIndex(action) === emphasizedStatIndex
        ? 'statHoverMatch'
        : 'statHoverOther'
      : '';
    const dots = highlighted ? highlightedDots : nonHighlightedDots;
    dots.push(
      renderRowMarker(
        marker,
        14,
        highlighted ? 8 : 4 * markerScale,
        `action-${action.actionNumber}`,
        action.actionNumber,
        className,
      ),
    );
  }

  const stints = buildStints(timeline, scale);
  const playTimeLines = stints.map(({ x1, x2 }, i) => (
    <line key={i} x1={x1} y1={14} x2={x2} y2={14} className="playerTimeline" />
  ));

  // While a moment is being inspected, mark who was on the floor then.
  const hasCursor = Number.isFinite(cursorX);
  const isOnCourt =
    hasCursor && stints.some(({ x1, x2 }) => cursorX >= x1 - 0.5 && cursorX <= x2 + 0.5);
  const courtClassName = hasCursor ? (isOnCourt ? ' isOnCourt' : ' isOffCourt') : '';
  const focusClassName = focus === 'focused' ? ' isFocused' : focus === 'dimmed' ? ' isDimmed' : '';
  const nameClassName = [
    'playerName',
    compactName && 'isCompact',
    nameFit?.isClipped && 'isClipped',
    nameFit?.isEmphasisClipped && 'isEmphasisClipped',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={`player${courtClassName}${focusClassName}`}
      style={{
        height: `${275 / heightDivide}px`,
        ...(focus === 'focused' && focusColor ? { '--player-focus-color': focusColor } : null),
      }}
    >
      <div
        className={nameClassName}
        // The name column is the left margin less the gap, and cuts off longer names.
        style={{ width: nameWidth, fontSize: nameFit ? `${nameFit.fontSize}px` : undefined }}
      >
        {typeof onSelect === 'function' ? (
          <button
            type="button"
            className="playerNameButton"
            // Touches go on to the chart, so a drag that starts on a name scrubs like any
            // other; a tap ends in a click, which opens the player.
            onClick={(event) => {
              event.stopPropagation();
              onSelect();
            }}
            aria-label={selectLabel || `Open player detail for ${playerName}`}
            aria-pressed={selectPressed}
          >
            <span ref={nameTextRef}>{nameText}</span>
          </button>
        ) : (
          <span ref={nameTextRef}>{nameText}</span>
        )}
      </div>
      <svg
        width={width + rightMargin}
        height="28"
        className="line"
        style={{ left: leftMargin }}
        aria-hidden="true"
      >
        {playTimeLines}
        {nonHighlightedDots}
        {highlightedDots}
      </svg>
    </div>
  );
}
