import sys
import threading
from datetime import datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import run_poller
from run_poller import BackupRunner, FeedCheck, PiRunner, next_manager_time

NOW = datetime(2026, 10, 6, 15, 0, tzinfo=timezone.utc).timestamp()  # 11:00 ET


class InlineExecutor:
    def submit(self, fn, *args):
        fn(*args)


class ThreadlessCaptions(InlineExecutor):
    def shutdown(self, wait=True):
        pass


def fake_poller(**overrides):
    calls = []
    poller = SimpleNamespace(calls=calls)
    poller.prepare_kickoff = lambda now, **kwargs: calls.append("manager")
    poller.reconcile_recent_schedule = lambda **kwargs: calls.append("reconcile")
    poller.reconcile_season_schedule = lambda **kwargs: calls.append("season")
    poller.poll_once = lambda **kwargs: calls.append("poll") or True
    poller.caption_worker_logic = lambda event: calls.append(("caption", event))
    poller.get_nba_date = lambda: "2026-10-06"
    poller.ET_ZONE = ZoneInfo("America/New_York")
    poller.advance_init_date_before_tip = lambda today: True
    for name, value in overrides.items():
        setattr(poller, name, value)
    return poller


def test_manager_runs_at_start_and_enables_polling_for_started_games():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    poller.prepare_kickoff = lambda now, **kwargs: poller.calls.append("manager") or now
    runner.tick(NOW)
    assert poller.calls == ["manager", "poll", "season"]
    assert runner.next_manager_at == datetime(2026, 10, 7, 11, tzinfo=timezone.utc).timestamp()


def test_kickoff_waits_for_first_tip():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    tip = datetime.fromtimestamp(NOW + 3600, timezone.utc)
    poller.prepare_kickoff = lambda now, **kwargs: tip.timestamp()
    runner.tick(NOW)
    assert not runner.polling
    runner.tick(NOW + 3600)
    assert runner.polling and poller.calls[-1] == "poll"


def test_polling_stops_when_no_games_remain():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    runner.next_manager_at = runner.next_reconcile_at = NOW + 10_000
    runner.enable()
    poller.poll_once = lambda **kwargs: False
    runner.tick(NOW)
    assert not runner.polling


def test_hourly_reconcile_once_todays_games_are_done():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    runner.tick(NOW)
    runner.enable()
    runner.disable()  # all of today's games final
    poller.calls.clear()
    runner.tick(NOW + 1800)
    runner.tick(NOW + run_poller.RECONCILE_SECONDS)
    assert poller.calls == ["reconcile"]


def test_hourly_reconcile_while_kickoff_is_pending():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    tip = datetime.fromtimestamp(NOW + 5 * 3600, timezone.utc)
    poller.prepare_kickoff = lambda now, **kwargs: poller.calls.append("manager") or tip.timestamp()
    runner.tick(NOW)
    runner.tick(NOW + run_poller.RECONCILE_SECONDS)
    assert poller.calls == ["manager", "season", "reconcile"]


def test_manager_retries_hourly_when_nothing_was_scheduled():
    # e.g. the first run after a power cut found no schedule because S3 was unreachable
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    runner.tick(NOW)
    assert not runner.polling and runner.kickoff_at is None
    poller.prepare_kickoff = lambda now, **kwargs: poller.calls.append("manager") or now
    runner.tick(NOW + run_poller.RECONCILE_SECONDS)
    # The season sweep stays daily; only the manager retries.
    assert poller.calls[:4] == ["manager", "season", "manager", "poll"]


def test_season_sweep_runs_with_the_daily_manager():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    runner.tick(NOW)
    poller.calls.clear()
    runner.tick(runner.next_manager_at)
    assert poller.calls == ["manager", "season"]


def test_season_sweep_failure_does_not_stop_the_loop():
    def fail(**kwargs):
        raise RuntimeError("feed down")

    poller = fake_poller(reconcile_season_schedule=fail)
    runner = PiRunner(poller, InlineExecutor())
    poller.prepare_kickoff = lambda now, **kwargs: poller.calls.append("manager") or now
    runner.tick(NOW)
    assert poller.calls == ["manager", "poll"]


def test_wait_until_ready_polls_until_network_and_clock_are_up():
    results = iter([False, False, True])
    sleeps = []
    run_poller.wait_until_ready(check=lambda: next(results), sleep=sleeps.append, interval=15)
    assert sleeps == [15, 15]


