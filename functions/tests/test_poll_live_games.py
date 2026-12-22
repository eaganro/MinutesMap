"""The second poller's rounds, against an S3 that enforces If-Match as the real one does."""
import gzip
import json
import os

import pytest
from botocore.exceptions import ClientError

GAME = "2026-02-04-phi-lal"
SCHEDULE_KEY = "schedule/2026-02-04.json.gz"
GAMEPACK_KEY = f"data/gamepack/{GAME}.json.gz"


class FakeS3:
    def __init__(self):
        self.objects = {}
        self.writes = []
        self.version = 0

    def save(self, key, data):
        self.version += 1
        self.objects[key] = (json.loads(json.dumps(data)), f'"v{self.version}"')

    def read(self, key):
        return self.objects[key][0]

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        data, etag = self.objects[Key]
        body = gzip.compress(json.dumps(data).encode())
        return {"Body": type("Body", (), {"read": lambda self: body})(), "ETag": etag}

    def put_object(self, Bucket, Key, Body, IfMatch=None, **_):
        if IfMatch and self.objects.get(Key, (None, None))[1] != IfMatch:
            raise ClientError({"Error": {"Code": "PreconditionFailed"}}, "PutObject")
        self.writes.append(Key)
        self.save(Key, json.loads(gzip.decompress(Body) if Key.endswith(".gz") else Body))


def play(period, clock, home, away, description="Tyrese Maxey makes 2-foot layup"):
    return {
        "description": description, "period": period, "clock": clock, "actionNumber": period * 100 + 1,
        "orderNumber": period * 100 + 1, "scoreHome": str(home), "scoreAway": str(away),
        "teamId": 1610612755, "personId": 1630178, "playerName": "Maxey", "actionType": "2pt",
    }


class Feed:
    """The NBA feeds for one game. Like the real ones, unchanged data comes back as None."""

    def __init__(self):
        self.version = 1
        self.on_fetch = None
        self.set("Q2 5:00", [play(1, "PT10M45.00S", 0, 2), play(2, "PT05M00.00S", 40, 44)], 40, 44)

    def set(self, status, actions, home, away):
        self.version += 1
        team = lambda team_id, abbr, score: {  # noqa: E731
            "teamId": team_id, "teamTricode": abbr, "score": score, "wins": 1, "losses": 1, "players": []}
        self.play = {"game": {"homeTeamId": 1610612747, "awayTeamId": 1610612755, "actions": actions}}
        self.box = {"game": {
            "gameStatusText": status, "gameClock": "PT05M00.00S", "period": 2,
            "homeTeam": team(1610612747, "LAL", home), "awayTeam": team(1610612755, "PHI", away)}}

    def fetch(self, url, etag=None, _ua=None):
        kind = "play" if "playbyplay" in url else "box"
        current = f"{kind}-{self.version}"
        data = getattr(self, kind)
        if self.on_fetch:
            hook, self.on_fetch = self.on_fetch, None
            hook()
        return (None, etag) if etag == current else (data, current)


@pytest.fixture
def world(lambda_loader, monkeypatch):
    os.environ["AWS_REGION"] = "us-east-1"
    os.environ["DATA_BUCKET"] = "test-bucket"
    path = os.path.join(os.path.dirname(__file__), "../nba-game-poller/nba_game_poller/poller.py")
    module = lambda_loader(path, "poller_under_test_turns")
    s3, feed = FakeS3(), Feed()
    module.s3_client = s3
    module.fetch_nba_data = feed.fetch
    module.get_nba_date = lambda: "2026-02-04"
    module.KALSHI_ENABLED = False
    module.CAPTION_API_KEY = "key"
    module.load_game_id_map = lambda date: {}
    module.update_team_live_artifacts_for_schedule_game = lambda **_: {"teamFiles": 0, "gameId": GAME}
    module.time = type("Time", (), {"sleep": staticmethod(lambda s: None), "monotonic": staticmethod(lambda: 0.0)})
    s3.save(SCHEDULE_KEY, [{
        "id": GAME, "nbaGameId": "0022500001", "date": "2026-02-04", "starttime": "2026-02-04T19:30:00-05:00",
        "awayteam": "PHI", "hometeam": "LAL", "status": "Q1 10:45", "homescore": 0, "awayscore": 2,
    }])
    module.captions = []
    module.main_round = lambda: module.poll_once(enqueue_caption=lambda **kw: module.captions.append(kw) or True)
    module.turn = lambda: module.poll_live_games(window_seconds=8)
    module.main_round()
    s3.writes.clear()
    return module, s3, feed


