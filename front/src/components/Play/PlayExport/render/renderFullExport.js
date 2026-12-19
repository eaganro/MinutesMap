import { createTimeScale, buildPeriods, buildOddsPoints } from '../../../../domain/chart/timeline';
import { initialedPlayerName } from '../../../../helpers/playerNames';
import { fitName } from '../../Player/nameFit';
import {
  DESKTOP_EXPORT_WIDTH,
  TIMELINE_ICON_SCALE,
  drawLegend,
  drawStepScoreDiff,
  drawWatermark,
  getCssVar,
  getFullTimelineLegendScale,
  getPeriodCountFromRange,
  getQuarterAwareLegendGap,
  measureLegendHeight,
} from '../playExportCore';
import {
  createExportCanvasContext,
  drawCaptionBlock,
  drawCenteredScoreHeader,
  drawPlayerRow,
  drawPeriodGrid,
  getExportComputedStyle,
  measureCaptionBlockHeight,
  measureCenteredScoreHeaderHeight,
  getScoreTimelineSource,
} from './renderSharedPrimitives';

const ODDS_LINE_STROKE_WIDTH = 0.5;
// With a player highlighted, everyone else's row fades to this.
const UNFOCUSED_ROW_ALPHA = 0.2;
const FOCUSED_ROW_BAND_ALPHA = 0.12;

const NAME_FONT_PX = 11;
const MIN_NAME_FONT_PX = 9.5;
const NAME_FADE_PX = 8;