def test_network_check_requires_time_sync_marker(tmp_path):
    marker = tmp_path / "timesync" / "synchronized"
    marker.parent.mkdir()
    assert not run_poller.network_and_clock_ready(hosts=(), marker=str(marker))
    marker.touch()
    assert run_poller.network_and_clock_ready(hosts=(), marker=str(marker))


def test_caption_requests_run_the_caption_worker():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    assert runner.enqueue_caption(game_key="g", latest_closed_period=2, status_text="Half")
    assert poller.calls == [("caption", {"gameKey": "g", "closedThrough": 2, "status": "Half"})]


def test_caption_requests_pass_the_fresh_flow_and_box():
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor())
    runner.enqueue_caption(game_key="g", latest_closed_period=4, status_text="Final",
                           flow_payload={"score": []}, box_payload={"teams": {}})
    assert poller.calls[0][1]["flow"] == {"score": []}
    assert poller.calls[0][1]["box"] == {"teams": {}}


def test_failures_do_not_stop_the_loop():
    def boom(now, **kwargs):
        raise RuntimeError("feed down")

    poller = fake_poller(prepare_kickoff=boom)
    runner = PiRunner(poller, InlineExecutor())
    runner.tick(NOW)  # no exception
    assert runner.next_manager_at > NOW


def test_next_manager_time_is_next_11_utc():
    assert next_manager_time(datetime(2026, 10, 6, 10, 59, tzinfo=timezone.utc).timestamp()) == \
        datetime(2026, 10, 6, 11, tzinfo=timezone.utc).timestamp()
    assert next_manager_time(datetime(2026, 10, 6, 11, 0, tzinfo=timezone.utc).timestamp()) == \
        datetime(2026, 10, 7, 11, tzinfo=timezone.utc).timestamp()


def test_load_poller_uses_curl_and_s3(monkeypatch):
    for name, value in (("AWS_ACCESS_KEY_ID", "testing"), ("AWS_SECRET_ACCESS_KEY", "testing"),
                        ("AWS_DEFAULT_REGION", "us-east-1")):
        monkeypatch.setenv(name, value)
    module = run_poller.load_poller(run_poller.REPO_POLLER_DIR, "test-bucket")
    from nba_game_poller.nba_api import fetch_nba_data_curl
    assert module.BUCKET == "test-bucket"
    assert module.fetch_nba_data is fetch_nba_data_curl
    assert module.s3_client.meta.service_model.service_name == "s3"


def test_runner_uses_real_poller_for_kickoff_captions_and_shutdown(monkeypatch):
    from unittest.mock import Mock

    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    module = run_poller.load_poller(run_poller.REPO_POLLER_DIR, "test-bucket")
    runner = PiRunner(module, InlineExecutor())
    live = {"id": "game", "starttime": "2026-10-06T11:00:00Z", "status": "Q1 10:00"}
    finished = dict(live, status="Final", play_etag="play", box_etag="box")
    monkeypatch.setattr(module, "get_nba_date", lambda: "2026-10-06")
    monkeypatch.setattr(module, "get_games_from_s3", Mock(side_effect=[[live], [live], [finished]]))
    for name in ("reconcile_recent_schedule", "reconcile_season_schedule", "upload_init_state",
                 "upload_schedule_s3", "caption_worker_logic"):
        monkeypatch.setattr(module, name, Mock())
    monkeypatch.setattr(module, "load_game_id_map", lambda date: {})

    def process(game, *, enqueue_caption, **kwargs):
        enqueue_caption(game_key=game["id"], latest_closed_period=2)
        return False, {}

    monkeypatch.setattr(module, "process_game", process)
    runner.tick(NOW - 60)
    assert runner.kickoff_at == NOW and not runner.polling
    runner.tick(NOW)
    assert runner.polling
    module.caption_worker_logic.assert_called_once_with({"gameKey": "game", "closedThrough": 2, "status": ""})
    runner.tick(NOW + 30)
    assert not runner.polling and runner.done_date == "2026-10-06"
    module.reconcile_recent_schedule.assert_called_once_with(enqueue_caption=runner.enqueue_caption)
    module.reconcile_season_schedule.assert_called_once_with(enqueue_caption=runner.enqueue_caption)


