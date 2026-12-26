import gzip
import io
import json
import sys
from datetime import date, datetime
from pathlib import Path

import pytest
from botocore.exceptions import ClientError


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "functions" / "nba-game-poller"))
sys.path.insert(0, str(ROOT / "jobs"))

import build_page_artifacts as backfill  # noqa: E402
from nba_game_poller import page_artifact_builder, page_artifacts  # noqa: E402
from nba_game_poller.page_artifacts import (  # noqa: E402
    _recalc_player_artifact,
    _recalc_team_artifact,
    update_team_schedule_artifacts_for_schedule_games,
    update_team_live_artifacts_for_schedule_game,
    update_page_artifacts_for_gamepack,
)


class FakeS3:
    def __init__(self):
        self.objects = {}

    def get_object(self, *, Bucket, Key):
        value = self.objects.get((Bucket, Key))
        if value is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(value)}

    def put_object(self, *, Bucket, Key, Body, **_kwargs):
        self.objects[(Bucket, Key)] = Body


def _put_json(s3, bucket, key, data):
    s3.objects[(bucket, key)] = gzip.compress(json.dumps(data).encode("utf-8"))


def _read_json(s3, bucket, key):
    return json.loads(gzip.decompress(s3.objects[(bucket, key)]).decode("utf-8"))


def test_update_page_artifacts_for_gamepack_writes_team_and_player_files():
    s3 = FakeS3()
    gamepack = {
        "v": 1,
        "id": "0022500003",
        "publicId": "2026-02-03-phi-gsw",
        "box": {
            "start": "2026-02-03T22:10:00Z",
            "teams": {
                "away": {
                    "id": 1610612755,
                    "abbr": "PHI",
                    "name": "76ers",
                    "players": [
                        {
                            "id": 201939,
                            "first": "Tyrese",
                            "last": "Maxey",
                            "stats": {
                                "min": "34:12",
                                "pts": 27,
                                "fgm": 10,
                                "fga": 18,
                                "tpm": 3,
                                "tpa": 7,
                                "ftm": 4,
                                "fta": 4,
                                "oreb": 1,
                                "dreb": 3,
                                "ast": 6,
                                "stl": 2,
                                "blk": 0,
                                "to": 2,
                                "pf": 2,
                                "pm": 8,
                            },
                        }
                    ],
                },
                "home": {
                    "id": 1610612744,
                    "abbr": "GSW",
                    "name": "Warriors",
                    "players": [
                        {
                            "id": 2019399,
                            "first": "Stephen",
                            "last": "Curry",
                            "stats": {
                                "min": "35:05",
                                "pts": 29,
                                "fgm": 11,
                                "fga": 21,
                                "tpm": 5,
                                "tpa": 12,
                                "ftm": 2,
                                "fta": 2,
                                "oreb": 0,
                                "dreb": 4,
                                "ast": 7,
                                "stl": 1,
                                "blk": 0,
                                "to": 4,
                                "pf": 1,
                                "pm": -3,
                            },
                        }
                    ],
                },
            },
        },
        "flow": {
            "v": 2,
            "last": {
                "quarter": 4,
                "time": "00.00",
                "awayScore": 112,
                "homeScore": 108,
            },
            "players": {
                "away": {
                    "T. Maxey": [
                        {
                            "quarter": 1,
                            "time": "11:32",
                            "type": "2pt",
                            "text": "T. Maxey make 2pt layup",
                            "seq": 1,
                            "r": "m",
                        }
                    ]
                },
                "home": {
                    "S. Curry": [
                        {
                            "quarter": 1,
                            "time": "09:50",
                            "type": "3pt",
                            "text": "S. Curry make 3pt jumper",
                            "seq": 10,
                            "r": "m",
                        }
                    ]
                },
            },
            "segments": {
                "away": {"T. Maxey": [{"quarter": 1, "start": "12:00", "end": "06:00"}]},
                "home": {"S. Curry": [{"quarter": 1, "start": "12:00", "end": "00:00"}]},
            },
        },
    }

    result = update_page_artifacts_for_gamepack(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        gamepack=gamepack,
    )

    assert result == {
        "teamFiles": 2,
        "teamStatusFiles": 0,
        "playerFiles": 2,
        "teams": ["PHI", "GSW"],
        "players": [201939, 2019399],
        "gameId": "2026-02-03-phi-gsw",
        "season": "2025-26",
        "seasonType": "regular",
    }

    player_key = ("test-bucket", "data/pages/players/201939/2025-26.json.gz")
    player_artifact = json.loads(gzip.decompress(s3.objects[player_key]).decode("utf-8"))
    assert player_artifact["player"]["name"] == "Tyrese Maxey"
    assert player_artifact["games"][0]["gameId"] == "2026-02-03-phi-gsw"
    assert player_artifact["games"][0]["seasonType"] == "regular"
    assert player_artifact["bySeasonType"]["regular"]["totals"]["games"] == 1
    assert player_artifact["bySeasonType"]["regular"]["averages"]["box"]["pts"] == 27.0
    assert len(player_artifact["games"][0]["detail"]["actions"]) == 1
    assert len(player_artifact["games"][0]["detail"]["segments"]) == 1
    assert player_artifact["games"][0]["periods"] == 4

    team_key = ("test-bucket", "data/pages/teams/PHI/2025-26.json.gz")
    team_artifact = json.loads(gzip.decompress(s3.objects[team_key]).decode("utf-8"))
    assert team_artifact["team"]["abbr"] == "PHI"
    assert team_artifact["games"][0]["gameId"] == "2026-02-03-phi-gsw"
    assert team_artifact["games"][0]["seasonType"] == "regular"
    assert team_artifact["games"][0]["recordAfterBySeasonType"] == {"wins": 1, "losses": 0, "ties": 0}
    assert team_artifact["games"][0]["periods"] == 4
    assert team_artifact["bySeasonType"]["regular"]["record"] == {"wins": 1, "losses": 0, "ties": 0}
    assert team_artifact["bySeasonType"]["regular"]["averages"]["pointsFor"] == 112.0
    assert len(team_artifact["players"]) == 1
    assert team_artifact["players"][0]["playerId"] == 201939
    assert team_artifact["players"][0]["name"] == "Tyrese Maxey"
    assert team_artifact["players"][0]["games"] == 1
    assert team_artifact["players"][0]["box"]["pts"] == 27
    assert team_artifact["games"][0]["players"][0]["stints"]


