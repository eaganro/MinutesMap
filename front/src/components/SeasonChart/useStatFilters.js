import { useCallback, useState } from 'react';
import { useLocalStorageState } from '../hooks/state/useLocalStorageState';
import {
  DEFAULT_STAT_ON,
  STAT_ON_STORAGE_KEY,
  STAT_PREFERENCE_OPTIONS,
} from '../../domain/game-data/statPreference';

/** The play filters, shared with the game page's chart through the same saved choice. */
export function useStatFilters() {
  const [statOn, setStatOn] = useLocalStorageState(
    STAT_ON_STORAGE_KEY,
    DEFAULT_STAT_ON,
    STAT_PREFERENCE_OPTIONS,
  );
  const [emphasizedStat, setEmphasizedStat] = useState(null);
  const changeStatOn = useCallback(
    (index) => setStatOn((prev) => prev.map((isOn, i) => (i === index ? !isOn : isOn))),
    [setStatOn],
  );
  return { statOn, changeStatOn, emphasizedStat, setEmphasizedStat };
}
