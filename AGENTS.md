# AGENTS.md

Repository instructions for coding agents working in this project.

## Repository map
- `front/`: Vite + React client, Playwright E2E tests, static-page build script.
- `functions/`: shared NBA processing code, AWS Lambda code (Python + TypeScript), pytest + vitest tests.
- `jobs/`: Utility/backfill scripts (Node + Python) that can read/write AWS data.
- `archive/relay/`: retired feed mirror and its tests. Production fetches NBA feeds directly.
- `pi/`: runs the whole NBA poller pipeline on a Raspberry Pi (see `pi/README.md`).
- `terraform/`: AWS infrastructure definitions and deployment wiring.

## General rules
- Keep changes focused and minimal.
- Prefer targeted tests for changed areas before broad suites.
- Do not commit secrets, private endpoints, or credentials.
- This repository is public. Keep hostnames, where credentials live, and other operational notes out of
  tracked files; they belong in `private/` (gitignored).
- Do not revert unrelated local changes.
- Use `rg`/`rg --files` for fast code search.

## Local environment
- Node.js 22.12+ (matches CI; vitest 5 requires it).
- Python 3.11+ for Lambda Python tests.
- Terraform 1.x for infra validation.
- Use the project virtual environment for Python in `functions/`:
  - `source functions/.venv/bin/activate`
- Prefer module execution style for Python:
  - `python -m pytest ...`
  - `python -m py_compile ...`

## Install commands
- Frontend deps: `npm --prefix front ci`
- Lambda TS deps: `npm --prefix functions ci`
- Jobs deps: `npm --prefix jobs ci`
- Python test deps (in venv): `source functions/.venv/bin/activate && python -m pip install -r functions/requirements-dev.txt`

## Change-to-test mapping
Run the smallest relevant checks first.

- Python Lambda changes (`functions/**/*.py`):
  - `source functions/.venv/bin/activate && python -m pytest -q functions/tests/<test_file>.py`
- Poller package changes (`functions/nba-game-poller/**`):
  - `source functions/.venv/bin/activate && python -m pytest -q functions/tests/test_nba_game_poller_processing.py`
  - `source functions/.venv/bin/activate && python -m pytest -q functions/tests/test_nba_game_poller_helpers.py`
  - `source functions/.venv/bin/activate && python -m pytest -q functions/tests/test_nba_game_poller.py`
- TypeScript Lambda/shared changes (`functions/**/*.ts`):
  - `npm --prefix functions run test -- tests/<file>.test.ts`
- Frontend UI/behavior changes (`front/src/**`):
  - `npm --prefix front test -- --list` (quick sanity on test discovery)
  - `npm --prefix front test -- e2e/app.spec.js --project=chromium -g "<pattern>"`
- Infra changes (`terraform/**`):
  - `terraform -chdir=terraform fmt <touched_file>.tf` (target only changed files)
  - `terraform -chdir=terraform validate` (run when local provider plugins are available; otherwise note skip and rely on CI)

## Sandbox notes (Codex/agents)
- In restricted sandboxes, frontend dev server/E2E commands may fail with:
  - `Error: listen EPERM: operation not permitted 127.0.0.1:5173`
  - `Process from config.webServer was not able to start. Exit code: 1`
- If this occurs, rerun the frontend command with escalated permissions (outside sandbox network restrictions).
- Commands that may need escalation:
  - `npm --prefix front run dev`
  - `npm --prefix front test`
  - `npm --prefix front test -- --project=chromium -g "<pattern>"`

## Build commands
- Frontend production build (local): `npm --prefix front run build`
- Rebuild TypeScript Lambda bundles: `npm --prefix functions run build:lambdas`

## Production ingest
- Production ingest runs on the Pi. Its runner imports `functions/nba-game-poller/nba_game_poller/poller.py`.
- Pushes to `main` that change the poller are deployed to the Pi automatically once CI has passed (`pi/auto_deploy.sh`), including during live games. Do not deploy or restart it by hand after a push.
- Operational notes (hosts, logs, credentials, alerts, mode switching) are not in this public repo. If `private/OPS.md` exists, read it before changing or deploying `pi/`, `archive/relay/` or `functions/nba-game-poller/`.

## Generated artifacts
- Do not hand-edit generated Lambda bundle files:
  - `functions/gameDateUpdates/lambda_function.js`
  - `functions/ws-sendGameUpdate-handler/lambda_function.js`
- If their `.ts` sources change, regenerate with:
  - `npm --prefix functions run build:lambdas`

## Environment variables and config
- Frontend local env template: `front/.env.example`
  - `VITE_WS_LOCATION`
  - `VITE_PREFIX`
  - `VITE_ASSET_PREFIX`
- Python/AWS scripts often default to `us-east-1`; check script args before overriding.

## CloudFront costs

- For data repairs and backfills, verify writes directly in S3 and let cached
  copies expire naturally. Do not issue one invalidation per changed file.
- Approval to publish data does not authorize cache invalidations. If an
  immediate refresh is needed, first report the proposed path count, cache
  impact and estimated additional cost, then obtain separate explicit approval.
  Count paths across all batches. Do not assume any free allowance remains.
- Check for automatic invalidations in scripts and workflows before running
  them. Flag any bulk invalidation before triggering it.

## High-risk commands (explicit confirmation required)
These can modify production infra/data or trigger deploys. Do not run automatically.

- `terraform -chdir=terraform apply` (or any non-read-only terraform apply/destroy/import/state command)
- `npm --prefix front run build:prod:upload`
- `npm --prefix front run sync:static`
- `npm --prefix front run sync:index`
- Jobs/scripts that write to AWS resources (S3, DynamoDB, CloudFront invalidation), including:
  - `jobs/pollingGetData.js`
  - `jobs/getFullSchedule.js`
  - `jobs/backfill_gamepack.py` with upload options
  - `jobs/process_gameid.py --upload`

## Git hygiene
- Keep commit messages neutral and low-key.
- Include only files relevant to the task.
- In final handoff, list:
  - Files changed
  - Commands/tests run
  - Any commands intentionally not run