def test_update_page_artifacts_for_gamepack_clears_team_status_files():
    s3 = FakeS3()
    for team_abbr in ("PHI", "GSW"):
        _put_json(
            s3,
            "test-bucket",
            f"data/pages/team-status/{team_abbr}/2025-26.json.gz",
            {
                "schemaVersion": 1,
                "season": "2025-26",
                "team": {"id": 0, "abbr": team_abbr, "name": ""},
                "currentGame": {
                    "gameId": "2026-02-03-phi-gsw",
                    "date": "2026-02-03",
                    "start": "2026-02-03T22:10:00Z",
                    "status": "Q4 00:00",
                    "played": False,
                    "result": None,
                },
            },
        )

    result = update_page_artifacts_for_gamepack(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        gamepack={
            "v": 1,
            "id": "0022500003",
            "publicId": "2026-02-03-phi-gsw",
            "box": {
                "start": "2026-02-03T22:10:00Z",
                "teams": {
                    "away": {"id": 1610612755, "abbr": "PHI", "name": "76ers", "players": []},
                    "home": {"id": 1610612744, "abbr": "GSW", "name": "Warriors", "players": []},
                },
            },
            "flow": {
                "last": {
                    "quarter": 4,
                    "time": "00.00",
                    "awayScore": 112,
                    "homeScore": 108,
                }
            },
        },
    )

    assert result["teamStatusFiles"] == 2
    for team_abbr in ("PHI", "GSW"):
        status_artifact = _read_json(
            s3,
            "test-bucket",
            f"data/pages/team-status/{team_abbr}/2025-26.json.gz",
        )
        assert status_artifact["currentGame"] is None


