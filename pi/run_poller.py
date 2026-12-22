#!/usr/bin/env python3
"""Run NBA ingest on the Pi with in-process scheduling and background captions.

POLLER_ID makes it one of two: "main" always runs, and "backup" waits elsewhere to take over
when the main one goes quiet or is refused by the NBA (see README.md, "Second Pi").
"""

import argparse
import os
import signal
import socket
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

TICK_SECONDS = 30
RECONCILE_SECONDS = 3600
MANAGER_HOUR_UTC = 11
# From this hour (US Eastern) the site lands on today's date, before the first tip.
LANDING_SWITCH_HOUR_ET = 15
READY_HOSTS = ("cdn.nba.com", "s3.us-east-1.amazonaws.com")
TIME_SYNC_MARKER = "/run/systemd/timesync/synchronized"  # created by systemd-timesyncd
HEARTBEAT_SECONDS = 60
FEED_CONFIRM_SECONDS = 10  # after a first refusal, which may be a one-off
FEED_RECHECK_SECONDS = 25  # while refused, so every tick
REFUSALS_TO_SWITCH = 2  # in a row, before leaving the games to the backup
IDLE_FEED_CHECK_SECONDS = 600  # on a waiting backup
# How long a step may run before the runner counts as stuck. A game round is normally done in
# seconds; the daily jobs go through the whole season.
ROUND_LIMIT_SECONDS = 120
JOB_LIMIT_SECONDS = 900
# With two pollers taking turns, each one's rounds start 15 seconds after the other's.
TURN_OFFSET_SECONDS = 15
TURN_WINDOW_SECONDS = 8
GAME_WINDOW_MARGIN_SECONDS = 3600  # tighten alerting this long before the first tip
METRIC_NAMESPACE = "MinutesMap/PiPoller"  # alarms: pi/setup_alerts.sh
GAME_TIME_ALARM = "MinutesMap-Pi-Down-GameTime"
# Small and always present, unlike a game's feeds, which return 403 until shortly before tip.
SCOREBOARD_URL = "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json"

DEFAULT_POLLER_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "nba-game-poller")
REPO_POLLER_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "functions", "nba-game-poller")
# When the last season sweep finished, so a restart skips it if today's daily run already happened.
SWEEP_MARKER = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".last-season-sweep")


def log(message):
    print(f"{datetime.now().strftime('%H:%M:%S')} {message}", flush=True)


def next_manager_time(now):
    current = datetime.fromtimestamp(now, timezone.utc)
    run = current.replace(hour=MANAGER_HOUR_UTC, minute=0, second=0, microsecond=0)
    if run <= current:
        run += timedelta(days=1)
    return run.timestamp()


def network_and_clock_ready(hosts=READY_HOSTS, marker=TIME_SYNC_MARKER):
    if os.path.isdir(os.path.dirname(marker)) and not os.path.exists(marker):
        return False
    for host in hosts:
        try:
            socket.create_connection((host, 443), timeout=5).close()
        except OSError:
            return False
    return True


def wait_until_ready(check=network_and_clock_ready, sleep=time.sleep, interval=15):
    """After a power cut the service can start before Wi-Fi and NTP; the manager would
    then find no games and nothing would poll until the next day's run."""
    waited = 0
    while not check():
        if waited % 120 == 0:
            log("Waiting for network and clock sync...")
        sleep(interval)
        waited += interval
    if waited:
        log(f"Network and clock ready after {waited}s.")


def load_poller(poller_dir, bucket):
    os.environ["DATA_BUCKET"] = bucket
    sys.path.insert(0, poller_dir)
    from nba_game_poller import poller
    return poller


def scoreboard_reachable(poller):
    data, _ = poller.fetch_nba_data(SCOREBOARD_URL)
    return data is not None


