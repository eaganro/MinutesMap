import { createTimeScale, buildPeriods } from '../../../../domain/chart/timeline';
import {
  BOX_TABLE_HEADER_HEIGHT,
  BOX_TABLE_ROW_HEIGHT,
  DESKTOP_EXPORT_WIDTH,
  TIMELINE_ICON_SCALE,
  buildBoxScoreColumns,
  computePlayerBoxScore,
  drawBoxScoreTable,
  drawLegend,
  drawPeriodCaps,
  drawWatermark,
  getCssVar,
  getPeriodCountFromRange,
  getQuarterAwareLegendGap,
  getQuarterAwareLegendScale,
  measureLegendHeight,
} from '../playExportCore';
import {
  createExportCanvasContext,
  drawCaptionBlock,
  drawCenteredScoreHeader,
  drawPlayerFocusHeader,
  drawPlayerRow,
  drawPeriodGrid,
  getExportComputedStyle,
  measureCaptionBlockHeight,
  measureCenteredScoreHeaderHeight,
  measurePlayerFocusHeaderHeight,
  getScoreTimelineSource,
} from './renderSharedPrimitives';

export const renderPlayerExportCanvas = ({
  exportWidth,
  legendShouldWrap,
  periodRange,
  rightMargin,
  playRef,
  gameDate,
  displayAwayTeamNames,
  displayHomeTeamNames,
  filteredAwayPlayers,
  filteredHomePlayers,
  boxScoreAwayPlayers,
  boxScoreHomePlayers,
  filteredAwayPlayerTimeline,
  filteredHomePlayerTimeline,
  filteredScoreTimeline,
  displayScoreTimeline,
  captionText,
  teamLogos,
  statusLabel,
  timelineWindow,
  statOn,
  showScoreDiff,
  selectedPlayer,
  playerDisplayName,
}) => {
  const contentWidth = exportWidth || DESKTOP_EXPORT_WIDTH;
  const outerPadding = 12;
  const rightPad = rightMargin;
  const topPadding = 8;
  const teamLabelHeight = 0;
  const rowHeight = 48;
  const periodCount = getPeriodCountFromRange(periodRange);
  const bottomPadding = getQuarterAwareLegendGap(periodCount, 6, 12);
  const playAreaHeight = topPadding + teamLabelHeight + 4 + rowHeight + bottomPadding;
  const computed = getExportComputedStyle(playRef);
  if (!computed) return null;

  const hasPlayer = Boolean(selectedPlayer?.name);
  const isAway =
    hasPlayer && (selectedPlayer?.teamKey === 'away' || selectedPlayer?.team === 'away');
  const teamKey = hasPlayer ? (isAway ? 'away' : 'home') : null;
  const playerName = selectedPlayer?.name || '';
  const playerLabel = playerDisplayName || playerName;
  const playerTeamAbbr = hasPlayer
    ? isAway
      ? displayAwayTeamNames?.abr || 'Away'
      : displayHomeTeamNames?.abr || 'Home'
    : '';

  const legendScale = getQuarterAwareLegendScale(periodCount);
  const legendMeasureCtx = document.createElement('canvas').getContext('2d');
  const playerFocusHeight = measurePlayerFocusHeaderHeight({
    playerLabel,
    teamAbbr: playerTeamAbbr,
  });
  const legendHeight = measureLegendHeight(
    legendMeasureCtx,
    computed,
    contentWidth - 24,
    legendShouldWrap,
    statOn,
    showScoreDiff,
    false,
    false,
    legendScale,
  );
  const captionHeight = measureCaptionBlockHeight({
    measureCtx: legendMeasureCtx,
    text: captionText,
    maxWidth: contentWidth - 24,
  });
  const playerFocusTopGap = 0;
  const playerFocusBottomGap = playerFocusHeight > 0 ? 6 : 0;
  const captionTopGap = captionHeight > 0 ? (playerFocusHeight > 0 ? 4 : 6) : 0;
  const captionBottomGap = captionHeight > 0 ? 8 : 0;
  const headerHeight = measureCenteredScoreHeaderHeight({ gameDate, statusLabel });
  const scoreHeaderY = playerFocusTopGap + playerFocusHeight + playerFocusBottomGap;
  const playAreaTop =
    playerFocusTopGap +
    playerFocusHeight +
    playerFocusBottomGap +
    headerHeight +
    captionTopGap +
    captionHeight +
    captionBottomGap;
  const chartTop = playAreaTop;
  const chartLeft = rightPad;
  const chartWidth = Math.max(1, contentWidth - chartLeft - rightPad);
  const actions = (isAway ? filteredAwayPlayers : filteredHomePlayers)?.[playerName] || [];
  const boxScoreActions =
    (isAway ? boxScoreAwayPlayers : boxScoreHomePlayers)?.[playerName] || actions;
  const timeline =
    (isAway ? filteredAwayPlayerTimeline : filteredHomePlayerTimeline)?.[playerName] || [];
  const boxScoreStats = computePlayerBoxScore({
    actions: boxScoreActions,
    timeline,
    scoreTimeline: filteredScoreTimeline,
    displayScoreTimeline,
    periodRange,
    teamKey,
  });
  const boxScoreItems = buildBoxScoreColumns(boxScoreStats, playerLabel, true);
  const boxScoreGap = boxScoreItems.length ? 10 : 0;
  const boxScoreWidth = contentWidth;
  const boxScoreX = Math.max(0, (contentWidth - boxScoreWidth) / 2);
  const boxScoreHeight = boxScoreItems.length ? BOX_TABLE_HEADER_HEIGHT + BOX_TABLE_ROW_HEIGHT : 0;
  const boxScoreBottomPadding = boxScoreItems.length ? 38 : 16;
  const contentHeight =
    playAreaTop +
    playAreaHeight +
    legendHeight +
    boxScoreGap +
    boxScoreHeight +
    boxScoreBottomPadding;

  const canvasContext = createExportCanvasContext({
    contentWidth,
    contentHeight,
    playRef,
    outerPadding,
    computedStyle: computed,
  });
  if (!canvasContext) return null;
  const { canvas, ctx } = canvasContext;

  const textPrimary = getCssVar(computed, '--text-primary', '#111111');
  const textSecondary = getCssVar(computed, '--text-secondary', '#6b7280');
  const lineColor = getCssVar(computed, '--line-color', '#cbd5f5');
  const lineLight = getCssVar(computed, '--line-color-light', '#94a3b8');
  const quarterLabelColor = getCssVar(computed, '--quarter-label-color', '#6b7280');

  const awayLabel = displayAwayTeamNames?.abr || 'Away';
  const homeLabel = displayHomeTeamNames?.abr || 'Home';
  const scoreTimelineSource = getScoreTimelineSource(filteredScoreTimeline, displayScoreTimeline);

  drawCenteredScoreHeader({
    ctx,
    contentWidth,
    awayLabel,
    homeLabel,
    gameDate,
    scoreTimelineSource,
    statusLabel,
    textPrimary,
    textSecondary,
    teamLogos,
    y: scoreHeaderY,
  });
  if (playerFocusHeight > 0) {
    drawPlayerFocusHeader({
      ctx,
      contentWidth,
      y: playerFocusTopGap,
      playerLabel,
      teamAbbr: playerTeamAbbr,
      textPrimary,
      textSecondary,
    });
  }
  if (captionHeight > 0) {
    drawCaptionBlock({
      ctx,
      text: captionText,
      x: 12,
      y: scoreHeaderY + headerHeight + captionTopGap,
      maxWidth: contentWidth - 24,
      color: textSecondary,
      textAlign: 'center',
    });
  }

  const scale = createTimeScale(timelineWindow, chartWidth, chartLeft);
  const periods = buildPeriods(scale, periodRange);
  const timelineBottom = playAreaTop + playAreaHeight;
  drawPeriodGrid({
    ctx,
    periods,
    labelColor: quarterLabelColor,
    top: chartTop,
    bottom: timelineBottom,
    lineColor: getCssVar(computed, '--chart-grid', lineColor),
    labelY: chartTop + 10,
  });

  const sectionTop = chartTop + topPadding;

  const rowTop = sectionTop + 4;
  const centerY = rowTop + rowHeight / 2;
  ctx.textBaseline = 'middle';

  for (const { x1, x2 } of periods) drawPeriodCaps(ctx, x1, x2, centerY, lineLight);

  ctx.strokeStyle = lineLight;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const size = Math.max(3, Math.min(5, rowHeight * 0.28)) * TIMELINE_ICON_SCALE;
  drawPlayerRow({ ctx, scale, actions, timeline, centerY, size, computedStyle: computed });

  const legendTop = playAreaTop + playAreaHeight + 10;
  drawLegend(
    ctx,
    computed,
    12,
    legendTop,
    contentWidth - 24,
    legendShouldWrap,
    statOn,
    showScoreDiff,
    false,
    false,
    legendScale,
  );
  if (boxScoreItems.length) {
    const boxScoreTop = legendTop + legendHeight + boxScoreGap;
    drawBoxScoreTable(ctx, computed, boxScoreItems, boxScoreX, boxScoreTop, boxScoreWidth);
  }
  drawWatermark(ctx, computed, 6, contentHeight - 6);

  return canvas;
};