def test_update_team_live_artifacts_for_schedule_game_writes_team_and_status_files():
    s3 = FakeS3()
    schedule_game = {
        "id": "2026-02-04-phi-lal",
        "nbaGameId": "0022500001",
        "date": "2026-02-04",
        "starttime": "2026-02-04T19:30:00-05:00",
        "awayteam": "PHI",
        "hometeam": "LAL",
        "awayTeamId": 1610612755,
        "homeTeamId": 1610612747,
        "awayscore": 18,
        "homescore": 14,
        "status": "Q1 06:12",
        "time": "06:12",
        "seasonType": "regular",
    }

    result = update_team_live_artifacts_for_schedule_game(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        schedule_game=schedule_game,
    )

    assert result == {
        "teamFiles": 2,
        "teamStatusFiles": 2,
        "playerFiles": 0,
        "teams": ["PHI", "LAL"],
        "players": [],
        "gameId": "2026-02-04-phi-lal",
        "season": "2025-26",
        "seasonType": "regular",
    }
    assert sorted(key for _, key in s3.objects) == [
        "data/pages/team-status/LAL/2025-26.json.gz",
        "data/pages/team-status/PHI/2025-26.json.gz",
        "data/pages/teams/LAL/2025-26.json.gz",
        "data/pages/teams/PHI/2025-26.json.gz",
    ]

    team_key = ("test-bucket", "data/pages/teams/PHI/2025-26.json.gz")
    team_artifact = json.loads(gzip.decompress(s3.objects[team_key]).decode("utf-8"))
    live_row = team_artifact["games"][0]
    # Marked once, so no clock or score that would go stale for the rest of the game.
    assert live_row["status"] == "In Progress"
    assert live_row["played"] is False
    assert live_row["result"] is None
    assert live_row["teamScore"] == 0
    assert live_row["oppScore"] == 0
    assert live_row["gamepackKey"] == "data/gamepack/2026-02-04-phi-lal.json.gz"
    assert live_row["recordAfterBySeasonType"] is None
    assert team_artifact["record"] == {"wins": 0, "losses": 0, "ties": 0}
    assert team_artifact["players"] == []
    status_key = ("test-bucket", "data/pages/team-status/PHI/2025-26.json.gz")
    status_artifact = json.loads(gzip.decompress(s3.objects[status_key]).decode("utf-8"))
    assert status_artifact["team"]["abbr"] == "PHI"
    assert status_artifact["currentGame"]["gameId"] == "2026-02-04-phi-lal"
    assert status_artifact["currentGame"]["status"] == "In Progress"
    assert status_artifact["currentGame"]["gamepackKey"] == "data/gamepack/2026-02-04-phi-lal.json.gz"


def test_update_team_schedule_artifacts_for_schedule_games_batches_team_writes():
    s3 = FakeS3()
    _put_json(
        s3,
        "test-bucket",
        "data/pages/team-status/BOS/2025-26.json.gz",
        {
            "schemaVersion": 1,
            "season": "2025-26",
            "team": {"id": 1610612738, "abbr": "BOS", "name": ""},
            "currentGame": {
                "gameId": "2026-05-10-bos-nyk",
                "date": "2026-05-10",
                "start": "2026-05-10T20:00:00-04:00",
                "status": "Scheduled",
                "played": False,
                "result": None,
            },
        },
    )
    schedule_games = [
        {
            "id": "2026-05-12-nyk-bos",
            "nbaGameId": "0042500201",
            "date": "2026-05-12",
            "starttime": "2026-05-12T19:30:00-04:00",
            "awayteam": "NYK",
            "hometeam": "BOS",
            "awayTeamId": 1610612752,
            "homeTeamId": 1610612738,
            "awayscore": 0,
            "homescore": 0,
            "status": "7:30 PM ET",
            "time": "",
            "seasonType": "playoffs",
        },
        {
            "id": "2026-05-14-bos-nyk",
            "nbaGameId": "0042500202",
            "date": "2026-05-14",
            "starttime": "2026-05-14T20:00:00-04:00",
            "awayteam": "BOS",
            "hometeam": "NYK",
            "awayTeamId": 1610612738,
            "homeTeamId": 1610612752,
            "awayscore": 0,
            "homescore": 0,
            "status": "Scheduled",
            "time": "",
            "seasonType": "playoffs",
        },
        {
            "id": "2026-05-10-den-okc",
            "nbaGameId": "0042500101",
            "date": "2026-05-10",
            "starttime": "2026-05-10T20:00:00-04:00",
            "awayteam": "DEN",
            "hometeam": "OKC",
            "status": "Scheduled",
            "seasonType": "playoffs",
        },
        {
            "id": "2026-05-15-tbd-tbd",
            "nbaGameId": "0042500301",
            "date": "2026-05-15",
            "starttime": "2026-05-15T20:00:00-04:00",
            "awayteam": "",
            "hometeam": "",
            "status": "TBD",
            "seasonType": "playoffs",
        },
    ]

    result = update_team_schedule_artifacts_for_schedule_games(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        schedule_games=schedule_games,
        today=date(2026, 5, 12),
    )

    assert result == {
        "teamFiles": 2,
        "teamStatusFiles": 2,
        "playerFiles": 0,
        "teams": ["NYK", "BOS"],
        "players": [],
        "gameIds": ["2026-05-12-nyk-bos", "2026-05-14-bos-nyk"],
        "seasons": ["2025-26"],
        "seasonTypes": ["playoffs"],
    }
    assert sorted(key for _, key in s3.objects) == [
        "data/pages/team-status/BOS/2025-26.json.gz",
        "data/pages/team-status/NYK/2025-26.json.gz",
        "data/pages/teams/BOS/2025-26.json.gz",
        "data/pages/teams/NYK/2025-26.json.gz",
    ]

    team_key = ("test-bucket", "data/pages/teams/BOS/2025-26.json.gz")
    team_artifact = json.loads(gzip.decompress(s3.objects[team_key]).decode("utf-8"))
    assert [game["gameId"] for game in team_artifact["games"]] == [
        "2026-05-12-nyk-bos",
        "2026-05-14-bos-nyk",
    ]
    assert all(game["played"] is False for game in team_artifact["games"])
    assert all(game["gamepackKey"] is None for game in team_artifact["games"])
    # Upcoming rows keep the schedule's own status (unlike live rows).
    assert [game["status"] for game in team_artifact["games"]] == ["7:30 PM ET", "Scheduled"]
    assert team_artifact["record"] == {"wins": 0, "losses": 0, "ties": 0}
    assert team_artifact["players"] == []
    # The schedule only has abbreviations; names come from the poller's own table.
    assert team_artifact["team"]["name"] == "Celtics"
    assert [game["opponentName"] for game in team_artifact["games"]] == ["Knicks", "Knicks"]
    status_key = ("test-bucket", "data/pages/team-status/BOS/2025-26.json.gz")
    status_artifact = json.loads(gzip.decompress(s3.objects[status_key]).decode("utf-8"))
    assert status_artifact["team"]["abbr"] == "BOS"
    assert status_artifact["currentGame"]["gameId"] == "2026-05-12-nyk-bos"
    assert status_artifact["currentGame"]["opponentAbbr"] == "NYK"