class FeedCheck:
    """Counts how many checks of the NBA scoreboard feed in a row were refused, which catches
    the NBA blocking this connection. It checks at once when a game's files stop loading, and
    again soon after a first refusal. `failed_fetches` returns a running count of those files."""

    def __init__(self, probe, failed_fetches=lambda: 0):
        self.probe = probe
        self.failed_fetches = failed_fetches
        self.failed_before = failed_fetches()
        self.refusals = 0
        self.refused_since = None
        self.next_at = 0
        self.checked_at = 0

    @property
    def is_refused(self):
        return self.refusals >= REFUSALS_TO_SWITCH

    def refused_minutes(self, now):
        """0 when fine, else counts up from 1, however often it checks."""
        return 1 + int((now - self.refused_since) // 60) if self.refusals else 0

    def update(self, now, every=HEARTBEAT_SECONDS):
        failed = self.failed_fetches()
        if now < self.next_at and (failed == self.failed_before or self.refusals):
            return
        self.failed_before = failed
        try:
            is_ok = self.probe()
        except Exception:
            is_ok = False
        self.checked_at = now
        if is_ok:
            self.refusals = 0
            self.next_at = now + every
        else:
            if not self.refusals:
                self.refused_since = now
            self.refusals += 1
            if not self.is_refused:
                self.next_at = now + FEED_CONFIRM_SECONDS
            else:  # a waiting backup has no need to keep asking
                self.next_at = now + (FEED_RECHECK_SECONDS if every == HEARTBEAT_SECONDS else every)
            log(f"NBA scoreboard check refused ({self.refusals} in a row).")

    def reset(self):
        self.refusals = 0
        self.next_at = 0


class Heartbeat:
    """Publishes a CloudWatch heartbeat every minute for the alarms in pi/setup_alerts.sh, which
    email when it stops. The game-time alarm (a few minutes of silence) is only armed in the game
    window; the always-on alarm waits an hour. In the window it also reports refused feed checks."""

    def __init__(self, cloudwatch, feed):
        self.cloudwatch = cloudwatch
        self.feed = feed
        self.game_alarm_armed = None  # unknown at start-up
        self.next_at = 0

    def update(self, now, in_game_window):
        if self.game_alarm_armed != in_game_window:
            toggle = self.cloudwatch.enable_alarm_actions if in_game_window else self.cloudwatch.disable_alarm_actions
            try:
                toggle(AlarmNames=[GAME_TIME_ALARM])
                self.game_alarm_armed = in_game_window
                log(f"Game-time alarm {'armed' if in_game_window else 'disarmed'}.")
            except Exception as exc:
                log(f"Game-time alarm update failed: {exc!r}")
        metrics = {"Heartbeat": 1}
        if in_game_window:
            metrics["NbaFeedRefused"] = self.feed.refused_minutes(now)
        self.publish(now, metrics)

    def publish(self, now, metrics):
        if now < self.next_at:
            return
        self.next_at = now + HEARTBEAT_SECONDS
        try:
            self.cloudwatch.put_metric_data(Namespace=METRIC_NAMESPACE, MetricData=[
                {"MetricName": name, "Value": value, "Unit": "Count"} for name, value in metrics.items()
            ])
        except Exception as exc:
            log(f"Heartbeat failed: {exc!r}")


class PiRunner:
    def __init__(self, poller, caption_executor=None, sweep_marker=None, last_sweep_at=None):
        self.poller = poller
        self.sweep_marker = sweep_marker
        self.last_sweep_at = max(filter(None, (read_timestamp(sweep_marker), last_sweep_at)), default=None)
        self.busy_until = time.monotonic() + ROUND_LIMIT_SECONDS
        self.sweep_due = False
        self.polling = False
        self.kickoff_at = None
        self.done_date = None  # NBA date whose games all finished
        self.next_manager_at = 0  # run the manager at start-up
        self.next_reconcile_at = 0
        self.landing_date = None  # NBA date init.json was last moved to before tip
        self.captions = caption_executor or ThreadPoolExecutor(max_workers=1)

    @property
    def is_stuck(self):
        return time.monotonic() > self.busy_until

    def take_over_polling(self, now):
        """Joins a day whose games are on: polls first and runs the manager a minute later."""
        self.enable()
        self.next_manager_at = now + 60
        self.next_reconcile_at = now + RECONCILE_SECONDS

    def manage(self, now):
        tip = self.poller.prepare_kickoff(now, enqueue_caption=self.enqueue_caption)
        if tip is not None:
            self.kickoff_at = tip
            if tip > now:
                log(f"Kickoff scheduled for {datetime.fromtimestamp(tip, timezone.utc).isoformat()}.")

    def poll(self):
        if not self.poller.poll_once(enqueue_caption=self.enqueue_caption):
            self.disable()

    def enable(self):
        if not self.polling:
            log("Polling enabled.")
        self.polling = True
        self.kickoff_at = None

    def disable(self):
        if self.polling:
            log("Polling disabled.")
        self.polling = False
        self.done_date = self.poller.get_nba_date()

    def enqueue_caption(self, *, game_key, latest_closed_period, status_text="", flow_payload=None, box_payload=None):
        payload = {
            "gameKey": game_key,
            "closedThrough": latest_closed_period,
            "status": status_text or "",
        }
        # The worker starts before this poll uploads the gamepack, so hand it the fresh data.
        if isinstance(flow_payload, dict):
            payload["flow"] = flow_payload
        if isinstance(box_payload, dict):
            payload["box"] = box_payload
        self.captions.submit(self._run_caption, payload)
        return True

    def _run_caption(self, payload):
        try:
            self.poller.caption_worker_logic(payload)
        except Exception as exc:
            log(f"Caption worker failed for {payload['gameKey']}: {exc!r}")

    def in_game_window(self, now):
        if self.polling:
            return True
        return self.kickoff_at is not None and now >= self.kickoff_at - GAME_WINDOW_MARGIN_SECONDS

    def tick(self, now=None):
        now = time.time() if now is None else now
        if now >= self.next_manager_at:
            self._step("manager", self.manage, now)
            # Daily, after this tick's poll so it never delays polling. At start-up only if
            # today's daily run was missed, so restarts get back to polling quickly.
            last_daily_run = next_manager_time(now) - 86400
            self.sweep_due = self.last_sweep_at is None or self.last_sweep_at < last_daily_run
            self.next_manager_at = next_manager_time(now)
            self.next_reconcile_at = now + RECONCILE_SECONDS
        elif now >= self.next_reconcile_at:
            if self.polling or self.kickoff_at is not None or self.done_date == self.poller.get_nba_date():
                self._step("reconcile", self.poller.reconcile_recent_schedule, enqueue_caption=self.enqueue_caption)
            else:
                # Nothing polling or scheduled yet today: rerun the manager in case an earlier
                # run missed games (feed or S3 outage) or games were added since.
                self._step("manager", self.manage, now)
            self.next_reconcile_at = now + RECONCILE_SECONDS

        today = self.poller.get_nba_date()
        if (
            self.landing_date != today
            and datetime.fromtimestamp(now, self.poller.ET_ZONE).hour >= LANDING_SWITCH_HOUR_ET
        ):
            if self._step("landing date", lambda: self.poller.advance_init_date_before_tip(today)):
                self.landing_date = today

        if self.kickoff_at is not None and now >= self.kickoff_at:
            self.enable()
        if self.polling:
            self._step("poller", self.poll)
        if self.sweep_due:
            self.sweep_due = False
            if self._step("season sweep", self.poller.reconcile_season_schedule, enqueue_caption=self.enqueue_caption):
                self.last_sweep_at = now
                write_timestamp(self.sweep_marker, now)

    def _step(self, name, fn, *args, **kwargs):
        self.busy_until = time.monotonic() + (ROUND_LIMIT_SECONDS if name == "poller" else JOB_LIMIT_SECONDS)
        try:
            fn(*args, **kwargs)
            return True
        except Exception as exc:  # keep the loop alive; the next tick retries
            log(f"{name} failed: {exc!r}")
            return False
        finally:
            self.busy_until = time.monotonic() + ROUND_LIMIT_SECONDS


class BackupRunner:
    """Waits for the main poller to need help. What it does is decided again every few seconds,
    so it stops soon after the main one is back, once the round it is in has finished."""

    def __init__(self, link, feed, poller, make_runner):
        self.link = link
        self.feed = feed
        self.poller = poller
        self.make_runner = make_runner
        self.duty = "wait"
        self.runner = None  # while in charge
        self.next_round_at = 0

    def status(self):
        if self.runner and self.runner.is_stuck:
            return None
        return {"feedOk": not self.feed.is_refused, "inCharge": self.runner is not None}

    def step(self, now):
        """Does what is due and returns how many seconds to wait."""
        self.feed.update(now, IDLE_FEED_CHECK_SECONDS if self.duty == "wait" else HEARTBEAT_SECONDS)
        duty = self.link.backup_duty(lambda: self.is_feed_ok(now))
        if duty != self.duty:
            self.switch(duty, now)
        if duty == "wait":
            return 2
        if now >= self.next_round_at:
            if duty == "all":
                self.next_round_at = now + TICK_SECONDS
                self.runner.tick(now)
            else:
                self.next_round_at = next_turn(now, TURN_OFFSET_SECONDS)
                try:
                    self.poller.poll_live_games(window_seconds=TURN_WINDOW_SECONDS)
                except Exception as exc:
                    log(f"Turn failed: {exc!r}")
        return min(2, max(0.5, self.next_round_at - time.time()))

    def is_feed_ok(self, now):
        if self.duty != "wait":
            return not self.feed.is_refused
        # Before helping out, look again rather than rely on a check from minutes ago.
        if now - self.feed.checked_at >= HEARTBEAT_SECONDS:
            self.feed.next_at = now
            self.feed.update(now)
        return self.feed.refusals == 0

    def switch(self, duty, now):
        silent = self.link.silent_seconds
        log(f"Backup: from {self.duty} to {duty} (main last seen {silent:.0f}s ago, "
            f"feed {'ok' if self.link.other.get('feedOk', True) else 'refused'}).")
        self.duty = duty
        self.release()
        if duty == "all":
            main = self.link.other
            self.runner = self.make_runner(main.get("sweepAt"))
            if main.get("polling"):
                self.runner.take_over_polling(now)
            self.next_round_at = now
        elif duty == "turns":
            self.next_round_at = next_turn(now, TURN_OFFSET_SECONDS)

    def release(self, wait=False):
        if self.runner:
            self.runner.captions.shutdown(wait=wait)
            self.runner = None


def next_turn(now, offset=0):
    """The next :00 or :30, plus the offset."""
    return ((now - offset) // TICK_SECONDS + 1) * TICK_SECONDS + offset


def read_timestamp(path):
    try:
        with open(path) as handle:
            return float(handle.read().strip())
    except (TypeError, OSError, ValueError):
        return None


def write_timestamp(path, value):
    if not path:
        return
    try:
        with open(path, "w") as handle:
            handle.write(f"{value:.0f}\n")
    except OSError as exc:
        log(f"Could not write {path}: {exc!r}")


def run_loop(runner, stop, heartbeat=None, once=False, *, feed=None, link=None, takes_turns=False):
    """Tick every TICK_SECONDS until stop is set, then let queued captions finish. A game's
    final caption has no later request to backfill it, so a restart must not cut it off."""
    was_covered = False
    while not stop.is_set():
        started = time.time()
        # Refused by the NBA with a backup that isn't: leave it the games, and keep checking.
        covered = bool(link and feed.is_refused and link.can_other_cover)
        if covered != was_covered:
            log("Refused by the NBA; leaving the games to the backup." if covered else "Polling again.")
            was_covered = covered
        if not covered:
            runner.tick(started)
        runner.busy_until = time.monotonic() + ROUND_LIMIT_SECONDS
        now = time.time()
        in_game_window = runner.in_game_window(now)
        if feed:
            if in_game_window:
                feed.update(now)
            else:
                feed.reset()
        if heartbeat:
            heartbeat.update(now, in_game_window)
        if once:
            break
        # A second on, as a wait can end just before the turn it was for.
        next_at = next_turn(started + 1) if takes_turns else started + TICK_SECONDS
        if feed and feed.refusals == 1 and feed.next_at < next_at:
            stop.wait(max(0, feed.next_at - time.time()))
            if not stop.is_set():
                feed.update(time.time())
        stop.wait(max(1.0, next_at - time.time()))
    runner.captions.shutdown(wait=True)


def run_backup_loop(backup, stop, heartbeat=None):
    while not stop.is_set():
        wait = backup.step(time.time())
        if heartbeat:
            heartbeat.publish(time.time(), {
                "BackupHeartbeat": 1,
                "BackupInCharge": int(backup.runner is not None),
                "BackupFeedRefused": backup.feed.refused_minutes(time.time()),
            })
        stop.wait(wait)
    backup.release(wait=True)


def aws_client(service, **config):
    import boto3
    from botocore.config import Config
    region = os.environ.get("AWS_REGION", "us-east-1")
    return boto3.client(service, region_name=region, config=Config(**config) if config else None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", default="roryeagan.com-nba-processed-data")
    parser.add_argument("--poller-dir", default=None, help="directory containing the nba_game_poller package")
    parser.add_argument("--once", action="store_true", help="run a single tick and exit")
    args = parser.parse_args()
    poller_id = os.environ.get("POLLER_ID", "").strip()

    poller_dir = args.poller_dir or (DEFAULT_POLLER_DIR if os.path.isdir(DEFAULT_POLLER_DIR) else REPO_POLLER_DIR)
    wait_until_ready()
    poller = load_poller(poller_dir, args.bucket)
    stop = threading.Event()

    def request_stop(signum, frame):
        log("Stopping after the current tick and any caption in progress.")
        stop.set()

    signal.signal(signal.SIGTERM, request_stop)
    cloudwatch = aws_client("cloudwatch") if os.environ.get("CLOUDWATCH_HEARTBEAT") == "true" else None

    def make_runner(last_sweep_at=None):
        return PiRunner(poller, sweep_marker=SWEEP_MARKER, last_sweep_at=last_sweep_at)

    def make_link(status):
        from nba_game_poller.poller_link import PollerLink
        client = aws_client("dynamodb", connect_timeout=3, read_timeout=3, retries={"total_max_attempts": 1})
        return PollerLink(client, poller_id, status, log=log)

    from nba_game_poller import nba_api
    feed = FeedCheck(lambda: scoreboard_reachable(poller), lambda: nba_api.failed_refetches)
    log(f"Running the NBA poller pipeline from {poller_dir} against s3://{args.bucket}"
        + (f" as {poller_id}" if poller_id else ""))
    if poller_id == "backup":
        backup = BackupRunner(None, feed, poller, make_runner)
        backup.link = make_link(backup.status)
        backup.link.start(stop)
        run_backup_loop(backup, stop, Heartbeat(cloudwatch, feed) if cloudwatch else None)
        return

    runner = make_runner()
    takes_turns = poller_id == "main" and os.environ.get("POLLER_TURNS") == "true"
    if takes_turns:
        poller.POLL_WINDOW_SECONDS = TURN_WINDOW_SECONDS
    link = None
    if poller_id == "main":
        link = make_link(lambda: None if runner.is_stuck else {
            "feedOk": not feed.is_refused,
            "polling": runner.polling,
            "turns": takes_turns,
            "sweepAt": runner.last_sweep_at,
        })
        link.start(stop)
    heartbeat = Heartbeat(cloudwatch, feed) if cloudwatch else None
    run_loop(runner, stop, heartbeat, once=args.once, feed=feed, link=link, takes_turns=takes_turns)


if __name__ == "__main__":
    main()