class FakeCloudWatch:
    def __init__(self):
        self.calls = []

    def put_metric_data(self, Namespace, MetricData):
        assert Namespace == "MinutesMap/PiPoller"
        self.calls.append(("put", {m["MetricName"]: m["Value"] for m in MetricData}))

    def enable_alarm_actions(self, AlarmNames):
        self.calls.append(("arm", AlarmNames))

    def disable_alarm_actions(self, AlarmNames):
        self.calls.append(("disarm", AlarmNames))


def heartbeat(feed_ok=True):
    cloudwatch = FakeCloudWatch()
    return run_poller.Heartbeat(cloudwatch, FeedCheck(lambda: feed_ok)), cloudwatch.calls


def test_heartbeat_publishes_every_minute():
    beat, calls = heartbeat()
    for offset in (0, 30, 59, 60):
        beat.update(NOW + offset, False)
    assert calls == [
        ("disarm", ["MinutesMap-Pi-Down-GameTime"]),
        ("put", {"Heartbeat": 1}),
        ("put", {"Heartbeat": 1}),
    ]


def test_heartbeat_arms_the_game_time_alarm_only_in_the_game_window():
    beat, calls = heartbeat()
    beat.update(NOW, False)
    beat.update(NOW + 60, True)
    beat.update(NOW + 120, True)
    beat.update(NOW + 180, False)
    assert [c[0] for c in calls] == ["disarm", "put", "arm", "put", "put", "disarm", "put"]


def test_heartbeat_retries_a_failed_alarm_update():
    beat, calls = heartbeat()
    def failing(AlarmNames):
        raise OSError("offline")
    real = beat.cloudwatch.enable_alarm_actions
    beat.cloudwatch.enable_alarm_actions = failing
    beat.update(NOW, True)
    beat.cloudwatch.enable_alarm_actions = real
    beat.update(NOW + 30, True)
    assert ("arm", ["MinutesMap-Pi-Down-GameTime"]) in calls


def test_heartbeat_counts_refused_scoreboard_checks_in_the_game_window():
    beat, calls = heartbeat(feed_ok=False)
    for minute in range(3):
        beat.feed.update(NOW + 60 * minute)
        beat.update(NOW + 60 * minute, True)
    assert [c[1]["NbaFeedRefused"] for c in calls if c[0] == "put"] == [1, 2, 3]
    beat.feed.probe = lambda: True
    beat.feed.update(NOW + 180)
    beat.update(NOW + 180, True)
    assert calls[-1] == ("put", {"Heartbeat": 1, "NbaFeedRefused": 0})


def test_feed_is_checked_only_in_the_game_window():
    checks = []
    feed = FeedCheck(lambda: checks.append(1) or False)
    runner = PiRunner(fake_poller(), ThreadlessCaptions())
    run_poller.run_loop(runner, threading.Event(), once=True, feed=feed)
    assert not checks and not feed.refusals
    runner.enable()
    run_poller.run_loop(runner, threading.Event(), once=True, feed=feed)
    assert checks and feed.refusals == 1


def test_a_refused_feed_is_checked_again_sooner():
    feed = FeedCheck(lambda: False)
    feed.update(NOW)
    assert not feed.is_refused  # it may be a one-off
    feed.update(NOW + 5)
    assert feed.refusals == 1
    feed.update(NOW + 10)
    assert feed.is_refused
    for offset in (20, 40, 60, 65):
        feed.update(NOW + offset)
    assert feed.refusals == 4
    feed.probe = lambda: True
    feed.update(NOW + 90)
    feed.update(NOW + 120)
    assert feed.refusals == 0 and feed.checked_at == NOW + 90


def test_a_game_file_that_stops_loading_brings_the_check_forward():
    checks, failed = [], [0]
    feed = FeedCheck(lambda: checks.append(1) or True, lambda: failed[0])
    feed.update(NOW)
    feed.update(NOW + 30)
    assert len(checks) == 1
    failed[0] += 2
    feed.update(NOW + 30)
    feed.update(NOW + 31)
    assert len(checks) == 2


def test_the_blocked_alarm_counts_minutes_however_often_it_checks():
    beat, calls = heartbeat(feed_ok=False)
    for offset in range(0, 121, 5):
        beat.feed.update(NOW + offset)
        beat.update(NOW + offset, True)
    assert [c[1]["NbaFeedRefused"] for c in calls if c[0] == "put"] == [1, 2, 3]
    assert beat.feed.refusals > 3