def test_update_team_schedule_artifacts_prunes_unplayed_rows_missing_from_schedule():
    s3 = FakeS3()

    def row(game_id, played=False):
        return {
            "gameId": game_id,
            "date": game_id[:10],
            "start": f"{game_id[:10]}T19:00:00",
            "season": "2026-27",
            "seasonType": "regular",
            "opponentAbbr": "NYK",
            "status": "Final" if played else "7:00 pm ET",
            "played": played,
            "result": "W" if played else None,
            "teamScore": 110 if played else 0,
            "oppScore": 100 if played else 0,
            "teamStats": {"pts": 110} if played else {},
            "players": [],
        }

    _put_json(
        s3,
        "test-bucket",
        "data/pages/teams/BOS/2026-27.json.gz",
        {
            "schemaVersion": 1,
            "season": "2026-27",
            "team": {"id": 1610612738, "abbr": "BOS", "name": ""},
            "games": [
                row("2026-11-01-bos-nyk", played=True),
                row("2026-11-02-nyk-bos"),  # today: left alone
                row("2026-11-05-bos-nyk"),  # moved to 2026-11-20
                row("2026-11-12-bos-nyk"),  # still scheduled
            ],
        },
    )

    def schedule_game(game_id, status="7:00 pm ET"):
        away, home = game_id[11:].upper().split("-")
        return {
            "id": game_id,
            "date": game_id[:10],
            "starttime": f"{game_id[:10]}T19:00:00",
            "awayteam": away,
            "hometeam": home,
            "awayTeamId": 1610612738 if away == "BOS" else 1610612752,
            "homeTeamId": 1610612738 if home == "BOS" else 1610612752,
            "status": status,
            "seasonType": "regular",
        }

    update_team_schedule_artifacts_for_schedule_games(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        schedule_games=[schedule_game("2026-11-12-bos-nyk"), schedule_game("2026-11-20-bos-nyk")],
        today=date(2026, 11, 2),
        prune_unplayed_from=date(2026, 11, 3),
    )

    team_artifact = _read_json(s3, "test-bucket", "data/pages/teams/BOS/2026-27.json.gz")
    assert [game["gameId"] for game in team_artifact["games"]] == [
        "2026-11-01-bos-nyk",
        "2026-11-02-nyk-bos",
        "2026-11-12-bos-nyk",
        "2026-11-20-bos-nyk",
    ]


def test_update_team_schedule_artifacts_without_prune_keeps_missing_rows():
    s3 = FakeS3()
    _put_json(
        s3,
        "test-bucket",
        "data/pages/teams/BOS/2026-27.json.gz",
        {
            "schemaVersion": 1,
            "season": "2026-27",
            "team": {"id": 1610612738, "abbr": "BOS", "name": ""},
            "games": [
                {
                    "gameId": "2026-11-05-bos-nyk",
                    "date": "2026-11-05",
                    "season": "2026-27",
                    "seasonType": "regular",
                    "status": "7:00 pm ET",
                    "played": False,
                    "result": None,
                    "teamStats": {},
                    "players": [],
                }
            ],
        },
    )

    update_team_schedule_artifacts_for_schedule_games(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        schedule_games=[
            {
                "id": "2026-11-12-bos-nyk",
                "date": "2026-11-12",
                "starttime": "2026-11-12T19:00:00",
                "awayteam": "BOS",
                "hometeam": "NYK",
                "status": "7:00 pm ET",
                "seasonType": "regular",
            }
        ],
        today=date(2026, 11, 2),
    )

    team_artifact = _read_json(s3, "test-bucket", "data/pages/teams/BOS/2026-27.json.gz")
    assert [game["gameId"] for game in team_artifact["games"]] == [
        "2026-11-05-bos-nyk",
        "2026-11-12-bos-nyk",
    ]


