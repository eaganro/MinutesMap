import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SMOKE_GAME_ID = '2025-01-15-phi-gsw';
const ALT_SMOKE_GAME_ID = '2025-01-15-lal-bos';

const SMOKE_INIT_STATE = {
  date: '2025-01-15',
  autoSelectGameId: SMOKE_GAME_ID,
};

const SMOKE_SCHEDULE = [
  {
    id: SMOKE_GAME_ID,
    awayteam: 'PHI',
    hometeam: 'GSW',
    status: 'Final',
    starttime: '2025-01-15T03:00:00Z',
    awayscore: 102,
    homescore: 98,
  },
  {
    id: ALT_SMOKE_GAME_ID,
    awayteam: 'LAL',
    hometeam: 'BOS',
    status: 'Final',
    starttime: '2025-01-15T04:00:00Z',
    awayscore: 110,
    homescore: 107,
  },
];

const SMOKE_GAMEPACK = {
  nbaGameId: '0022400001',
  box: {
    id: SMOKE_GAME_ID,
    start: '2025-01-15T03:00:00Z',
    teams: {
      away: {
        id: 1610612755,
        abbr: 'PHI',
        name: 'Philadelphia 76ers',
        players: [{ first: 'Joel', last: 'Embiid' }],
      },
      home: {
        id: 1610612744,
        abbr: 'GSW',
        name: 'Golden State Warriors',
        players: [{ first: 'Stephen', last: 'Curry' }],
      },
    },
  },
  flow: {
    v: 2,
    periods: 4,
    last: {
      quarter: 4,
      time: '00:00',
      awayScore: 102,
      homeScore: 98,
    },
    score: [
      { quarter: 1, time: '12:00', awayScore: 0, homeScore: 0 },
      { quarter: 1, time: '11:30', awayScore: 2, homeScore: 0 },
      { quarter: 1, time: '11:00', awayScore: 2, homeScore: 2 },
      { quarter: 4, time: '00:00', awayScore: 102, homeScore: 98 },
    ],
    players: {
      away: {
        'Joel Embiid': [
          {
            quarter: 1,
            time: '11:30',
            type: '2PT',
            text: 'Joel Embiid makes 2-pt shot',
            result: 'make',
            seq: 1,
            awayScore: 2,
            homeScore: 0,
          },
        ],
      },
      home: {
        'Stephen Curry': [
          {
            quarter: 1,
            time: '11:00',
            type: '2PT',
            text: 'Stephen Curry makes 2-pt shot',
            result: 'make',
            seq: 2,
            awayScore: 2,
            homeScore: 2,
          },
        ],
      },
    },
    segments: {
      away: {
        'Joel Embiid': [{ quarter: 1, start: '12:00', end: '00:00' }],
      },
      home: {
        'Stephen Curry': [{ quarter: 1, start: '12:00', end: '00:00' }],
      },
    },
  },
};

const SMOKE_GSW_SEASON = {
  season: '2024-25',
  team: { abbr: 'GSW' },
  games: [
    {
      gameId: '2025-01-12-gsw-mia',
      date: '2025-01-12',
      homeAway: 'away',
      opponentAbbr: 'MIA',
      result: 'W',
      teamScore: 101,
      oppScore: 95,
    },
    {
      gameId: SMOKE_GAME_ID,
      date: '2025-01-15',
      homeAway: 'home',
      opponentAbbr: 'PHI',
      result: 'L',
      teamScore: 98,
      oppScore: 102,
    },
  ],
};

const SEASON = '2025-26';
const SEASON_GAME_ID = '2025-10-28-phi-gsw';
const MAXEY = { id: 1630178, name: 'Tyrese Maxey' };
const CURRY = { id: 201939, name: 'Stephen Curry' };
const LEAGUE_TEAMS =
  'ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(
    ' ',
  );

const seasonBox = (seconds, pts, more) => ({
  seconds,
  pts,
  ...Object.fromEntries(
    'fgm fga tpm tpa ftm fta oreb reb ast stl blk to pf pm'.split(' ').map((key) => [key, 0]),
  ),
  ...more,
});

/** A team's season file: one game between the 76ers and Warriors, none for anyone else. */
function buildSeasonTeam(abbr) {
  const isAway = abbr === 'PHI';
  const artifact = { season: SEASON, team: { abbr }, games: [], bySeasonType: {} };
  if (!isAway && abbr !== 'GSW') return artifact;
  const star = isAway ? MAXEY : CURRY;
  const box = seasonBox(2160, isAway ? 31 : 27, { fgm: 10, fga: 20, ast: 6, pm: isAway ? 8 : -8 });
  artifact.games.push({
    gameId: SEASON_GAME_ID,
    date: '2025-10-28',
    seasonType: 'regular',
    homeAway: isAway ? 'away' : 'home',
    opponentAbbr: isAway ? 'GSW' : 'PHI',
    result: isAway ? 'W' : 'L',
    teamScore: isAway ? 110 : 102,
    oppScore: isAway ? 102 : 110,
    leaders: { pts: { id: star.id, name: star.name, value: box.pts } },
    players: [{ playerId: star.id, name: star.name, box }],
  });
  artifact.bySeasonType.regular = {
    games: 1,
    totals: seasonBox(14400, isAway ? 110 : 102, { fga: 88, to: 12 }),
    players: [{ playerId: star.id, name: star.name, games: 1, box }],
  };
  return artifact;
}

