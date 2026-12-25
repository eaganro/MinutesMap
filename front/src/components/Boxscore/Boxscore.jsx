import CircularProgress from '@mui/material/CircularProgress';
import './Boxscore.scss';
import ViewSwitch, { HoldView } from '../ViewSwitch/ViewSwitch';
import processTeamStats from './processTeamStats';
import Choices from '../Controls/Choices';
import ShowMoreButton from '../Controls/ShowMoreButton';
import { parseGameSlug } from '../../domain/game-selection/status';
import { deriveSeasonLabel } from '../../domain/game-selection/teamSchedule';
import { EARLIEST_SEASON } from '../../domain/season/seasons';
import TeamTabs, { useTeamTab } from '../TeamTabs/TeamTabs';
import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useMinimumLoadingState } from '../hooks/ui/useMinimumLoadingState';
import { useTheme } from '../hooks/ui/useTheme';
import { getMatchupColors } from '../../helpers/teamColors';
import { useStableWhileLoading } from '../hooks/ui/useStableWhileLoading';
import { useTrackFeatureUseOnce } from '../hooks/analytics/useTrackFeatureUseOnce';
import { useMediaQuery } from '../hooks/ui/useMediaQuery';
import { useLocalStorageState } from '../hooks/state/useLocalStorageState';
import { isBooleanPreference } from '../hooks/state/storage';
import { LOADING_TEXT_DELAY_MS, MIN_BLUR_MS } from '../constants/loadingUiTimings';

const SeasonAverages = lazy(() => import('./SeasonAverages'));

const VIEWS = [
  { value: 'game', label: 'This game', shortLabel: 'Game' },
  { value: 'season', label: 'Season averages', shortLabel: 'Season' },
];
const INITIAL_SORT_CONFIG = { key: 'min', direction: 'desc' };
const COLLAPSED_PLAYER_COUNT = 5;
const BOXSCORE_EXPANDED_STORAGE_KEY = 'boxscoreExpanded';
const BOXSCORE_PREFERENCE_OPTIONS = { validate: isBooleanPreference };
// Phones either way up: narrow screens, and touch screens too short to be a tablet
// or laptop (a phone turned sideways).
const TEAM_TABS_QUERY = '(max-width: 640px), (pointer: coarse) and (max-height: 500px)';

