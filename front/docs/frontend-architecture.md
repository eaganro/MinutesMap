# Frontend Architecture Notes

## Data Layer (`front/src/data`)
- `apiClient.js`: fetch wrapper and status classification (`success`, `not-available`, error classes).
- `gamepackAdapter.js`: gamepack payload shape detection and normalization (`box`/`flow`, `v2`, `schemaVersion=1`).
- `scheduleAdapter.js`: schedule list normalization and `init.json` state normalization.

These modules are pure or near-pure and are the only place where payload-shape coercion should happen.

## Hook Layer (`front/src/components/hooks`)
- `useGameData`: orchestrates game/schedule loading state and delegates payload normalization to adapters.
- `useScheduleState`: owns selected date/bootstrap behavior and delegates init payload handling to adapters.
- `useGamePackSync`: coordinates schedule/gamepack fetch timing and dedupe behavior.

Hooks should focus on UI state transitions, not raw payload-shape branching.

## Style Tokens
- Shared layout tokens are defined in `front/src/styles/_layoutTokens.scss`.
- Runtime CSS custom properties are exposed from `front/src/theme.scss`.
- Component SCSS should use layout tokens (via CSS vars or shared Sass variables) instead of repeating hardcoded widths/padding/breakpoints.

## Pages and routing (`front/src/routing`, `front/src/pages`)
- `routes.js` is the one place that reads and builds paths: `/teams`, `/teams/PHI`, `/players`, `/players/{id}-{name}`, with an optional season at the end of team and player paths. Everything else belongs to the game page (`App.jsx`), which manages its own URL, including `/days/{date}`: a day's top performances, shown in place of a game under the same schedule.
- Views change through `ViewSwitch`: the one on screen stays, dimming if the wait is long, while the next loads out of sight, and they swap in one step. `useAsyncData` holds the swap until its first data is in; use `HoldView` or `useHoldView` for anything else a view needs first. Scrolling waits for the swap too (`applyPendingScroll` in `router.js`).
- `AppShell.jsx` renders the shared header and footer around the game page or the lazily loaded season pages.
- `components/SeasonChart` draws season rows on the game chart's clock; the team and player pages, the matchup preview and the top performances share it.

## Season data (`front/src/data/seasonData.js`, `front/src/domain/season`)
- Team and player pages read the season files the poller writes for each team and player.
- A team's rotation comes from `stints` in its season file (when each player checked in and out). Games whose rows have none, from before the poller wrote them, are read from their gamepacks.
- Standings, league ranks, the player table and search read the league index (`/data/pages/league/{season}.json.gz`), a projection of the 30 team files. Without one, the site builds it from those files.
- `domain/season/leagueIndex.js` and `nba_game_poller/league_index.py` must produce the same index. Both are tested against `functions/tests/fixtures/league_index.json`.
