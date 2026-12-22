import { useCallback, useRef, useState } from 'react';

function getContentWidth(element) {
  const style = window.getComputedStyle(element);
  const edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'];
  return edges.reduce(
    (width, edge) => width - (parseFloat(style[edge]) || 0),
    element.getBoundingClientRect().width,
  );
}

/**
 * Tracks an element's content width, for layouts that need to know their container's. It is
 * known before the element is first drawn, and follows the ref if it moves to another one.
 *
 * @returns {[(element: Element | null) => void, number]} [ref to attach, current width]
 */
export function useElementWidth() {
  const observerRef = useRef(null);
  const [width, setWidth] = useState(0);

  const ref = useCallback((element) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!element) return;
    setWidth(Math.max(0, getContentWidth(element)));
    observerRef.current = new ResizeObserver((entries) => {
      setWidth(entries[0].contentRect.width);
    });
    observerRef.current.observe(element);
  }, []);

  return [ref, width];
}