const SEASON_SEGMENTS = [
  { quarter: 1, start: '1200.00', end: '0000.00' },
  { quarter: 4, start: '0600.00', end: '0000.00' },
];
const SEASON_ACTIONS = [
  {
    quarter: 1,
    time: '1130.00',
    type: '2PT',
    text: 'Tyrese Maxey makes 2-pt shot',
    result: 'make',
    seq: 1,
    awayScore: 2,
    homeScore: 0,
  },
];
const [SEASON_MAXEY_GAME] = buildSeasonTeam('PHI').games;
const SEASON_MAXEY = {
  season: SEASON,
  player: { id: MAXEY.id, first: 'Tyrese', last: 'Maxey', name: MAXEY.name },
  games: [
    {
      ...SEASON_MAXEY_GAME,
      season: SEASON,
      teamAbbr: 'PHI',
      periods: 4,
      box: SEASON_MAXEY_GAME.players[0].box,
      detail: { actions: SEASON_ACTIONS, segments: SEASON_SEGMENTS },
    },
  ],
};

const seasonSide = (abbr, first, last, id, pts, dreb) => ({
  abbr,
  players: [{ id, first, last, stats: { min: '36:00', pts, dreb, fgm: 10, fga: 20 } }],
});
const SEASON_GAMEPACK = {
  ...SMOKE_GAMEPACK,
  box: {
    ...SMOKE_GAMEPACK.box,
    id: SEASON_GAME_ID,
    start: '2025-10-28T22:00:00Z',
    teams: {
      away: seasonSide('PHI', 'Tyrese', 'Maxey', MAXEY.id, 31, 2),
      home: seasonSide('GSW', 'Stephen', 'Curry', CURRY.id, 27, 5),
    },
  },
  flow: {
    ...SMOKE_GAMEPACK.flow,
    last: { quarter: 4, time: '00:00', awayScore: 110, homeScore: 102 },
    score: [
      { quarter: 1, time: '12:00', awayScore: 0, homeScore: 0 },
      { quarter: 4, time: '00:00', awayScore: 110, homeScore: 102 },
    ],
    players: {
      away: { 'Tyrese Maxey': SEASON_ACTIONS },
      home: SMOKE_GAMEPACK.flow.players.home,
    },
    segments: {
      away: { 'Tyrese Maxey': SEASON_SEGMENTS },
      home: { 'Stephen Curry': SEASON_SEGMENTS },
    },
  },
};
const SEASON_SCHEDULE = [
  {
    ...SMOKE_SCHEDULE[0],
    id: SEASON_GAME_ID,
    starttime: '2025-10-28T22:00:00Z',
    awayscore: 110,
    homescore: 102,
  },
];

async function mockSeasonData(page) {
  const json = (route, body) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/data/pages/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const [, team, season] = pathname.match(/\/teams\/([A-Z]{3})\/([\d-]+)\.json/) || [];
    if (season === SEASON && LEAGUE_TEAMS.includes(team)) return json(route, buildSeasonTeam(team));
    if (pathname.endsWith(`/players/${MAXEY.id}/${SEASON}.json.gz`))
      return json(route, SEASON_MAXEY);
    // As the data host answers for a file that doesn't exist.
    return route.fulfill({ status: 403, body: '' });
  });
  await page.route(`**/data/gamepack/${SEASON_GAME_ID}.json.gz*`, (route) =>
    json(route, SEASON_GAMEPACK),
  );
  await page.route('**/schedule/2025-10-28.json.gz*', (route) => json(route, SEASON_SCHEDULE));
}

async function blockAnalytics(page) {
  const analyticsPatterns = [
    '**/www.google-analytics.com/**',
    '**/api.posthog.com/**',
    '**/minutesmap.com/ph/**',
  ];

  await Promise.all(
    analyticsPatterns.map((pattern) =>
      page.route(pattern, (route) => route.abort('blockedbyclient')),
    ),
  );
}

