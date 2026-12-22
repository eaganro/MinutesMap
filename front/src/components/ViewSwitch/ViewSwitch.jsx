import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { applyPendingScroll, useMoveCount } from '../../routing/router';
import './ViewSwitch.scss';

// Past this, the next view shows what it has so far.
const MAX_HOLD_MS = 2500;
const LOADING_KEY = '\0loading';

const HoldContext = createContext(null);
// Whether the view this is in is on screen to stay: not waiting, and not on its way out.
const ShownContext = createContext(true);

/** Keeps the view this is in from replacing the one before it while `isPending`. */
export function useHoldView(isPending) {
  const hold = useContext(HoldContext);
  useLayoutEffect(() => (isPending && hold ? hold() : undefined), [isPending, hold]);
}

export function HoldView({ isPending = true }) {
  useHoldView(isPending);
  return null;
}

/**
 * For a move that keeps the same view, such as from one game to another: scrolls to where
 * the page belongs once `isReady`.
 */
export function ScrollWhenReady({ isReady }) {
  const isShown = useContext(ShownContext);
  const moveCount = useMoveCount();
  useLayoutEffect(() => {
    if (isShown && isReady) applyPendingScroll();
  }, [isShown, isReady, moveCount]);
  return null;
}

function Slot({ className, isShown, onReady, children }) {
  const isParentShown = useContext(ShownContext);
  // A view inside another's holds that one too.
  const holdParent = useContext(HoldContext);
  const countRef = useRef(0);
  const onReadyRef = useRef(onReady);
  useLayoutEffect(() => {
    onReadyRef.current = onReady;
    // A view given up on lets go of its holds as it unmounts; that doesn't make it ready.
    return () => {
      onReadyRef.current = null;
    };
  });
  // After the commit, as data that arrives often sets off the next load in the same one.
  const check = useCallback(() => {
    queueMicrotask(() => {
      if (countRef.current === 0) onReadyRef.current?.();
    });
  }, []);
  const hold = useCallback(() => {
    countRef.current += 1;
    const releaseParent = holdParent?.();
    return () => {
      countRef.current -= 1;
      releaseParent?.();
      check();
    };
  }, [holdParent, check]);
  useLayoutEffect(check, [check]);

  return (
    <HoldContext.Provider value={hold}>
      <ShownContext.Provider value={isShown && isParentShown}>
        <div className={className}>{children}</div>
      </ShownContext.Provider>
    </HoldContext.Provider>
  );
}

/**
 * Shows one view at a time. When `viewKey` changes, the view on screen stays as it was
 * while the next one loads out of sight, and they swap in one step once nothing in the
 * next one holds it (see useHoldView, and useAsyncData, which does so while it loads).
 * `loading`, if given, stands in for the first view until it is ready. With `isPage`, a
 * swap also scrolls to where the new page belongs.
 */
export default function ViewSwitch({ viewKey, loading = null, isPage = false, children }) {
  const isParentShown = useContext(ShownContext);
  const [shownKey, setShownKey] = useState(loading ? LOADING_KEY : viewKey);
  const shownRef = useRef(loading);
  const isSwitching = shownKey !== viewKey;
  // The same element again, so that React leaves the outgoing view as it is.
  if (!isSwitching) shownRef.current = children;

  useEffect(() => {
    if (!isSwitching) return undefined;
    const timer = setTimeout(() => setShownKey(viewKey), MAX_HOLD_MS);
    return () => clearTimeout(timer);
  }, [isSwitching, viewKey]);

  // A page opened directly (a reload, say) has a place to return to as well.
  const [isFirstReady, setIsFirstReady] = useState(false);
  const canScroll = isPage && isParentShown && isFirstReady && !isSwitching;
  useLayoutEffect(() => {
    if (canScroll) applyPendingScroll();
  }, [canScroll, shownKey]);

  const handleReady = () => {
    setShownKey(viewKey);
    setIsFirstReady(true);
  };

  return (
    <>
      {isSwitching && (
        <Slot key={shownKey} className={`viewSlot${shownKey === LOADING_KEY ? '' : ' isOutgoing'}`}>
          {shownRef.current}
        </Slot>
      )}
      <Slot
        key={viewKey}
        isShown={!isSwitching}
        className={`viewSlot${isSwitching ? ' isIncoming' : ''}`}
        onReady={handleReady}
      >
        {children}
      </Slot>
    </>
  );
}