def test_a_first_refusal_is_confirmed_before_the_next_round(monkeypatch):
    clock = [float(NOW)]
    monkeypatch.setattr(run_poller.time, "time", lambda: clock[0])
    feed = FeedCheck(lambda: False)
    rounds = []

    class Stop(threading.Event):
        def wait(self, timeout=None):
            clock[0] += timeout

    stop = Stop()

    def poll(**kwargs):
        rounds.append((clock[0] - NOW, feed.refusals))
        if len(rounds) == 2:
            stop.set()
        return True

    runner = PiRunner(fake_poller(poll_once=poll), ThreadlessCaptions())
    runner.enable()
    runner.next_manager_at = runner.next_reconcile_at = NOW + 10_000
    run_poller.run_loop(runner, stop, feed=feed)
    assert rounds == [(0, 0), (30, 2)]


def test_a_blocked_backup_does_not_keep_asking_while_it_waits():
    checks = []
    feed = FeedCheck(lambda: checks.append(1) and False)
    for offset in range(0, 1200, 5):
        feed.update(NOW + offset, run_poller.IDLE_FEED_CHECK_SECONDS)
    assert len(checks) == 3


def test_heartbeat_survives_aws_and_probe_errors():
    def boom(**kwargs):
        raise OSError("offline")
    cloudwatch = SimpleNamespace(put_metric_data=boom, enable_alarm_actions=boom, disable_alarm_actions=boom)
    beat = run_poller.Heartbeat(cloudwatch, FeedCheck(lambda: 1 / 0))
    beat.feed.update(NOW)
    assert beat.feed.refusals == 1
    beat.update(NOW, True)
    beat.update(NOW, False)


def test_game_window_opens_an_hour_before_kickoff_and_ends_with_polling():
    runner = PiRunner(fake_poller(), InlineExecutor())
    assert not runner.in_game_window(NOW)
    runner.kickoff_at = NOW + 7200
    assert not runner.in_game_window(NOW + 3599)
    assert runner.in_game_window(NOW + 3600)
    runner.enable()
    assert runner.in_game_window(NOW + 9000)
    runner.disable()
    assert not runner.in_game_window(NOW + 9000)


def test_scoreboard_probe_uses_the_poller_fetch():
    poller = fake_poller(fetch_nba_data=lambda url: ({"scoreboard": {}} if "todaysScoreboard" in url else None, None))
    assert run_poller.scoreboard_reachable(poller)
    poller.fetch_nba_data = lambda url: (None, None)
    assert not run_poller.scoreboard_reachable(poller)


def test_restart_skips_the_season_sweep_after_todays_daily_run(tmp_path):
    marker = tmp_path / "sweep"
    marker.write_text(f"{NOW - 3600:.0f}\n")  # 10:00 ET, after the 11 UTC daily run
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor(), sweep_marker=str(marker))
    runner.tick(NOW)
    assert poller.calls == ["manager"]
    runner.tick(runner.next_manager_at)
    assert poller.calls == ["manager", "manager", "season"]
    assert marker.read_text() == f"{runner.last_sweep_at:.0f}\n"


def test_restart_runs_a_missed_season_sweep_and_records_it(tmp_path):
    marker = tmp_path / "sweep"
    marker.write_text(f"{NOW - 86400:.0f}\n")  # yesterday, before today's daily run
    poller = fake_poller()
    runner = PiRunner(poller, InlineExecutor(), sweep_marker=str(marker))
    runner.tick(NOW)
    assert poller.calls == ["manager", "season"]
    assert marker.read_text() == f"{NOW:.0f}\n"


def test_failed_season_sweep_is_not_recorded(tmp_path):
    def fail(**kwargs):
        raise RuntimeError("feed down")

    marker = tmp_path / "sweep"
    runner = PiRunner(fake_poller(reconcile_season_schedule=fail), InlineExecutor(), sweep_marker=str(marker))
    runner.tick(NOW)
    assert runner.last_sweep_at is None and not marker.exists()


def test_stop_finishes_the_tick_and_waits_for_captions():
    import threading

    class RecordingExecutor(InlineExecutor):
        waited = None

        def shutdown(self, wait=True):
            self.waited = wait

    poller = fake_poller()
    executor = RecordingExecutor()
    runner = PiRunner(poller, executor)
    stop = threading.Event()
    poller.prepare_kickoff = lambda now, **kwargs: poller.calls.append("manager") or stop.set()
    run_poller.run_loop(runner, stop)
    assert poller.calls == ["manager", "season"]
    assert executor.waited is True


