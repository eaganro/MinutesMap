# Pi poller

The Raspberry Pi runs production NBA ingest. `run_poller.py` imports
`functions/nba-game-poller/nba_game_poller/poller.py`. The runner schedules the
first poll using `prepare_kickoff` and continues until `poll_once` reports no games
remain. On days without a schedule it checks again every hour.

The runner fetches NBA feeds with curl, uploads processed data to S3 and handles
captions in a background thread. S3 events trigger the WebSocket updates.

| Task | Schedule |
|---|---|
| Daily manager and season sweep | At startup and daily at 11:00 UTC |
| Reconciliation | Hourly, covering four days back and seven days ahead |
| Game polling | Every 30 seconds from first tip until all games finish (15 with two Pis taking turns) |

## Second Pi

A second Pi at another home can take over when the first one can't work. `role.env`, next to
`secrets.env`, says which is which: `POLLER_ID=main` or `POLLER_ID=backup`. Without it a Pi works
alone, as before.

- Each Pi writes its own item in the DynamoDB table `PollerStatus` every 5 seconds and reads the
  other's. They don't connect to each other.
- The main Pi always runs. It never waits for the table, and carries on if it can't reach it.
- The backup takes over after 40 seconds without a sign of life from the main one, or when the NBA
  refuses the main one two checks in a row and lets the backup through. It stops within about 10
  seconds of the main one being back, after finishing the round it is in.
- `POLLER_TURNS=true` on the main Pi makes the two take turns while games are on: the main one polls
  at :00 and :30, the backup at :15 and :45. The backup then only refreshes live games, and writes
  with `If-Match`, so it can't put old data over newer. Finals, captions, season files and the daily
  jobs stay with the main one.

`pi/setup_backup.sh` creates the table, the backup's IAM user and its email alarms.

The [archived relay](../archive/relay/README.md) conflicts with the poller service. Starting it stops production polling.

## Deploys

`pi/deploy.sh` deploys from git: it fast-forwards the Pi's checkout to `origin/main` and copies the
poller from there, so only pushed commits go live. `minutesmap-autodeploy.timer` runs
`pi/auto_deploy.sh` every minute. When the poller or its Pi deployment files change, the timer
waits for **Jobs & Pi tests** to pass. Changes under `functions/` also require **Backend & Infra**.
The timer rechecks failed runs after ten minutes or when a new relevant commit arrives.
It deploys the revision it checked and restarts the service if running, including during games
(a restart pauses polling for about 15 seconds). Changes to `jobs/` alone run tests without
restarting the poller.

## Monitoring

The runner publishes a heartbeat to CloudWatch every minute, and `pi/setup_alerts.sh` creates email
alarms for a stopped Pi (within an hour, or 3 minutes during games) and for NBA feed errors. Everything
stays inside CloudWatch's and SNS's always-free tiers.

Setup, credentials, and day-to-day commands are in the private operations notes
(`private/OPS.md`, not in this repo).

## Tests

```bash
source functions/.venv/bin/activate && python -m pytest -q pi
```
