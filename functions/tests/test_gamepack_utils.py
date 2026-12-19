import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "functions" / "nba-game-poller"))

from nba_game_poller.gamepack_utils import build_box_payload, build_team_payload  # noqa: E402


def test_build_team_payload_excludes_zero_minute_players_without_stats():
    team = {
        "teamId": 1610612755,
        "teamTricode": "PHI",
        "teamName": "76ers",
        "players": [
            {
                "personId": 1,
                "firstName": "Tyrese",
                "familyName": "Maxey",
                "statistics": {
                    "minutes": "33:42",
                    "points": 14,
                    "fieldGoalsMade": 5,
                    "fieldGoalsAttempted": 13,
                },
            },
            {
                "personId": 2,
                "firstName": "Charles",
                "familyName": "Bassey",
                "statistics": {
                    "minutes": "00:00",
                    "points": 0,
                    "fieldGoalsMade": 0,
                    "fieldGoalsAttempted": 0,
                },
            },
            {
                "personId": 3,
                "firstName": "Joel",
                "familyName": "Embiid",
                "statistics": {
                    "minutes": "PT31M00.00S",
                    "points": 24,
                    "fieldGoalsMade": 8,
                    "fieldGoalsAttempted": 15,
                },
            },
        ],
    }

    payload = build_team_payload(team)

    assert payload["abbr"] == "PHI"
    assert [player["id"] for player in payload["players"]] == [1, 3]
    assert [player["stats"]["min"] for player in payload["players"]] == ["33:42", "31:00"]


def test_zero_minute_players_keep_recorded_stats():
    # Indiana at Minnesota, March 17, 2025. Freeman made two free throws
    # without any game clock elapsing during his stint.
    team = {"players": [
        {"personId": 1, "statistics": {
            "minutes": "PT00M00.00S", "points": 2, "freeThrowsMade": 2, "freeThrowsAttempted": 2,
        }},
        {"personId": 2, "statistics": {"minutes": "00:00", "plusMinusPoints": -1}},
        {"personId": 3, "statistics": {"minutes": "00:00", "freeThrowsAttempted": 1}},
        {"personId": 4, "statistics": {"minutes": "00:00", "points": "0"}},
    ]}
    players = build_team_payload(team)["players"]
    assert [p["id"] for p in players] == [1, 2, 3]
    assert players[0]["stats"]["min"] == "00:00"
    assert players[0]["stats"]["pts"] == players[0]["stats"]["ftm"] == 2
    assert players[1]["stats"]["pm"] == -1
    assert players[2]["stats"]["fta"] == 1


def test_build_box_payload_adds_canonical_season_type_from_game_id():
    payload = build_box_payload(
        {
            "gameId": "0052500001",
            "gameTimeUTC": "2026-04-15T23:00:00Z",
            "awayTeam": {"teamId": 1, "teamTricode": "ATL", "teamName": "Hawks", "players": []},
            "homeTeam": {"teamId": 2, "teamTricode": "MIA", "teamName": "Heat", "players": []},
        }
    )

    assert payload["seasonType"] == "play_in"


def test_box_preserves_fractional_minutes_and_subsecond_appearances():
    players = build_team_payload({"players": [
        {"personId": i, "statistics": {"minutes": minutes}}
        for i, minutes in enumerate(["PT24M31.13S", "PT0.90S", "01:02.4", "PT01M00.00S", "07:05"])
    ]})["players"]
    assert [(p["stats"]["min"], p["stats"].get("secondsExact")) for p in players] == [
        ("24:31", 1471.13), ("00:00", 0.9), ("01:02", 62.4), ("01:00", 60), ("07:05", None),
    ]