export default function Boxscore({ gameId, box, isLoading, statusMessage, preferredTeam = null }) {
  const [showMore, setShowMore] = useLocalStorageState(
    BOXSCORE_EXPANDED_STORAGE_KEY,
    false,
    BOXSCORE_PREFERENCE_OPTIONS,
  );
  const [sortConfig, setSortConfig] = useState(INITIAL_SORT_CONFIG);
  const [showLoadingText, setShowLoadingText] = useState(false);
  const isBlurred = useMinimumLoadingState(isLoading, MIN_BLUR_MS, { skipFirstLoad: true });
  const { isDarkMode } = useTheme();
  const awayTableRef = useRef(null);
  const homeTableRef = useRef(null);
  // Tables of their own: both views are mounted for a moment while one replaces the other.
  const awaySeasonTableRef = useRef(null);
  const homeSeasonTableRef = useRef(null);
  // How far sideways they are scrolled, where the next table starts: the columns are the same.
  const scrollLeftRef = useRef(0);
  const isSyncingScrollRef = useRef(false);
  const syncRafRef = useRef(null);
  const collapseAnchorRef = useRef(null);
  const trackBoxscoreFeatureUse = useTrackFeatureUseOnce('boxscore');
  const hasTeamTabs = useMediaQuery(TEAM_TABS_QUERY);
  const [isCompact, setIsCompact] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 640px)').matches : false,
  );

  useEffect(() => {
    setSortConfig(INITIAL_SORT_CONFIG);
    scrollLeftRef.current = 0;
    isSyncingScrollRef.current = false;
    if (syncRafRef.current) {
      cancelAnimationFrame(syncRafRef.current);
      syncRafRef.current = null;
    }
    if (awayTableRef.current) {
      awayTableRef.current.scrollLeft = 0;
    }
    if (homeTableRef.current) {
      homeTableRef.current.scrollLeft = 0;
    }
  }, [gameId]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    const mediaQuery = window.matchMedia('(max-width: 640px)');
    const handleChange = (event) => setIsCompact(event.matches);

    setIsCompact(mediaQuery.matches);
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const { displayData: displayBox, displayStatusMessage } = useStableWhileLoading({
    data: box,
    statusMessage,
    isLoading,
    isBlurred,
  });
  const hasBoxData = displayBox && Object.keys(displayBox).length > 0;
  const hasIncomingBoxData = box && Object.keys(box).length > 0;
  const showStatusMessage = Boolean(displayStatusMessage) && !hasBoxData;
  const isDataLoading = isBlurred && (hasBoxData || hasIncomingBoxData || showStatusMessage);
  const matchupColors = getMatchupColors(
    displayBox?.teams?.away?.abbr,
    displayBox?.teams?.home?.abbr,
    isDarkMode,
    true,
  );
  // Phones show one team at a time, with every player, like the lineups.
  const [activeSide, setActiveSide] = useTeamTab({
    awayAbbr: displayBox?.teams?.away?.abbr,
    homeAbbr: displayBox?.teams?.home?.abbr,
    preferredTeam,
  });
  const showAllPlayers = showMore || hasTeamTabs;
  // The same players' season averages, for how a night compares.
  const [view, setView] = useState('game');
  const season = deriveSeasonLabel(parseGameSlug(gameId)?.date);
  const canShowSeason = Boolean(season && season >= EARLIEST_SEASON);
  const isSeasonView = canShowSeason && view === 'season';

  useEffect(() => {
    if (isLoading && hasBoxData) {
      const timer = setTimeout(() => setShowLoadingText(true), LOADING_TEXT_DELAY_MS);
      return () => clearTimeout(timer);
    }
    setShowLoadingText(false);
  }, [isLoading, hasBoxData]);

  const showLoadingOverlay = isLoading && hasBoxData && showLoadingText;

  const syncScroll = (sourceRef, targetRef) => {
    scrollLeftRef.current = sourceRef.current?.scrollLeft ?? 0;
    if (isSyncingScrollRef.current) {
      return;
    }
    const sourceNode = sourceRef.current;
    const targetNode = targetRef.current;
    if (!sourceNode || !targetNode) {
      return;
    }
    const nextScrollLeft = sourceNode.scrollLeft;
    if (targetNode.scrollLeft === nextScrollLeft) {
      return;
    }
    isSyncingScrollRef.current = true;
    if (syncRafRef.current) {
      cancelAnimationFrame(syncRafRef.current);
    }
    syncRafRef.current = requestAnimationFrame(() => {
      targetNode.scrollLeft = nextScrollLeft;
      requestAnimationFrame(() => {
        isSyncingScrollRef.current = false;
      });
    });
  };

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === 'desc' ? 'asc' : 'desc',
        };
      }
      return { key, direction: 'desc' };
    });
  };

  // Collapsing from the bottom button removes rows above it; keep the button
  // where it was on screen so the reader stays at the box score.
  const handleBottomToggle = (event) => {
    const button = event.currentTarget;
    if (showMore) collapseAnchorRef.current = { button, top: button.getBoundingClientRect().top };
    setShowMore(!showMore);
  };

  useLayoutEffect(() => {
    const anchor = collapseAnchorRef.current;
    collapseAnchorRef.current = null;
    if (!anchor) return;
    const delta = anchor.button.getBoundingClientRect().top - anchor.top;
    if (delta) window.scrollBy(0, delta);
  }, [showMore]);

  const renderTeam = (side, team, { isAverages = false } = {}) => {
    const tables = isAverages
      ? { away: awaySeasonTableRef, home: homeSeasonTableRef }
      : { away: awayTableRef, home: homeTableRef };
    return processTeamStats(
      team,
      side === 'home',
      showAllPlayers,
      setShowMore,
      tables[side],
      () => syncScroll(tables[side], tables[side === 'home' ? 'away' : 'home']),
      isCompact,
      matchupColors?.[side],
      sortConfig,
      handleSort,
      { isAverages, startsAt: scrollLeftRef },
    );
  };
  const renderSide = (side) => {
    const team = displayBox?.teams?.[side];
    if (!isSeasonView || !team) return renderTeam(side, team);
    return (
      <Suspense fallback={<HoldView />}>
        <SeasonAverages team={team} season={season}>
          {(seasonTeam) => renderTeam(side, seasonTeam, { isAverages: true })}
        </SeasonAverages>
      </Suspense>
    );
  };

  const viewSwitch = canShowSeason && hasBoxData && (
    <Choices label="Stats shown" options={VIEWS} value={view} onChange={setView} />
  );
  const showLoadingIndicator = isLoading && !hasBoxData && !showStatusMessage;
  // Whether a team's table is up under the tabs (not the loading or status view).
  const isShowingTeamTabs = hasTeamTabs && !showLoadingIndicator && !showStatusMessage;
  const hasHiddenPlayers =
    !hasTeamTabs &&
    ['away', 'home'].some(
      (side) => (displayBox?.teams?.[side]?.players?.length || 0) > COLLAPSED_PLAYER_COUNT,
    );

  return (
    <div
      className={`box${isShowingTeamTabs ? ' hasTeamTabs' : ''}${isDataLoading ? ' isLoading' : ''}`}
      role="region"
      aria-label="Box score"
      aria-busy={isLoading}
      onClick={trackBoxscoreFeatureUse}
      onTouchStart={trackBoxscoreFeatureUse}
      onWheel={trackBoxscoreFeatureUse}
    >
      {showLoadingOverlay && (
        <div className="loadingOverlay" role="status">
          <CircularProgress size={20} thickness={5} />
          <span>Loading box score...</span>
        </div>
      )}
      {showLoadingIndicator ? (
        <div className="loadingIndicator" role="status">
          <CircularProgress size={24} thickness={5} />
          <span>Loading box score...</span>
        </div>
      ) : showStatusMessage ? (
        <div className="boxContent">
          <div className="statusMessage" role="status">
            {displayStatusMessage}
          </div>
        </div>
      ) : (
        <div className="boxContent">
          {hasTeamTabs ? (
            <>
              <div className="boxTabs">
                <TeamTabs
                  label="Box score team"
                  teams={['away', 'home'].map((side) => ({
                    key: side,
                    label: displayBox?.teams?.[side]?.name,
                    color: matchupColors?.[side],
                  }))}
                  activeKey={activeSide}
                  onChange={setActiveSide}
                />
                {viewSwitch}
              </div>
              <ViewSwitch viewKey={isSeasonView ? `season/${activeSide}/${gameId}` : 'game'}>
                {renderSide(activeSide)}
              </ViewSwitch>
            </>
          ) : (
            <>
              {viewSwitch && <div className="boxViewSwitch">{viewSwitch}</div>}
              <ViewSwitch viewKey={isSeasonView ? `season/${gameId}` : 'game'}>
                {renderSide('away')}
                {renderSide('home')}
                {hasHiddenPlayers && (
                  <ShowMoreButton isExpanded={showMore} onClick={handleBottomToggle}>
                    {showMore ? 'Show fewer players' : 'Show all players'}
                  </ShowMoreButton>
                )}
              </ViewSwitch>
            </>
          )}
        </div>
      )}
    </div>
  );
}
