import gzip
import io
import json
import os
import sys

from botocore.exceptions import ClientError

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../nba-game-poller"))

from nba_game_poller.league_index import (  # noqa: E402
    project_team,
    rebuild_league_index,
    update_league_index,
)
from nba_game_poller.page_artifacts import NBA_TEAM_NAMES  # noqa: E402

FIXTURE_PATH = os.path.join(os.path.dirname(__file__), "fixtures", "league_index.json")
INDEX_KEY = "data/pages/league/2026-27.json.gz"
OPTIONS = {
    "bucket": "bucket", "root_prefix": "data/", "page_prefix": "pages/", "season": "2026-27",
}


class FakeS3:
    def __init__(self, objects=None):
        self.objects = {key: gzip.compress(json.dumps(data).encode()) for key, data in (objects or {}).items()}
        self.puts = []

    def get_object(self, *, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.objects[Key])}

    def put_object(self, *, Bucket, Key, Body, **_kwargs):
        self.puts.append(Key)
        self.objects[Key] = Body

    def read(self, key):
        return json.loads(gzip.decompress(self.objects[key]))


def load_fixture():
    with open(FIXTURE_PATH) as f:
        return json.load(f)


def team_key(abbr):
    return f"data/pages/teams/{abbr}/2026-27.json.gz"


def test_project_team_matches_the_shape_the_site_builds():
    fixture = load_fixture()
    projected = {a["team"]["abbr"]: project_team(a) for a in fixture["artifacts"]}
    assert projected == fixture["expected"]["teams"]


def test_rebuild_writes_every_team():
    phi = load_fixture()["artifacts"][0]
    s3 = FakeS3({team_key(abbr): {**phi, "team": {"abbr": abbr}} for abbr in NBA_TEAM_NAMES})

    assert rebuild_league_index(s3_client=s3, **OPTIONS) is True

    index = s3.read(INDEX_KEY)
    assert (index["v"], index["season"]) == (1, "2026-27")
    assert set(index["teams"]) == set(NBA_TEAM_NAMES)


def test_rebuild_writes_nothing_while_a_team_has_no_file():
    s3 = FakeS3({team_key("PHI"): load_fixture()["artifacts"][0]})
    assert rebuild_league_index(s3_client=s3, **OPTIONS) is False
    assert s3.puts == []


def test_update_replaces_only_the_named_teams_and_skips_an_unchanged_index():
    fixture = load_fixture()
    index = fixture["expected"]
    phi = index["teams"]["PHI"]
    index["teams"]["PHI"] = {"games": [], "stats": {}, "players": {}}
    s3 = FakeS3({INDEX_KEY: index, team_key("PHI"): fixture["artifacts"][0]})

    # An All-Star or exhibition side isn't in the index.
    teams = ["PHI", "WST"]
    assert update_league_index(s3_client=s3, teams=teams, **OPTIONS) is True
    written = s3.read(INDEX_KEY)
    assert written["teams"]["PHI"] == phi
    assert written["teams"]["BOS"] == index["teams"]["BOS"]

    assert update_league_index(s3_client=s3, teams=teams, **OPTIONS) is False
    assert s3.puts == [INDEX_KEY]


def test_update_leaves_a_missing_index_to_the_daily_rebuild():
    s3 = FakeS3({team_key("PHI"): load_fixture()["artifacts"][0]})
    assert update_league_index(s3_client=s3, teams=["PHI"], **OPTIONS) is False
    assert s3.puts == []