def test_landing_date_moves_to_today_once_after_mid_afternoon():
    poller = fake_poller()
    poller.advance_init_date_before_tip = lambda today: poller.calls.append(("landing", today)) or True
    runner = PiRunner(poller, InlineExecutor())
    runner.next_manager_at = runner.next_reconcile_at = float("inf")
    afternoon = datetime(2026, 10, 6, 18, 59, tzinfo=timezone.utc).timestamp()  # 14:59 ET

    runner.tick(afternoon)
    assert ("landing", "2026-10-06") not in poller.calls

    runner.tick(afternoon + 60)
    runner.tick(afternoon + 120)
    assert poller.calls.count(("landing", "2026-10-06")) == 1


def test_landing_date_retries_after_a_failure():
    poller = fake_poller()
    attempts = []

    def flaky(today):
        attempts.append(today)
        if len(attempts) == 1:
            raise RuntimeError("S3 down")
        return True

    poller.advance_init_date_before_tip = flaky
    runner = PiRunner(poller, InlineExecutor())
    runner.next_manager_at = runner.next_reconcile_at = float("inf")
    evening = datetime(2026, 10, 6, 21, tzinfo=timezone.utc).timestamp()  # 17:00 ET
    runner.tick(evening)
    runner.tick(evening + 30)
    runner.tick(evening + 60)
    assert attempts == ["2026-10-06", "2026-10-06"]


# --- Two pollers ---

sys.path.insert(0, run_poller.REPO_POLLER_DIR)
from nba_game_poller.poller_link import PollerLink  # noqa: E402


class FakeTable:
    def __init__(self):
        self.items = {}
        self.unreachable_for = set()

    def client(self, poller_id):
        def put_item(TableName, Item):
            self._check(poller_id)
            self.items[Item["pollerId"]["S"]] = Item

        def get_item(TableName, Key, ConsistentRead):
            self._check(poller_id)
            item = self.items.get(Key["pollerId"]["S"])
            return {"Item": item} if item else {}

        return SimpleNamespace(put_item=put_item, get_item=get_item)

    def _check(self, poller_id):
        if poller_id in self.unreachable_for:
            raise OSError("offline")


