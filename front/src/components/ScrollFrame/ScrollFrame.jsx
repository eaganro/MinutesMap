import { useLayoutEffect, useRef } from 'react';
import './ScrollFrame.scss';

/**
 * Wraps a table that can be wider than its space, which then scrolls sideways under its
 * first column. Classes on the frame say where it is: isScrolled gives that column an edge,
 * hasMoreRight fades the right side while there is more to see, and isFitting is for a table
 * with nothing to scroll. Classes, not state, so scrolling doesn't re-render the table.
 * `startsAt`, a ref to how far along to start, is for one that takes another's place.
 */
export default function ScrollFrame({
  className = '',
  scrollerRef = null,
  startsAt = null,
  children,
  ...scrollerProps
}) {
  const ownRef = useRef(null);
  const ref = scrollerRef || ownRef;
  useLayoutEffect(() => {
    const scroller = ref.current;
    const frame = scroller.parentElement;
    if (startsAt) scroller.scrollLeft = startsAt.current;
    const update = () => {
      const hidden = scroller.scrollWidth - scroller.clientWidth;
      frame.classList.toggle('isScrolled', scroller.scrollLeft > 0);
      frame.classList.toggle('hasMoreRight', scroller.scrollLeft < hidden - 1);
      frame.classList.toggle('isFitting', hidden <= 0);
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    let observer;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(update);
      // The table can change width in the same space, with other columns or longer names.
      [scroller, scroller.firstElementChild].filter(Boolean).forEach((el) => observer.observe(el));
    }
    return () => {
      scroller.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [ref, startsAt]);

  return (
    <div className={`scrollFrame ${className}`}>
      <div className="scrollFrameContent" ref={ref} {...scrollerProps}>
        {children}
      </div>
    </div>
  );
}