def test_team_recalc_keeps_future_unplayed_schedule_rows_out_of_totals():
    artifact = {
        "games": [
            {
                "gameId": "2026-02-03-phi-gsw",
                "nbaGameId": "0022500003",
                "date": "2026-02-03",
                "start": "2026-02-03T22:10:00Z",
                "seasonType": "regular",
                "result": "W",
                "teamScore": 112,
                "oppScore": 108,
                "teamStats": {"pts": 112, "seconds": 14400},
                "players": [{"playerId": 201939, "name": "Tyrese Maxey", "box": {"pts": 27}}],
            },
            {
                "gameId": "2099-02-10-phi-lal",
                "nbaGameId": "0022500100",
                "date": "2099-02-10",
                "start": "2099-02-10T22:00:00Z",
                "seasonType": "regular",
                "status": "Scheduled",
                "played": False,
                "result": None,
                "teamScore": 0,
                "oppScore": 0,
                "teamStats": {},
                "players": [],
            },
        ]
    }

    _recalc_team_artifact(artifact, today=date(2026, 5, 7))

    assert artifact["record"] == {"wins": 1, "losses": 0, "ties": 0}
    assert len(artifact["games"]) == 2
    assert artifact["games"][1]["recordAfter"] == {"wins": 1, "losses": 0, "ties": 0}
    assert artifact["games"][1]["recordAfterBySeasonType"] is None
    assert artifact["bySeasonType"]["regular"]["games"] == 1
    assert artifact["averages"]["pointsFor"] == 112.0
    assert artifact["players"][0]["games"] == 1


def test_recalc_moves_an_nba_cup_final_out_of_the_regular_season():
    def row(nba_id, result, **extra):
        return {"nbaGameId": nba_id, "seasonType": "regular", "result": result,
                "teamScore": 100, "oppScore": 90, **extra}

    # Saved as regular season, as files written before the final had its own type have it.
    games = [("0022600001", "W"), ("0062600001", "L"), ("0022600002", "W")]
    team = _recalc_team_artifact({"games": [
        row(nba_id, result, players=[{"playerId": 1, "name": "A B", "box": {"pts": 10}}])
        for nba_id, result in games
    ]})
    player = _recalc_player_artifact(
        {"games": [row(nba_id, result, box={"pts": 10}) for nba_id, result in games]}
    )

    for artifact in (team, player):
        assert list(artifact["bySeasonType"]) == ["regular", "cup"]
        assert artifact["bySeasonType"]["regular"]["games"] == 2
        assert artifact["bySeasonType"]["regular"]["record"] == {"wins": 2, "losses": 0, "ties": 0}
        assert artifact["games"][1]["seasonType"] == "cup"
    assert team["bySeasonType"]["regular"]["players"][0]["games"] == 2


def test_team_recalc_removes_stale_unplayed_schedule_rows():
    artifact = {
        "games": [
            {
                "gameId": "2026-02-03-phi-gsw",
                "nbaGameId": "0022500003",
                "date": "2026-02-03",
                "start": "2026-02-03T22:10:00Z",
                "seasonType": "regular",
                "result": "W",
                "teamScore": 112,
                "oppScore": 108,
                "teamStats": {"pts": 112, "seconds": 14400},
                "players": [{"playerId": 201939, "name": "Tyrese Maxey", "box": {"pts": 27}}],
            },
            {
                "gameId": "2026-04-28-lal-den",
                "nbaGameId": "0042500157",
                "date": "2026-04-28",
                "start": "2026-04-28T02:00:00Z",
                "seasonType": "playoffs",
                "status": "Scheduled",
                "played": False,
                "result": None,
                "teamScore": 0,
                "oppScore": 0,
                "teamStats": {},
                "players": [],
            },
        ]
    }

    _recalc_team_artifact(artifact, today=date(2026, 5, 7))

    assert [game["gameId"] for game in artifact["games"]] == ["2026-02-03-phi-gsw"]
    assert artifact["record"] == {"wins": 1, "losses": 0, "ties": 0}
    assert "playoffs" not in artifact["bySeasonType"]