class Pair:
    """A main poller reduced to its status, and a real backup, on a clock the test moves."""

    def __init__(self, **main_status):
        self.now = NOW
        self.table = FakeTable()
        self.main_status = {"feedOk": True, "polling": True, "turns": False, "sweepAt": NOW, **main_status}
        self.main = self.link("main", lambda: self.main_status)
        self.is_main_up = True
        self.is_feed_ok = True
        self.poller = fake_poller(poll_live_games=lambda window_seconds: self.poller.calls.append("turn"))
        self.feed = FeedCheck(lambda: self.is_feed_ok)
        self.backup = BackupRunner(None, self.feed, self.poller, lambda last_sweep_at: PiRunner(
            self.poller, ThreadlessCaptions(), last_sweep_at=last_sweep_at))
        self.backup.link = self.link("backup", self.backup.status)
        self.history = []

    def link(self, poller_id, status):
        return PollerLink(self.table.client(poller_id), poller_id, status, clock=lambda: self.now, log=lambda line: None)

    def run(self, seconds):
        """Moves the clock on in steps of 5 seconds; so do both sides."""
        for _ in range(seconds // 5):
            if self.is_main_up:
                self.main.sync()
            self.backup.link.sync()
            self.backup.step(self.now)
            self.history.append((int(self.now - NOW), self.backup.duty))
            self.now += 5
        return self.backup.duty

    def seconds_until(self, duty, since):
        return next(at for at, was in self.history if at >= since and was == duty) - since


def test_backup_leaves_a_healthy_main_alone():
    pair = Pair()
    assert pair.run(900) == "wait"
    assert pair.poller.calls == []


def test_backup_takes_over_within_45_seconds_and_stops_when_main_is_back():
    pair = Pair()
    pair.run(300)
    pair.is_main_up = False
    assert pair.run(120) == "all"
    assert 30 <= pair.seconds_until("all", 300) <= 45
    # Live games come first; the manager and its reconciliation wait a minute.
    assert pair.poller.calls[0] == "poll"
    pair.run(60)
    assert "manager" in pair.poller.calls
    assert "season" not in pair.poller.calls  # main had already done today's

    pair.is_main_up = True
    pair.run(15)
    assert pair.backup.duty == "wait" and pair.backup.runner is None
    pair.poller.calls.clear()
    pair.run(300)
    assert pair.poller.calls == []


def test_a_quick_restart_of_main_goes_unnoticed():
    pair = Pair()
    pair.run(100)
    pair.is_main_up = False
    pair.run(25)
    pair.is_main_up = True
    pair.run(200)
    assert {duty for _, duty in pair.history} == {"wait"}


def test_backup_between_games_schedules_the_day_itself():
    pair = Pair(polling=False)
    pair.run(30)
    pair.is_main_up = False
    pair.run(120)
    assert pair.poller.calls == ["manager"]


def test_backup_takes_over_when_the_nba_refuses_main_only_if_it_gets_through_itself():
    pair = Pair()
    pair.run(60)
    pair.main_status["feedOk"] = False
    pair.is_feed_ok = False
    assert pair.run(120) == "wait"
    pair.is_feed_ok = True
    assert pair.run(60) == "all"
    pair.main_status["feedOk"] = True
    assert pair.run(15) == "wait"


def test_backup_does_nothing_until_main_has_been_set_up():
    pair = Pair()
    pair.is_main_up = False
    assert pair.run(600) == "wait"


def test_backup_without_a_connection_does_not_take_over():
    # Its own outage says nothing about the main poller.
    pair = Pair()
    pair.run(60)
    pair.table.unreachable_for.add("backup")
    assert pair.run(600) == "wait"
    pair.table.unreachable_for.clear()
    assert pair.run(60) == "wait"


def test_turns_fall_between_the_main_rounds_and_only_refresh_live_games():
    pair = Pair(turns=True)
    rounds = []
    pair.poller.poll_live_games = lambda window_seconds: rounds.append(pair.now % 30)
    assert pair.run(300) == "turns"
    assert set(rounds) == {15} and len(rounds) >= 9
    assert pair.poller.calls == []
    # It stops when the games do, and gets out of the way if the NBA refuses it.
    pair.main_status["polling"] = False
    assert pair.run(20) == "wait"
    pair.main_status["polling"] = True
    assert pair.run(20) == "turns"
    pair.is_feed_ok = False
    assert pair.run(180) == "wait"


def test_turns_become_full_duty_when_main_goes_quiet():
    pair = Pair(turns=True)
    pair.run(120)
    pair.is_main_up = False
    pair.run(120)
    assert pair.backup.duty == "all" and "poll" in pair.poller.calls


def test_main_keeps_polling_whatever_happens_to_the_link():
    table = FakeTable()
    table.unreachable_for.add("main")
    link = PollerLink(table.client("main"), "main", lambda: {"feedOk": True}, log=lambda line: None)
    link.sync()
    feed = FeedCheck(lambda: False)
    feed.refusals = 5
    poller = fake_poller()
    runner = PiRunner(poller, ThreadlessCaptions())
    runner.enable()
    run_poller.run_loop(runner, threading.Event(), once=True, feed=feed, link=link)
    assert "poll" in poller.calls  # no backup to leave the games to


def test_refused_main_leaves_the_games_to_a_backup_that_gets_through():
    link = SimpleNamespace(can_other_cover=True)
    feed = FeedCheck(lambda: True)
    feed.refusals = 3
    poller = fake_poller()
    runner = PiRunner(poller, ThreadlessCaptions())
    runner.enable()
    run_poller.run_loop(runner, threading.Event(), once=True, feed=feed, link=link)
    assert poller.calls == [] and feed.refusals == 0  # but it did look again
    run_poller.run_loop(runner, threading.Event(), once=True, feed=feed, link=link)
    assert "poll" in poller.calls


def test_a_stuck_main_goes_quiet_so_the_backup_can_step_in(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(run_poller.time, "monotonic", lambda: clock[0])
    stuck = []

    def slow_poll(**kwargs):
        clock[0] += run_poller.ROUND_LIMIT_SECONDS + 1
        stuck.append(runner.is_stuck)
        return True

    runner = PiRunner(fake_poller(poll_once=slow_poll), InlineExecutor())
    runner.enable()
    runner.next_manager_at = runner.next_reconcile_at = NOW + 10_000
    runner.tick(NOW)
    assert stuck == [True] and not runner.is_stuck


def test_rounds_line_up_with_the_clock_when_taking_turns():
    assert run_poller.next_turn(60) == 90
    assert run_poller.next_turn(61, 15) == 75
    assert run_poller.next_turn(75, 15) == 105
