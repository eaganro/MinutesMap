/** A tooltip above a row at `x` on its track, kept inside the track's ends. */
export default function ChartTooltip({ x, trackWidth, isPinned = false, children }) {
  const side = x < trackWidth * 0.25 ? 'start' : x > trackWidth * 0.75 ? 'end' : 'middle';
  return (
    <div
      className={`scTooltip is-${side}${isPinned ? ' isPinned' : ''}`}
      style={{ left: x }}
      role={isPinned ? 'dialog' : undefined}
      aria-label={isPinned ? 'Play details' : undefined}
    >
      {children}
    </div>
  );
}