def test_player_recalc_removes_stale_unplayed_rows():
    artifact = {
        "games": [
            {
                "gameId": "2026-02-03-phi-gsw",
                "nbaGameId": "0022500003",
                "date": "2026-02-03",
                "start": "2026-02-03T22:10:00Z",
                "seasonType": "regular",
                "result": "W",
                "teamScore": 112,
                "oppScore": 108,
                "teamId": 1610612755,
                "teamAbbr": "PHI",
                "teamName": "76ers",
                "box": {"seconds": 2052, "pts": 27},
            },
            {
                "gameId": "2026-04-28-lal-den",
                "nbaGameId": "0042500157",
                "date": "2026-04-28",
                "start": "2026-04-28T02:00:00Z",
                "seasonType": "playoffs",
                "status": "Scheduled",
                "played": False,
                "result": None,
                "teamScore": 0,
                "oppScore": 0,
                "teamId": 1610612747,
                "teamAbbr": "LAL",
                "teamName": "Lakers",
                "box": {},
                "detail": {"actions": [], "segments": []},
            },
        ]
    }

    _recalc_player_artifact(artifact, today=date(2026, 5, 7))

    assert [game["gameId"] for game in artifact["games"]] == ["2026-02-03-phi-gsw"]
    assert artifact["totals"]["games"] == 1
    assert artifact["totals"]["box"]["pts"] == 27
    assert artifact["teams"] == [{"id": 1610612755, "abbr": "PHI", "name": "76ers"}]


def test_update_team_schedule_artifacts_fills_blank_team_name_on_existing_file():
    s3 = FakeS3()
    team_key = "data/pages/teams/BOS/2026-27.json.gz"
    _put_json(
        s3,
        "test-bucket",
        team_key,
        {
            "schemaVersion": 1,
            "season": "2026-27",
            "team": {"id": 1610612738, "abbr": "BOS", "name": ""},
            "games": [],
            "players": [],
        },
    )

    update_team_schedule_artifacts_for_schedule_games(
        s3_client=s3,
        bucket="test-bucket",
        root_prefix="data/",
        page_prefix="pages/",
        schedule_games=[
            {
                "id": "2026-11-12-nyk-bos",
                "date": "2026-11-12",
                "starttime": "2026-11-12T19:30:00-05:00",
                "awayteam": "NYK",
                "hometeam": "BOS",
                "awayTeamId": 1610612752,
                "homeTeamId": 1610612738,
                "status": "7:30 PM ET",
            }
        ],
        today=date(2026, 11, 10),
    )

    team_artifact = _read_json(s3, "test-bucket", team_key)
    assert team_artifact["team"]["name"] == "Celtics"
    assert team_artifact["games"][0]["opponentName"] == "Knicks"


# Public gamepacks include regular season, overtime, double overtime and playoffs.
# The two Finals games were repaired from the NBA feeds with repair_gamepack_collisions.py.
# expected.json.gz contains the complete decoded S3 pages produced independently
# by both builders at c600826, starting empty with the clock fixed to July 1.
FIXTURES = Path(__file__).parent / "fixtures" / "page_artifacts"
REAL_GAME_PATHS = sorted(FIXTURES.glob("20*.json.gz"))


def _run_backfill(monkeypatch, s3, game_ids, *options):
    args = ["build_page_artifacts.py", "--bucket", "test", *options]
    for game_id in game_ids:
        args.extend(["--game-key", game_id])
    monkeypatch.setattr(sys, "argv", args)
    monkeypatch.setattr(backfill.boto3, "client", lambda *args, **kwargs: s3)
    assert backfill.main() == 0


def test_real_gamepacks_match_original_pages_on_first_and_repeat_run(monkeypatch):
    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 7, 1, tzinfo=tz)

    monkeypatch.setattr(backfill, "datetime", FrozenDatetime)
    monkeypatch.setattr(page_artifacts, "datetime", FrozenDatetime)
    monkeypatch.setattr(page_artifact_builder, "datetime", FrozenDatetime)
    batch, incremental = FakeS3(), FakeS3()
    games = []
    for path in REAL_GAME_PATHS:
        payload = path.read_bytes()
        batch.objects["test", f"data/gamepack/{path.name}"] = payload
        games.append(json.loads(gzip.decompress(payload)))
    expected = json.loads(gzip.decompress((FIXTURES / "expected.json.gz").read_bytes()))

    for _ in range(2):
        _run_backfill(monkeypatch, batch, [game["publicId"] for game in games])
        for game in games:
            update_page_artifacts_for_gamepack(
                s3_client=incremental, bucket="test", root_prefix="data/", page_prefix="pages/", gamepack=game,
            )
        for s3 in (batch, incremental):
            keys = {key for _, key in s3.objects if not key.startswith("data/gamepack/")}
            assert keys == expected.keys()
            for key in sorted(keys):
                page = _read_json(s3, "test", key)
                if key.startswith("data/pages/teams/"):
                    _take_out_stints(page)
                assert page == expected[key], key


