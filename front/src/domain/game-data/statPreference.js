import { isBooleanArrayPreference } from '../../components/hooks/state/storage';

export const STAT_ON_STORAGE_KEY = 'statOn';
// New visitors start with makes and misses (shooting) on; everything else is a tap away.
export const DEFAULT_STAT_ON = [true, true, false, false, false, false, false, false];
export const STAT_PREFERENCE_OPTIONS = {
  validate: isBooleanArrayPreference(DEFAULT_STAT_ON.length),
};
