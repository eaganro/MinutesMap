import { lazy, Suspense, useState } from 'react';
import { useMinutesMap } from '../hooks/data/useMinutesMap';
import { useGamePageMeta } from '../hooks/schedule/useGamePageMeta';

import {
  GAME_NOT_STARTED_MESSAGE,
  parseGameSlug,
  parseGameStatus,
} from '../../domain/game-selection/status';
import { deriveSeasonLabel, normalizeTeamAbbr } from '../../domain/game-selection/teamSchedule';
import { getCurrentSeason, getKnownSeasons } from '../../domain/season/seasons';
import { useScrollRestore } from '../../routing/router';
import { LinkSeasonProvider } from '../TeamPageLink/TeamPageLink';
import Schedule from '../Schedule/Schedule';
import Score from '../Score/Score';
import Boxscore from '../Boxscore/Boxscore';
import Lineups from '../Lineups/Lineups';
import Play from '../Play/Play';
import StatButtons from '../StatButtons/StatButtons';
import ChartHelp from '../Play/ChartHelp';
import { ShareButtonSlot, ShareButtonSlotProvider } from '../Play/PlayExport/ShareButtonSlot';
import { TeamChoiceProvider } from '../TeamTabs/TeamTabs';

// Only for games that haven't started, so most visits do without it.
const MatchupPreview = lazy(() => import('../MatchupPreview/MatchupPreview'));

/** The season a game's team and player links open: null for the current one. */
function getLinkSeason(gameId) {
  const season = deriveSeasonLabel(parseGameSlug(gameId)?.date);
  return season !== getCurrentSeason() && getKnownSeasons().includes(season) ? season : null;
}

/** The game page: a day's or team's games, and everything about the one picked. */
export default function App() {
  const { scheduleVm, scoreVm, playVm, statControlsVm, boxVm, lineupsVm } = useMinutesMap();
  const [isPlayerDetailOpen, setIsPlayerDetailOpen] = useState(false);
  const [emphasizedStatIndex, setEmphasizedStatIndex] = useState(null);
  useGamePageMeta(scheduleVm.gameId);
  useScrollRestore(Boolean(playVm.gameId) && !playVm.isLoading);
  // Before a game there is no play, box score or lineups, so what the season says about
  // it takes their place (once both teams are known).
  const isPreview =
    playVm.statusMessage === GAME_NOT_STARTED_MESSAGE &&
    parseGameStatus(scoreVm.gameStatus).isUpcoming &&
    Boolean(normalizeTeamAbbr(scoreVm.awayTeam) && normalizeTeamAbbr(scoreVm.homeTeam));

  return (
    <LinkSeasonProvider value={getLinkSeason(playVm.gameId || scheduleVm.gameId)}>
      <main className="appMain">
        <Schedule
          games={scheduleVm.games}
          date={scheduleVm.date}
          changeDate={scheduleVm.changeDate}
          changeGame={scheduleVm.changeGame}
          isLoading={scheduleVm.isLoading}
          isPending={scheduleVm.isPending}
          status={scheduleVm.status}
          error={scheduleVm.error}
          onRetry={scheduleVm.retry}
          selectedGameId={scheduleVm.gameId}
          onSelectTeam={scheduleVm.selectTeam}
          teamMode={scheduleVm.teamMode}
        />

        {scoreVm.dataNotice && (
          <div
            className={`dataNotice ${scoreVm.dataNotice.tone}`}
            role={scoreVm.dataNotice.tone === 'error' ? 'alert' : 'status'}
          >
            <div>
              <strong>{scoreVm.dataNotice.message}</strong>
              {scoreVm.dataNotice.detail && <span>{scoreVm.dataNotice.detail}</span>}
            </div>
            {scoreVm.dataNotice.retry && (
              <button type="button" onClick={scoreVm.dataNotice.retry}>
                Retry
              </button>
            )}
          </div>
        )}

        <Score
          homeTeam={scoreVm.homeTeam}
          awayTeam={scoreVm.awayTeam}
          awayRecord={scoreVm.awayRecord}
          homeRecord={scoreVm.homeRecord}
          score={scoreVm.currentScore}
          date={scoreVm.gameDate}
          changeDate={scheduleVm.showDate}
          isLoading={scoreVm.isLoading}
          statusMessage={scoreVm.gameStatusMessage}
          lastAction={scoreVm.lastAction}
          gameStatus={scoreVm.gameStatus}
          onSelectTeam={scheduleVm.selectTeam}
        />

        <div
          className={`playByPlaySection${isPlayerDetailOpen ? ' isPlayerDetailOpen' : ''}${isPreview ? ' isPreview' : ''}`}
          ref={playVm.playByPlaySectionRef}
        >
          {isPreview ? (
            <Suspense fallback={null}>
              <MatchupPreview
                key={playVm.gameId}
                gameId={playVm.gameId}
                away={scoreVm.awayTeam}
                home={scoreVm.homeTeam}
              />
            </Suspense>
          ) : (
            <ShareButtonSlotProvider>
              <Play
                gameId={playVm.gameId}
                nbaGameId={playVm.nbaGameId}
                gameStatus={playVm.gameStatus}
                box={playVm.box}
                playData={playVm.playData}
                sectionWidth={playVm.playByPlaySectionWidth}
                isLoading={playVm.isLoading}
                statusMessage={playVm.statusMessage}
                showScoreDiff={playVm.showScoreDiff}
                showOdds={playVm.showOdds}
                statOn={playVm.statOn}
                changeStatOn={statControlsVm.changeStatOn}
                emphasizedStatIndex={emphasizedStatIndex}
                onPlayerDetailModeChange={setIsPlayerDetailOpen}
              />
              {!isPlayerDetailOpen && (
                <div className="playLegend">
                  <StatButtons
                    statOn={statControlsVm.statOn}
                    changeStatOn={statControlsVm.changeStatOn}
                    showScoreDiff={statControlsVm.showScoreDiff}
                    setShowScoreDiff={statControlsVm.setShowScoreDiff}
                    showOdds={statControlsVm.showOdds}
                    setShowOdds={statControlsVm.setShowOdds}
                    isLoading={statControlsVm.isLoading}
                    statusMessage={statControlsVm.statusMessage}
                    onStatHoverChange={setEmphasizedStatIndex}
                  />
                  <ChartHelp
                    sectionWidth={playVm.playByPlaySectionWidth}
                    action={<ShareButtonSlot className="playShareSlot" />}
                  />
                </div>
              )}
            </ShareButtonSlotProvider>
          )}
        </div>

        {/* Picking a team in the box score or lineups switches both. */}
        {!isPreview && (
          <TeamChoiceProvider>
            <Boxscore
              gameId={boxVm.gameId}
              box={boxVm.box}
              isLoading={boxVm.isLoading}
              statusMessage={boxVm.statusMessage}
              preferredTeam={scheduleVm.teamMode?.team ?? null}
            />
            <Lineups
              gameId={lineupsVm.gameId}
              awayTeam={lineupsVm.awayTeam}
              homeTeam={lineupsVm.homeTeam}
              awayLineups={lineupsVm.awayLineups}
              homeLineups={lineupsVm.homeLineups}
              isLoading={lineupsVm.isLoading}
              statusMessage={lineupsVm.statusMessage}
              preferredTeam={scheduleVm.teamMode?.team ?? null}
            />
          </TeamChoiceProvider>
        )}
      </main>
    </LinkSeasonProvider>
  );
}