def _take_out_stints(team_page):
    """Checks the stints, which are newer than the expected pages, against the minutes."""
    for game in team_page["games"]:
        for player in game["players"]:
            stints = player.pop("stints", None)
            seconds = player["box"]["seconds"]
            if not seconds:
                assert stints is None
                continue
            assert stints == sorted(stints)
            assert sum(stints[1::2]) - sum(stints[::2]) == pytest.approx(seconds, abs=1), player["name"]


def _box_with_totals(stats):
    minutes, seconds = map(int, stats["min"].split(":"))
    return {**stats, "seconds": 60 * minutes + seconds, "reb": stats["oreb"] + stats["dreb"]}


def _sum_boxes(boxes):
    totals = {key: sum(box[key] for box in boxes) for key in boxes[0] if key != "min"}
    minutes, seconds = divmod(totals["seconds"], 60)
    return {**totals, "min": f"{minutes:02d}:{seconds:02d}"}


@pytest.fixture(scope="module")
def real_game_pages():
    # Exercise incremental writes across games in the same season. The snapshot test
    # above separately verifies the backfill and poller generate the same pages.
    s3 = FakeS3()
    games = {}
    for path in REAL_GAME_PATHS:
        game = json.loads(gzip.decompress(path.read_bytes()))
        games[game["publicId"]] = game
        update_page_artifacts_for_gamepack(
            s3_client=s3, bucket="test", root_prefix="data/", page_prefix="pages/", gamepack=game,
        )
    pages = [_read_json(s3, bucket, key) for bucket, key in s3.objects]
    return games, pages


def test_real_season_totals_match_game_rows(real_game_pages):
    _, pages = real_game_pages
    for page in pages:
        rows = page["games"]
        assert len({row["gameId"] for row in rows}) == len(rows)
        assert page["record"] == {
            "wins": sum(row["result"] == "W" for row in rows),
            "losses": sum(row["result"] == "L" for row in rows),
            "ties": 0,
        }
        if "player" in page:
            assert page["totals"]["box"] == _sum_boxes([row["box"] for row in rows])
        else:
            assert page["totals"] == {
                **_sum_boxes([row["teamStats"] for row in rows]),
                "pointsFor": sum(row["teamScore"] for row in rows),
                "pointsAgainst": sum(row["oppScore"] for row in rows),
            }


@pytest.mark.parametrize("game_id", [p.name.removesuffix(".json.gz") for p in REAL_GAME_PATHS])
def test_real_team_and_player_pages_match_source_box(real_game_pages, game_id):
    games, pages = real_game_pages
    game = games[game_id]
    last = game["flow"]["last"]
    teams, players = {}, {}
    for page in pages:
        for row in page["games"]:
            if row["gameId"] != game_id:
                continue
            side = row["homeAway"]
            opponent = "home" if side == "away" else "away"
            score = int(last[f"{side}Score"])
            against = int(last[f"{opponent}Score"])
            assert row["teamScore"] == score and row["oppScore"] == against
            assert row["result"] == ("W" if score > against else "L")
            assert row["periods"] == last["quarter"]
            if "player" in page:
                player_id = page["player"]["id"]
                assert player_id not in players
                assert row["playerId"] == player_id
                assert row["teamAbbr"] == game["box"]["teams"][side]["abbr"]
                players[player_id] = row["box"]
            else:
                abbr = page["team"]["abbr"]
                assert abbr not in teams
                teams[abbr] = row

    assert len(teams) == 2
    for side, team in game["box"]["teams"].items():
        row = teams[team["abbr"]]
        assert row["homeAway"] == side
        boxes = {p["id"]: _box_with_totals(p["stats"]) for p in team["players"]}
        assert len(row["players"]) == len(boxes) == len(team["players"])
        assert {p["playerId"]: p["box"] for p in row["players"]} == boxes
        totals = _sum_boxes(list(boxes.values()))
        assert totals.pop("pm") == 5 * (row["teamScore"] - row["oppScore"])
        assert totals["pts"] == int(last[f"{side}Score"])
        assert row["teamStats"] == totals
        for player_id, box in boxes.items():
            if box["seconds"]:
                assert players.pop(player_id) == box, player_id
    assert not players


def test_real_player_page_stints_match_minutes(real_game_pages):
    _, pages = real_game_pages

    def clock_seconds(clock):
        return int(clock[:2]) * 60 + float(clock[2:])

    for page in pages:
        if "player" not in page:
            continue
        for row in page["games"]:
            played = sum(
                clock_seconds(stint["start"]) - clock_seconds(stint["end"])
                for stint in row["detail"]["segments"]
            )
            assert abs(played - row["box"]["seconds"]) < 1, (row["gameId"], row["playerId"])