async function mockGameData(page) {
  await page.route('**/data/init.json*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SMOKE_INIT_STATE),
    }),
  );

  await page.route('**/schedule/*.json.gz*', (route) => {
    const requestUrl = new URL(route.request().url());
    const match = requestUrl.pathname.match(/\/schedule\/(\d{4}-\d{2}-\d{2})\.json\.gz$/);
    const date = match ? match[1] : null;
    const payload = date === '2025-01-15' ? SMOKE_SCHEDULE : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  await page.route('**/data/pages/teams/GSW/2024-25.json.gz*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SMOKE_GSW_SEASON),
    }),
  );

  await page.route('**/data/gamepack/*.json.gz*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SMOKE_GAMEPACK),
    }),
  );
}

// The schedule's date field, which opens the calendar.
function datePickerTrigger(page) {
  return page.getByRole('button', { name: /^Select game date/ });
}

async function waitForAppReady(page) {
  await expect(page.locator('.topLevel')).toBeVisible();
  await expect(datePickerTrigger(page)).toBeVisible();
  await expect(page.locator('.scoreElement')).toBeVisible();
  await expect(page.getByRole('button', { name: /Show schedule for/ })).toBeEnabled();
}

async function expectNoSeriousAccessibilityViolations(page) {
  // First-visit tips show up after a delay and fade in; without motion they are just there.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Check the settled page: halfway through a section's fade-in from its loading blur, its
  // text is briefly too faint to pass the contrast check.
  await expect(page.locator('.isLoading')).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
  const results = await new AxeBuilder({ page }).analyze();
  const blockingViolations = results.violations.filter(
    ({ impact }) => impact === 'serious' || impact === 'critical',
  );
  expect(blockingViolations, JSON.stringify(blockingViolations, null, 2)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await blockAnalytics(page);
  await mockGameData(page);
});