def test_a_turn_refreshes_the_game_and_main_then_has_nothing_to_do(world):
    module, s3, feed = world
    feed.set("Q2 4:40", [*feed.play["game"]["actions"], play(2, "PT04M40.00S", 43, 44)], 43, 44)
    module.turn()
    assert s3.writes == [GAMEPACK_KEY, SCHEDULE_KEY]
    assert s3.read(SCHEDULE_KEY)[0]["homescore"] == 43
    assert s3.read(GAMEPACK_KEY)["flow"]["last"]["homeScore"] in (43, "43")

    s3.writes.clear()
    module.main_round()
    assert GAMEPACK_KEY not in s3.writes


def test_a_turn_with_nothing_new_writes_nothing(world):
    module, s3, _ = world
    module.turn()
    assert s3.writes == []


def test_a_slow_turn_never_replaces_what_main_wrote_meanwhile(world):
    module, s3, feed = world
    feed.set("Q2 4:40", [*feed.play["game"]["actions"], play(2, "PT04M40.00S", 43, 44)], 43, 44)
    newer_pack, newer_schedule = {"flow": {"last": "newer"}, "box": {}}, [{"id": GAME, "status": "Final"}]

    def main_writes():
        s3.save(GAMEPACK_KEY, newer_pack)
        s3.save(SCHEDULE_KEY, newer_schedule)

    feed.on_fetch = main_writes
    module.turn()
    assert s3.writes == []
    assert s3.read(GAMEPACK_KEY) == newer_pack and s3.read(SCHEDULE_KEY) == newer_schedule


def test_a_turn_drops_its_schedule_if_only_that_was_changed(world):
    module, s3, feed = world
    feed.set("Q2 4:40", [*feed.play["game"]["actions"], play(2, "PT04M40.00S", 43, 44)], 43, 44)
    feed.on_fetch = lambda: s3.save(SCHEDULE_KEY, [{"id": GAME, "status": "newer"}])
    module.turn()
    assert s3.writes == [GAMEPACK_KEY]
    assert s3.read(SCHEDULE_KEY) == [{"id": GAME, "status": "newer"}]


def test_the_final_is_left_to_main(world):
    module, s3, feed = world
    end = play(4, "PT00M00.00S", 101, 110, "Game End")
    feed.set("Final", [*feed.play["game"]["actions"], end], 101, 110)
    module.turn()
    assert s3.writes == []
    feed.box["game"]["gameStatusText"] = "Q4 0:00"  # the play feed can end first
    module.turn()
    assert s3.writes == []


def test_a_period_due_a_caption_is_left_to_main(world):
    module, s3, feed = world
    ended = [play(1, "PT00M00.00S", 20, 25, "Period End"), play(2, "PT00M00.00S", 50, 55, "Period End")]
    for action in ended:
        action.update(actionType="period", subType="end")
    feed.set("Half", [*feed.play["game"]["actions"], *ended], 50, 55)
    module.turn()
    assert s3.writes == [] and not module.captions
    module.main_round()
    assert len(module.captions) == 1 and GAMEPACK_KEY in s3.writes


def test_games_that_have_not_started_or_are_being_finished_are_left_alone(world):
    module, s3, feed = world
    feed.set("Q2 4:40", feed.play["game"]["actions"], 43, 44)
    for change in ({"status": "7:30 pm ET", "time": ""}, {"finalPendingSince": "2026-02-04T22:00:00Z"}):
        s3.save(SCHEDULE_KEY, [{**s3.read(SCHEDULE_KEY)[0], **change}])
        module.turn()
    assert s3.writes == []


def test_other_s3_errors_are_not_taken_for_a_newer_version(world):
    module, s3, _ = world
    storage = __import__("nba_game_poller.storage", fromlist=["storage"])

    def denied(**_):
        raise ClientError({"Error": {"Code": "AccessDenied"}}, "PutObject")

    s3.put_object = denied
    with pytest.raises(ClientError):
        storage.upload_json_to_s3(s3_client=s3, bucket="b", prefix="", key="k", data={}, if_match='"v1"')