@pytest.mark.parametrize("flag", ["--summary-only", "--teams-only", "--dry-run"])
def test_backfill_options_and_custom_prefixes(monkeypatch, flag):
    path = FIXTURES / "2025-10-23-den-gsw.json.gz"
    game_id = path.name.removesuffix(".json.gz")
    s3 = FakeS3()
    s3.objects["test", f"root/packs/{path.name}"] = path.read_bytes()
    _run_backfill(
        monkeypatch, s3, [game_id], flag,
        "--prefix", "root", "--gamepack-prefix", "packs", "--page-prefix", "out",
    )
    keys = {key for _, key in s3.objects if not key.startswith("root/packs/")}
    if flag == "--dry-run":
        assert not keys
        return

    teams = {key for key in keys if key.startswith("root/out/teams/")}
    assert len(teams) == 2
    if flag == "--teams-only":
        assert keys == teams
        return

    assert keys - teams
    for key in keys - teams:
        assert key.startswith("root/out/players/")
        row = _read_json(s3, "test", key)["games"][0]
        assert row["gamepackKey"] == f"root/packs/{path.name}"
        assert "detail" not in row


def _run_both_builders(monkeypatch, game):
    batch, incremental = FakeS3(), FakeS3()
    _put_json(batch, "test", f"data/gamepack/{game['publicId']}.json.gz", game)
    _run_backfill(monkeypatch, batch, [game["publicId"]])
    update_page_artifacts_for_gamepack(
        s3_client=incremental, bucket="test", root_prefix="data/", page_prefix="pages/", gamepack=game,
    )
    return batch, incremental


def test_only_backfill_falls_back_to_name_for_unknown_player(monkeypatch):
    game = json.loads(gzip.decompress((FIXTURES / "2025-10-23-den-gsw.json.gz").read_bytes()))
    player = next(p for p in game["box"]["teams"]["away"]["players"] if p["stats"]["pts"])
    player["id"] = None
    batch, incremental = _run_both_builders(monkeypatch, game)
    batch_players = {key for _, key in batch.objects if "/players/" in key}
    poller_players = {key for _, key in incremental.objects if "/players/" in key}
    assert batch_players > poller_players
    [extra] = batch_players - poller_players
    assert extra.startswith("data/pages/players/name-")


def test_subsecond_stint_without_other_stats_only_counts_in_poller(monkeypatch):
    game = {
        "publicId": "2025-10-23-den-gsw",
        "box": {
            "teams": {
                "away": {"abbr": "DEN", "players": [{"first": "Test", "last": "Player", "id": 123}]},
                "home": {"abbr": "GSW"},
            },
        },
        "flow": {
            "players": {"away": {"Test Player": []}},
            "segments": {"away": {"Test Player": [{"start": "00:00.4", "end": "00:00"}]}},
        },
    }
    batch, incremental = _run_both_builders(monkeypatch, game)
    key = ("test", "data/pages/players/123/2025-26.json.gz")
    assert key not in batch.objects
    assert key in incremental.objects


def test_stints_join_across_breaks_and_keep_fractions_of_a_second():
    segments = [
        {"quarter": 2, "start": "1200.00", "end": "0616.30"},
        {"quarter": 1, "start": "0046.30", "end": "0000.00"},
        {"quarter": 1, "start": "1200.00", "end": "1200.00"},
        {"quarter": 5, "start": "0500.00", "end": "0100.00"},
    ]
    assert page_artifact_builder.build_stints(segments) == [673.7, 1063.7, 2880, 3120]
    assert page_artifact_builder.build_stints([]) == []


def test_players_have_stints_only_if_they_played_and_the_game_has_them():
    played = {"id": 1, "first": "Tyrese", "last": "Maxey", "stats": {"min": "12:00"}}
    sat = {"id": 2, "first": "Deep", "last": "Bench", "stats": {"min": "00:00"}}
    segments = {"Tyrese Maxey": [{"quarter": 1, "start": "1200.00", "end": "0000.00"}]}
    rows = page_artifact_builder.build_team_player_rows([played, sat], segments)
    assert {row["name"]: row.get("stints") for row in rows} == {
        "Tyrese Maxey": [0, 720], "Deep Bench": None,
    }
    assert all("stints" not in row for row in page_artifact_builder.build_team_player_rows([played, sat]))


def test_player_is_found_when_the_feed_gives_only_a_last_name():
    yang = {"id": 1642905, "first": "Yang", "last": "Hansen"}
    find = page_artifact_builder.resolve_player_flow_key
    assert find(yang, {"Hansen": [], "D. Avdija": []}) == "Hansen"
    assert find(yang, {"Hansen": [], "Y. Hansen": []}) == "Y. Hansen"
    assert find(yang, {"A. Hansen": []}) is None
    assert find({"id": 1, "first": "Nene", "last": ""}, {"": []}) is None