test.describe('MinutesMap Smoke', () => {
  test('date path and schedule selection keep URL in sync @smoke', async ({ page }) => {
    await page.goto('/?date=2025-01-15');
    await waitForAppReady(page);

    await expect(datePickerTrigger(page)).toHaveAttribute('data-date', '2025-01-15');

    const firstGame = page.locator('.games .game').first();
    await expect(firstGame).toBeVisible();
    await firstGame.click();

    await expect(page).toHaveURL(/\/2025-01-15-[a-z0-9]+-[a-z0-9]+$/i);
  });

  test('date calendar changes the date only when a day is picked @smoke', async ({ page }) => {
    await page.goto('/?date=2025-01-15');
    await waitForAppReady(page);

    const trigger = datePickerTrigger(page);
    await trigger.click();
    const calendar = page.getByRole('dialog', { name: 'Choose a date' });
    await expect(calendar).toContainText('January 2025');

    await calendar.getByRole('button', { name: 'Previous month' }).click();
    await calendar.getByRole('button', { name: 'Previous month' }).click();
    await expect(calendar).toContainText('November 2024');
    await expect(trigger).toHaveAttribute('data-date', '2025-01-15');

    await calendar.getByRole('button', { name: 'Next month' }).click();
    await calendar.getByRole('button', { name: 'Next month' }).click();
    await calendar.getByRole('button', { name: /^Thu, Jan 16/ }).click();
    await expect(calendar).toHaveCount(0);
    await expect(trigger).toHaveAttribute('data-date', '2025-01-16');
  });

  test('team mode browses one team season from the schedule @smoke', async ({ page }) => {
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);

    await page.getByRole('button', { name: 'By team' }).click();
    await page.getByRole('button', { name: 'Golden State Warriors' }).click();
    await expect(page).toHaveURL(new RegExp(`/${SMOKE_GAME_ID}\\?team=GSW$`));
    await expect(datePickerTrigger(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Jan 15, vs PHI, L 98-102' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('link', { name: 'Jan 12, at MIA, W 101-95' }).click();
    await expect(page).toHaveURL(/\/2025-01-12-gsw-mia\?team=GSW$/);
    await expect(page.getByRole('link', { name: 'Jan 12, at MIA, W 101-95' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('button', { name: 'Show all games' }).click();
    await expect(page).toHaveURL(/\/2025-01-12-gsw-mia$/);
    await expect(datePickerTrigger(page)).toHaveAttribute('data-date', '2025-01-12');
  });

  test('browser back restores the previous selected game @smoke', async ({ page }) => {
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);

    const firstGame = page.getByRole('link', { name: /^PHI \d+, GSW \d+/ });
    const secondGame = page.getByRole('link', { name: /^LAL \d+, BOS \d+/ });
    await expect(firstGame).toHaveClass(/selected/);

    await secondGame.click();
    await expect(page).toHaveURL(new RegExp(`/${ALT_SMOKE_GAME_ID}$`));
    await expect(secondGame).toHaveClass(/selected/);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/${SMOKE_GAME_ID}$`));
    await expect(firstGame).toHaveClass(/selected/);
  });

  test('primary controls support keyboard-only operation @smoke', async ({ page }) => {
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);

    const secondGame = page.getByRole('link', { name: /LAL 110, BOS 107, Final/i });
    await secondGame.focus();
    await expect(secondGame).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${ALT_SMOKE_GAME_ID}$`));
    await expect(secondGame).toHaveAttribute('aria-current', 'page');

    const pointToggle = page.getByRole('button', { name: 'Point' });
    const missToggle = page.getByRole('button', { name: 'Miss' });
    // Stat toggles are disabled while the newly selected game loads.
    await expect(pointToggle).toBeEnabled();
    await pointToggle.focus();
    await page.keyboard.press('Space');
    await expect(pointToggle).toHaveAttribute('aria-pressed', 'false');

    await page.keyboard.press('Tab');
    await expect(missToggle).toBeFocused();
    await expect(missToggle).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(missToggle).toHaveAttribute('aria-pressed', 'false');

    const datePicker = datePickerTrigger(page);
    // The day after, in the strip of days around the picked one.
    const nextDateButton = page
      .getByRole('group', { name: 'Day' })
      .getByRole('button', { name: /^Thu, Jan 16/ });
    await nextDateButton.focus();
    await page.keyboard.press('Enter');
    await expect(datePicker).toHaveAttribute('data-date', '2025-01-16');

    const scoreDateButton = page.getByRole('button', { name: /Show schedule for/ });
    await expect(scoreDateButton).toBeEnabled();
    await scoreDateButton.focus();
    await page.keyboard.press('Space');
    await expect(datePicker).toHaveAttribute('data-date', '2025-01-15');
  });

  test('mobile browser back closes player detail @smoke', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);

    await page.getByRole('button', { name: /open player detail for joel embiid/i }).click();
    await expect(page.getByTestId('mobile-player-sheet')).toBeVisible();

    await page.goBack();
    await expect(page.getByTestId('mobile-player-sheet')).toBeHidden();
    await expect(
      page.getByRole('button', { name: /open player detail for joel embiid/i }),
    ).toBeVisible();
  });

  test('app survives reload and resume-like events on live/non-final paths @smoke', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForAppReady(page);

    await page.reload();
    await waitForAppReady(page);

    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('pageshow'));
    });

    await expect(page.locator('.playByPlaySection')).toBeVisible();
    await expect(page.locator('.box')).toBeVisible();
  });

  test('export preview opens and responds to option changes @smoke', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);

    const exportButton = page.getByRole('button', {
      name: /^(Export image|Share image)$/i,
    });
    await expect(exportButton).toBeVisible();
    await exportButton.click();

    const previewDialog = page.getByRole('dialog', { name: 'Play-by-play image preview' });
    await expect(previewDialog).toBeVisible();
    const closePreviewButton = previewDialog.getByRole('button', {
      name: 'Close image preview',
    });
    await expect(closePreviewButton).toBeFocused();
    await expect(previewDialog).toHaveAttribute('aria-modal', 'true');
    await expect(page.getByAltText('Play-by-play export preview')).toBeVisible();

    const viewSelect = previewDialog.locator('select').first();
    await viewSelect.selectOption('player');
    await expect(viewSelect).toHaveValue('player');

    const playerSelect = previewDialog.locator('select').nth(1);
    await expect(playerSelect).toBeEnabled({ timeout: 10000 });

    await closePreviewButton.focus();
    await page.keyboard.press('Shift+Tab');
    await expect(previewDialog.getByRole('button', { name: 'Download image' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(closePreviewButton).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(previewDialog).toBeHidden();
    await expect(exportButton).toBeFocused();
  });

  test('chart events and box-score sorting support keyboard access @smoke', async ({ page }) => {
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);

    const chart = page.getByRole('region', { name: 'Play-by-play chart' });
    await chart.focus();
    await expect(chart).toBeFocused();
    await expect(chart.getByRole('status')).toContainText('Joel Embiid makes 2-pt shot');

    await page.keyboard.press('ArrowRight');
    await expect(chart.getByRole('status')).toContainText('Stephen Curry makes 2-pt shot');
    const videoLink = page.getByRole('link', { name: /open video on nba\.com/i });
    for (let index = 0; index < 3; index += 1) {
      if (await videoLink.evaluate((element) => document.activeElement === element)) break;
      await page.keyboard.press('Tab');
    }
    await expect(videoLink).toBeFocused();

    const awayTable = page.getByRole('table', { name: 'Philadelphia 76ers box score' });
    const minuteHeader = awayTable.getByRole('columnheader', { name: /MIN/i });
    await expect(minuteHeader).toHaveAttribute('aria-sort', 'descending');
    await awayTable.getByRole('button', { name: /PTS.*Sort descending/i }).click();
    await expect(awayTable.getByRole('columnheader', { name: /PTS/i })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  test('desktop and mobile main flows have no serious axe violations @smoke', async ({ page }) => {
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`/${SMOKE_GAME_ID}`);
      await waitForAppReady(page);
      await expectNoSeriousAccessibilityViolations(page);
    }
  });

  test('standings, team, player and game pages link to each other @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/teams/${SEASON}`);
    const row = page.getByRole('row', { name: /Philadelphia 76ers/ });
    await expect(row).toContainText('1-0');

    await row.getByRole('link', { name: /Philadelphia 76ers/ }).click();
    await expect(page).toHaveURL(new RegExp(`/teams/PHI/${SEASON}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Philadelphia 76ers' })).toBeVisible();
    await expect(page).toHaveTitle(/76ers/);

    await page.getByRole('link', { name: MAXEY.name }).first().click();
    await expect(page).toHaveURL(new RegExp(`/players/${MAXEY.id}-tyrese-maxey/${SEASON}$`));
    await expect(page.getByRole('heading', { level: 1, name: MAXEY.name })).toBeVisible();

    await page.locator(`a[href^="/${SEASON_GAME_ID}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${SEASON_GAME_ID}`));
    await expect(page.locator('.scoreElement')).toContainText('110');
    await page.locator('.scoreElement .teamLogo').first().click();
    await expect(page).toHaveURL(new RegExp(`/teams/PHI/${SEASON}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Philadelphia 76ers' })).toBeVisible();

    await page.goBack();
    await expect(page.locator('.scoreElement')).toContainText('110');
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: MAXEY.name })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Philadelphia 76ers' })).toBeVisible();
  });

  test('a player’s BPM is drawn once they have the games for it @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/players/${MAXEY.id}/${SEASON}`);
    await expect(page.getByRole('heading', { name: 'Season map' })).toBeVisible();
    await expect(page.locator('.bpmChart')).toHaveCount(0);

    const repeat = (games) =>
      Array.from({ length: 14 }, (_, index) => {
        const date = `2025-11-${String(index + 1).padStart(2, '0')}`;
        return { ...games[0], gameId: `${date}-phi-gsw`, date };
      });
    const team = buildSeasonTeam('PHI');
    const answers = {
      [`teams/PHI/${SEASON}`]: { ...team, games: repeat(team.games) },
      [`players/${MAXEY.id}/${SEASON}`]: { ...SEASON_MAXEY, games: repeat(SEASON_MAXEY.games) },
    };
    for (const [path, body] of Object.entries(answers)) {
      await page.route(`**/data/pages/${path}.json.gz*`, (route) => route.fulfill({ json: body }));
    }
    await page.reload();
    const chart = page.getByRole('img', { name: /BPM through the season/ });
    await expect(chart).toBeVisible();
    await chart.hover();
    await expect(page.locator('.bpmTooltip')).toContainText('Last 10 games');
    await chart.click();
    await expectNoSeriousAccessibilityViolations(page);
    const link = page.getByRole('link', { name: 'Open this game' });
    await expect(link).toBeVisible();
    await chart.click({ position: { x: 60, y: 90 } });
    await expect(link).toHaveCount(0);
    await chart.click();
    await link.click();
    await expect(page).toHaveURL(/2025-11-12-phi-gsw/);
  });

  test('the address keeps how the players are shown @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/players/${SEASON}?stats=nonsense&sort=nonsense`);
    const heading = (name) => page.getByRole('columnheader', { name });
    await expect(heading('PTS')).toHaveAttribute('aria-sort', 'descending');

    await page.goto(`/players/${SEASON}`);
    await page.getByRole('combobox', { name: 'Team', exact: true }).selectOption('PHI');
    await page.getByRole('button', { name: 'Advanced' }).click();
    await page.getByRole('button', { name: 'TS%' }).click();
    const view = new RegExp(`/players/${SEASON}\\?team=PHI&stats=advanced&sort=ts$`);
    await expect(page).toHaveURL(view);

    await page.reload();
    await expect(heading('TS%')).toHaveAttribute('aria-sort', 'descending');
    await expect(page.getByRole('combobox', { name: 'Team', exact: true })).toHaveValue('PHI');

    await page.getByRole('link', { name: MAXEY.name }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: MAXEY.name })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(view);
    await expect(heading('TS%')).toHaveAttribute('aria-sort', 'descending');

    await page.getByRole('button', { name: 'Per game' }).click();
    await expect(page).toHaveURL(new RegExp(`/players/${SEASON}\\?team=PHI$`));
    await expect(heading('PTS')).toHaveAttribute('aria-sort', 'descending');
  });

  test('a part of the season with nothing left to play shows its results @smoke', async ({
    page,
  }) => {
    await mockSeasonData(page);
    const team = buildSeasonTeam('PHI');
    const [played] = team.games;
    const [earlier, later] = ['2025-10-10', '2025-10-30'];
    team.games = [
      {
        ...played,
        gameId: `${earlier}-phi-bkn`,
        date: earlier,
        seasonType: 'preseason',
        opponentAbbr: 'BKN',
      },
      played,
      {
        ...played,
        gameId: `${later}-phi-nyk`,
        date: later,
        opponentAbbr: 'NYK',
        ...{ result: null, teamScore: null, oppScore: null, leaders: {}, players: [] },
      },
    ];
    await page.route(`**/data/pages/teams/PHI/${SEASON}.json.gz*`, (route) =>
      route.fulfill({ json: team }),
    );
    await page.goto(`/teams/PHI/${SEASON}`);

    const games = page.getByRole('table', { name: 'Philadelphia 76ers games' });
    await expect(games).toContainText('GSW');
    await page.getByRole('button', { name: 'Upcoming' }).click();
    await expect(games).toContainText('NYK');
    await expect(games).not.toContainText('GSW');
    await page.getByRole('button', { name: 'Preseason' }).click();
    await expect(games).toContainText('BKN');
  });

  test('a page stays up until the next one is ready @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/teams/${SEASON}`);
    const standings = page.getByRole('heading', { name: 'Teams', level: 1 });
    await expect(standings).toBeVisible();

    let release;
    const released = new Promise((resolve) => {
      release = resolve;
    });
    // The team page's rotation needs this one; its other data came with the standings.
    await page.route(`**/data/gamepack/${SEASON_GAME_ID}.json.gz*`, async (route) => {
      await released;
      await route.fallback();
    });
    await page.locator('main a[href^="/teams/PHI"]').first().click();
    await expect(page).toHaveURL(/\/teams\/PHI/);
    await expect(standings).toBeVisible();
    await expect(page.getByText(/^Loading/).filter({ visible: true })).toHaveCount(0);

    release();
    await expect(page.getByRole('heading', { name: 'Philadelphia 76ers', level: 1 })).toBeVisible();
    await expect(standings).toHaveCount(0);
  });

  test('a live game left behind never replaces the one picked next @smoke', async ({ page }) => {
    const [date, liveId, finalId] = ['2025-01-15', '2025-01-15-ind-lal', SMOKE_GAME_ID];
    await page.clock.install({ time: new Date(`${date}T22:00:00-05:00`) });
    const [final] = SMOKE_SCHEDULE;
    const live = { ...final, id: liveId, awayteam: 'IND', hometeam: 'LAL', status: 'Q2 5:00' };
    const { teams } = SMOKE_GAMEPACK.box;
    const packs = {
      [finalId]: SMOKE_GAMEPACK,
      [liveId]: {
        ...SMOKE_GAMEPACK,
        box: {
          ...SMOKE_GAMEPACK.box,
          teams: {
            away: { ...teams.away, abbr: 'IND', name: 'Pacers' },
            home: { ...teams.home, abbr: 'LAL', name: 'Lakers' },
          },
        },
      },
    };
    await page.route('**/schedule/*.json.gz*', (route) => route.fulfill({ json: [live, final] }));
    // Live updates ask for the key as it is sent, with its slashes encoded.
    await page.route(/data(\/|%2F)gamepack(\/|%2F)/, (route) => {
      const id = Object.keys(packs).find((key) => route.request().url().includes(key));
      return route.fulfill({ json: { ...packs[id], publicId: id } });
    });
    const sent = [];
    let socket = null;
    await page.routeWebSocket(/^wss?:\/\/(?!localhost)|\/undefined$/, (ws) => {
      socket = ws;
      ws.onMessage((message) => sent.push(JSON.parse(message)));
    });
    const score = page.getByRole('region', { name: 'Game score' });
    const sendUpdate = (version) =>
      socket.send(JSON.stringify({ key: `data/gamepack/${liveId}.json.gz`, version }));

    await page.goto(`/${liveId}`);
    await expect(score).toContainText('LAL');
    await expect.poll(() => sent).toContainEqual({ action: 'followGame', gameId: liveId });
    const refreshed = page.waitForRequest(/v=first/);
    sendUpdate('first');
    await refreshed;

    await page.getByRole('link', { name: 'Top performances' }).click();
    await expect(page).toHaveURL(/\/days\//);
    await page.locator(`[data-game-id="${finalId}"]`).click();
    await expect(score).toContainText('GSW');
    sendUpdate('late');
    await page.clock.runFor(3000);
    await expect.poll(() => sent.at(-1)).toEqual({ action: 'unfollowGame' });
    await expect(score).toContainText('GSW');
    await expect(score).not.toContainText('LAL');
  });

  test('top performances take the place of a game under the same schedule @smoke', async ({
    page,
  }) => {
    await mockSeasonData(page);
    await page.goto(`/${SEASON_GAME_ID}`);
    await waitForAppReady(page);
    // Marks the element, to tell that the schedule was never rebuilt.
    await page.locator('.schedule').evaluate((node) => {
      node.dataset.isSame = 'yes';
    });
    const card = page.getByRole('link', { name: 'Top performances' });
    const title = page.getByRole('heading', { level: 2, name: 'Top performances' });
    const gameCard = page.locator(`[data-game-id="${SEASON_GAME_ID}"]`);

    await card.click();
    await expect(page).toHaveURL(/\/days\/2025-10-28$/);
    await expect(page).toHaveTitle(/Top NBA performances, Oct 28, 2025/);
    await expect(title).toBeVisible();
    await expect(card).toHaveAttribute('aria-current', 'page');
    await expect(gameCard).not.toHaveAttribute('aria-current');
    await expect(page.locator('.schedule')).toHaveAttribute('data-is-same', 'yes');

    // By game score at first, or by any one stat, from the list or the stat's heading.
    const best = page.locator('.performanceLabel').first();
    const rankedBy = page.getByRole('combobox', { name: 'Ranked by' });
    const pointsHeading = page.getByRole('columnheader', { name: 'PTS' });
    await expect(best).toContainText('Tyrese Maxey');
    await rankedBy.selectOption({ label: 'Rebounds' });
    await expect(best).toContainText('Stephen Curry');
    await expect(pointsHeading).not.toHaveAttribute('aria-sort');
    await pointsHeading.getByRole('button').click();
    await expect(best).toContainText('Tyrese Maxey');
    await expect(pointsHeading).toHaveAttribute('aria-sort', 'descending');
    await expect(rankedBy).toHaveValue('pts');

    await gameCard.click();
    await expect(page).toHaveURL(new RegExp(`/${SEASON_GAME_ID}$`));
    await expect(page.getByRole('region', { name: 'Game score' })).toContainText('110');
    await page.goBack();
    await expect(title).toBeVisible();

    // Another day keeps the view, here with nothing played, and links to the day before.
    await page.goto('/days/2025-10-29');
    await expect(page.getByText('No games this day.')).toBeVisible();
    await page.getByRole('link', { name: 'See Tue, Oct 28' }).click();
    await expect(page.locator('.dayPerformances')).toContainText('Tyrese Maxey');
    await expect(page).toHaveURL(/\/days\/2025-10-28$/);

    // From a player's line, their game opens on them.
    await page.getByRole('link', { name: /Tyrese Maxey, at GSW: open the game/ }).click();
    await expect(page.getByRole('region', { name: 'Game score' })).toContainText('110');
    await expect(page.locator('.player.isDimmed').first()).toBeVisible();

    // On a phone each name still has its team's logo, and nothing runs off the screen.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/days/2025-10-28');
    await expect(page.locator('.performanceLabel.isShort .teamLogo').first()).toBeAttached();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });

  test('search opens a team from the game page by keyboard @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/${SMOKE_GAME_ID}`);
    await waitForAppReady(page);
    await page.keyboard.press('/');
    await page.keyboard.type('sixers');
    await expect(page.getByRole('option', { name: /Philadelphia 76ers/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/teams\/PHI$/);
  });

  test('box score switches to season averages @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/${SEASON_GAME_ID}`);
    await waitForAppReady(page);
    const boxScore = page.locator('.boxContent');
    const heading = (name) => boxScore.getByRole('columnheader', { name }).first();
    const row = boxScore.getByRole('row', { name: /Tyrese Maxey/ });
    // Where the columns are, and how tall it all is.
    const measure = async () => [
      ...(await Promise.all(
        ['PTS', 'REB', '+/-'].map(async (name) => (await heading(name).boundingBox()).x),
      )),
      (await boxScore.boundingBox()).height,
    ];
    await expect(row).toContainText('36:00');
    const inGame = await measure();

    await page.getByRole('button', { name: 'Season averages' }).click();
    await expect(heading('GP')).toBeVisible();
    await expect(row).toContainText('31.0');
    // The two views lie on top of each other until the new one has its data.
    await expect(boxScore.getByRole('table')).toHaveCount(2);
    expect(await measure()).toEqual(inGame);

    await page.getByRole('button', { name: 'This game' }).click();
    await expect(row).toContainText('36:00');

    // On a phone, the columns scrolled to stay in view.
    await page.setViewportSize({ width: 390, height: 844 });
    const scroller = boxScore.locator('.scrollFrameContent');
    // Phones show one team at a time; the page takes a moment to change to that.
    await expect(scroller).toHaveCount(1);
    await scroller.evaluate((node) => {
      node.scrollLeft = 120;
    });
    const views = page.getByRole('group', { name: 'Stats shown' });
    await views.getByRole('button', { name: 'Season' }).click();
    await expect(boxScore).toContainText('31.0');
    await expect.poll(() => scroller.evaluate((node) => node.scrollLeft)).toBe(120);
  });

  test('an upcoming game compares its two teams @smoke', async ({ page }) => {
    await mockSeasonData(page);
    const id = '2025-10-30-gsw-phi';
    const game = { id, starttime: '2025-10-30T23:00:00Z', awayteam: 'GSW', hometeam: 'PHI' };
    const upcoming = { ...game, status: '7:00 pm ET', awayscore: null, homescore: null };
    await page.route('**/schedule/2025-10-30.json.gz*', (route) =>
      route.fulfill({ json: [{ ...SMOKE_SCHEDULE[0], ...upcoming }] }),
    );
    await page.route(`**/data/gamepack/${id}.json.gz*`, (route) =>
      route.fulfill({ status: 403, body: '' }),
    );
    await page.goto(`/${id}`);
    const score = page.getByRole('region', { name: 'Game score' });
    await expect(score).toContainText('7:00 pm ET');
    await expect(score).not.toContainText('--');

    const comparison = page.getByRole('table', { name: 'GSW and PHI this season' });
    await expect(comparison.getByRole('row', { name: /^PHI/ })).toContainText('1-0');
    await expect(page.getByText('PHI leads the season series 1-0')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent rotations' })).toBeVisible();
    // The chart's own control sits in the heading over it.
    await page
      .getByRole('group', { name: 'Stats beside the chart' })
      .getByRole('button', { name: 'All' })
      .click();
    await expectNoSeriousAccessibilityViolations(page);

    // Phones have the teams side by side.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(comparison.getByRole('row', { name: /W-L/ })).toHaveText('0-1W-L1-0');
    await expectNoSeriousAccessibilityViolations(page);
  });

  test('game labels fit, short or full, on wide and narrow charts @smoke', async ({ page }) => {
    await mockSeasonData(page);
    const label = page
      .locator('.scLabel')
      .filter({ has: page.locator('a') })
      .first();
    const clippedBy = () => label.evaluate((node) => node.scrollWidth - node.clientWidth);
    const showShort = page.getByRole('button', { name: 'Short labels' });
    const showFull = page.getByRole('button', { name: 'Full labels' });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/players/${MAXEY.id}/${SEASON}`);
    await expect(label).toContainText('110');
    expect(await clippedBy()).toBe(0);
    await showShort.click();
    await expect(label).toHaveText('10/28GSW');
    expect(await clippedBy()).toBe(0);
    await showFull.click();

    // Full labels on a wide chart don't bring them to a narrow one, which has its own choice.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(label).toHaveText('10/28GSW');
    expect(await clippedBy()).toBe(0);
    await showFull.click();
    await expect(label).toContainText('110');
    expect(await clippedBy()).toBe(0);
  });

  test('season charts start after their labels with any stats shown @smoke', async ({ page }) => {
    await mockSeasonData(page);
    await page.goto(`/players/${MAXEY.id}/${SEASON}`);
    const row = page
      .locator('.scRow')
      .filter({ has: page.locator('a') })
      .first();
    const expectSideBySide = async () => {
      const label = await row.locator('.scLabel').boundingBox();
      const track = await row.locator('.scTrack').boundingBox();
      expect(track.x).toBeGreaterThanOrEqual(label.x + label.width);
      expect(track.y).toBeLessThan(label.y + label.height);
    };
    for (const stats of ['All', 'Main', 'None']) {
      const button = page.getByRole('button', { name: stats, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expectSideBySide();
    }
    // A chart drawn without stats from the start, as the choice is remembered.
    await page.reload();
    await expect(row).toBeVisible();
    await expect(row.locator('.scCell')).toHaveCount(0);
    await expectSideBySide();
  });

  test('season pages have no serious axe violations @smoke', async ({ page }) => {
    await mockSeasonData(page);
    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      for (const path of [
        `/teams/${SEASON}`,
        `/teams/PHI/${SEASON}`,
        `/players/${SEASON}`,
        `/players/${MAXEY.id}/${SEASON}`,
        '/days/2025-10-28',
      ]) {
        await page.goto(path);
        await expect(
          page
            .locator('.appMain')
            .getByText(/Maxey|76ers|PHI/)
            .filter({ visible: true })
            .first(),
        ).toBeVisible();
        await expectNoSeriousAccessibilityViolations(page);
      }
    }
  });

  test('dark mode preference persists after reload @smoke', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);

    const toggle = page.locator('.dark-mode-toggle');
    await expect(toggle).toBeVisible();

    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme'),
    );
    await toggle.click();

    const toggledTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme'),
    );
    expect(toggledTheme).not.toBe(initialTheme);

    await page.reload();
    await waitForAppReady(page);

    await expect
      .poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-theme')), {
        timeout: 5000,
      })
      .toBe(toggledTheme);

    await expect
      .poll(async () => page.evaluate(() => localStorage.getItem('darkMode')))
      .not.toBeNull();
  });
});