// Fitted to the name column as on the page: shrunk a little, then a first initial, then faded.
const drawPlayerName = ({ ctx, name, x, centerY, maxWidth, fontSize, weight, color }) => {
  const setFont = (size) => {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, sans-serif`;
  };
  setFont(fontSize);
  const labels = [name, initialedPlayerName(name)];
  const fit = fitName({
    widths: labels.map((label) => ({ width: ctx.measureText(label).width })),
    maxWidth,
    font: { size: fontSize, min: Math.min(fontSize, MIN_NAME_FONT_PX) },
  });
  if (fit) setFont(fit.fontSize);
  ctx.fillStyle = color;
  if (fit?.isClipped) {
    const fade = ctx.createLinearGradient(x, 0, x + maxWidth, 0);
    fade.addColorStop(0, color);
    fade.addColorStop(1 - NAME_FADE_PX / maxWidth, color);
    fade.addColorStop(1, 'transparent');
    ctx.fillStyle = fade;
  }
  ctx.fillText(labels[fit?.index ?? 0], x, centerY);
};

const drawOddsOverlay = ({
  ctx,
  chartLeft,
  chartTop,
  chartWidth,
  chartHeight,
  timelineWindow,
  oddsTimeline,
  startOddsProb,
  lastAction,
  color,
}) => {
  if (!ctx || !chartWidth) return;
  const points = buildOddsPoints({
    scale: createTimeScale(timelineWindow, chartWidth, chartLeft),
    oddsTimeline,
    startOddsProb,
    lastAction,
    top: chartTop,
    height: chartHeight,
  });
  if (!points.length) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = ODDS_LINE_STROKE_WIDTH;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach(({ x, y }, i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();
};

export const renderFullExportCanvas = ({
  exportWidth,
  legendShouldWrap,
  periodRange,
  leftMargin,
  rightMargin,
  playRef,
  gameDate,
  displayAwayTeamNames,
  displayHomeTeamNames,
  filteredAwayPlayers,
  filteredHomePlayers,
  filteredAwayPlayerTimeline,
  filteredHomePlayerTimeline,
  filteredScoreTimeline,
  filteredOddsTimeline,
  displayScoreTimeline,
  captionText,
  teamLogos,
  focusedPlayer = null,
  endAtLastScore,
  endAtSeconds,
  statusLabel,
  startScoreDiff,
  startOddsProb,
  timelineWindow,
  maxY,
  showScoreDiff,
  showOdds,
  statOn,
  teamColors,
  awayColor,
  homeColor,
}) => {
  const contentWidth = exportWidth || DESKTOP_EXPORT_WIDTH;
  const outerPadding = 12;
  const leftPad = leftMargin;
  const rightPad = rightMargin;
  const teamLabelHeight = 18;
  const teamSectionHeight = 275;
  const playAreaHeight = 600;
  const computed = getExportComputedStyle(playRef);
  if (!computed) return null;

  const periodCount = getPeriodCountFromRange(periodRange);
  const legendScale = getFullTimelineLegendScale(periodCount);
  const legendTopGap = getQuarterAwareLegendGap(periodCount, 5, 10);
  const legendMeasureCtx = document.createElement('canvas').getContext('2d');
  const legendHeight = measureLegendHeight(
    legendMeasureCtx,
    computed,
    contentWidth - 24,
    legendShouldWrap,
    statOn,
    showScoreDiff,
    showOdds,
    true,
    legendScale,
  );
  const captionHeight = measureCaptionBlockHeight({
    measureCtx: legendMeasureCtx,
    text: captionText,
    maxWidth: contentWidth - 24,
  });
  const captionTopGap = captionHeight > 0 ? 6 : 0;
  const captionBottomGap = captionHeight > 0 ? 8 : 0;
  const headerHeight = measureCenteredScoreHeaderHeight({ gameDate, statusLabel });
  const playAreaTop = headerHeight + captionTopGap + captionHeight + captionBottomGap;

  const chartHeight = playAreaHeight;
  const chartTop = playAreaTop;
  const chartLeft = leftPad;
  const chartWidth = Math.max(1, contentWidth - chartLeft - rightPad);

  const awayNames = Object.keys(filteredAwayPlayers || {});
  const homeNames = Object.keys(filteredHomePlayers || {});
  const awayRowHeight = teamSectionHeight / Math.max(1, awayNames.length);
  const homeRowHeight = teamSectionHeight / Math.max(1, homeNames.length);

  const watermarkBottomPadding = 24;
  const contentHeight =
    playAreaTop + playAreaHeight + legendTopGap + legendHeight + watermarkBottomPadding;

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
  const chartAxisColor = getCssVar(computed, '--chart-axis', lineColor);
  const chartGridColor = getCssVar(computed, '--chart-grid', lineColor);
  const oddsLineColor = getCssVar(computed, '--odds-line-color', '#0f766e');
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
    y: 0,
  });
  if (captionHeight > 0) {
    drawCaptionBlock({
      ctx,
      text: captionText,
      x: 12,
      y: headerHeight + captionTopGap,
      maxWidth: contentWidth - 24,
      color: textSecondary,
      textAlign: 'center',
    });
  }

  // Grid furniture stays lighter than the data it frames, as on the page.
  const baselineY = chartTop + chartHeight / 2;
  ctx.strokeStyle = chartAxisColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(chartLeft, baselineY);
  ctx.lineTo(chartLeft + chartWidth, baselineY);
  ctx.stroke();

  const scale = createTimeScale(timelineWindow, chartWidth, chartLeft);
  const periods = buildPeriods(scale, periodRange);
  const timelineBottom = playAreaTop + playAreaHeight;
  drawPeriodGrid({
    ctx,
    periods,
    labelColor: quarterLabelColor,
    top: chartTop + 6,
    bottom: timelineBottom - 6,
    lineColor: chartGridColor,
    labelY: chartTop + 13,
    letterSpacing: '0.84px',
  });

  if (showScoreDiff && chartWidth > 0) {
    drawStepScoreDiff({
      ctx,
      baselineY,
      chartLeft,
      chartWidth,
      chartHeight,
      maxY,
      startScoreDiff,
      timelineWindow,
      scoreTimeline: scoreTimelineSource,
      awayColor: awayColor || lineColor,
      homeColor: homeColor || lineColor,
      awayLineColor: teamColors?.away,
      homeLineColor: teamColors?.home,
      endAtLastScore,
      endAtSeconds,
    });
  }

  if (showOdds && chartWidth > 0) {
    drawOddsOverlay({
      ctx,
      chartLeft,
      chartTop,
      chartWidth,
      chartHeight,
      timelineWindow,
      oddsTimeline: filteredOddsTimeline,
      startOddsProb,
      lastAction: filteredScoreTimeline?.length
        ? filteredScoreTimeline[filteredScoreTimeline.length - 1]
        : null,
      color: oddsLineColor,
    });
  }

  const focusTeamKey = focusedPlayer?.teamKey === 'away' ? 'away' : 'home';
  const focusNames = focusTeamKey === 'away' ? awayNames : homeNames;
  const hasFocus = Boolean(focusedPlayer?.name) && focusNames.includes(focusedPlayer.name);

  const drawTeamSection = (
    teamKey,
    teamLabel,
    teamColor,
    names,
    players,
    timelines,
    startY,
    rowHeight,
  ) => {
    // Swatch-plus-name team label, as on the page.
    const swatchHeight = 13;
    ctx.fillStyle = teamColor || textPrimary;
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(6, startY, 4, swatchHeight, 2);
      ctx.fill();
    } else {
      ctx.fillRect(6, startY, 4, swatchHeight);
    }
    ctx.fillStyle = textPrimary;
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamLabel, 16, startY + swatchHeight / 2);

    const nameAreaWidth = Math.max(40, chartLeft - 12);
    let rowTop = startY + teamLabelHeight + 4;
    ctx.textBaseline = 'middle';
    names.forEach((name) => {
      const centerY = rowTop + rowHeight / 2;
      const isFocused = hasFocus && teamKey === focusTeamKey && name === focusedPlayer.name;
      ctx.save();
      if (hasFocus && !isFocused) ctx.globalAlpha = UNFOCUSED_ROW_ALPHA;
      if (isFocused) {
        ctx.save();
        ctx.globalAlpha = FOCUSED_ROW_BAND_ALPHA;
        ctx.fillStyle = teamColor || lineLight;
        const bandWidth = chartLeft + chartWidth - 2;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(2, rowTop, bandWidth, rowHeight, 6);
          ctx.fill();
        } else {
          ctx.fillRect(2, rowTop, bandWidth, rowHeight);
        }
        ctx.restore();
      }
      drawPlayerName({
        ctx,
        name,
        x: 6,
        centerY,
        maxWidth: nameAreaWidth,
        fontSize: Math.max(9, Math.min(NAME_FONT_PX, rowHeight * 0.6)),
        weight: isFocused ? 700 : 500,
        color: isFocused ? textPrimary : lineLight,
      });

      const timeline = timelines?.[name] || [];
      ctx.strokeStyle = isFocused ? textSecondary : lineLight;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      const actions = players?.[name] || [];
      const size = Math.max(3, Math.min(5, rowHeight * 0.28)) * TIMELINE_ICON_SCALE;
      drawPlayerRow({ ctx, scale, actions, timeline, centerY, size, computedStyle: computed });
      ctx.restore();

      rowTop += rowHeight;
    });
    return rowTop;
  };

  let cursorY = playAreaTop + 4;
  cursorY = drawTeamSection(
    'away',
    displayAwayTeamNames?.name || awayLabel,
    teamColors.away,
    awayNames,
    filteredAwayPlayers,
    filteredAwayPlayerTimeline,
    cursorY,
    awayRowHeight,
  );

  drawTeamSection(
    'home',
    displayHomeTeamNames?.name || homeLabel,
    teamColors.home,
    homeNames,
    filteredHomePlayers,
    filteredHomePlayerTimeline,
    cursorY,
    homeRowHeight,
  );

  const legendTop = playAreaTop + playAreaHeight + legendTopGap;
  drawLegend(
    ctx,
    computed,
    12,
    legendTop,
    contentWidth - 24,
    legendShouldWrap,
    statOn,
    showScoreDiff,
    showOdds,
    true,
    legendScale,
  );
  drawWatermark(ctx, computed, 6, contentHeight - 6);

  return canvas;
};
