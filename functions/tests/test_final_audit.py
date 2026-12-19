from copy import deepcopy

import pytest

from nba_game_poller.final_audit import audit_final_game


@pytest.fixture
def game():
    flow = {"periods": 5, "segments": {}, "score": [
        {"quarter": 1, "time": "0600.00", "awayScore": 1, "homeScore": 0, "order": 8},
        {"quarter": 1, "time": "0600.00", "awayScore": 2, "homeScore": 0, "order": 12, "foulOrder": 7},
        {"quarter": 5, "time": "0500.00", "awayScore": 2, "homeScore": 1},
    ]}
    teams = {}
    for side, sign in (("away", 1), ("home", -1)):
        players = []
        segments = {}
        for i in range(6):
            spans = [{"quarter": q, "start": "1200.00" if q < 5 else "0500.00", "end": "0000.00"}
                     for q in range(1, 6)]
            minutes, pm = 53, 1
            if i == 0:
                spans = [dict(spans[0], end="0600.00", endOrder=9)]
                minutes, pm = 6, 2
            elif i == 5:
                spans[0].update(start="0600.00", startOrder=10)
                minutes, pm = 47, -1
            name = f"Player{i}"
            segments[name] = spans
            players.append({"id": i, "first": "", "last": name,
                            "stats": {"min": f"{minutes}:00", "pm": pm * sign}})
        teams[side] = {"players": players}
        flow["segments"][side] = segments
    return {"id": "0020000001", "flow": flow, "box": {"teams": teams}}


def test_foul_before_substitution_and_opening_overtime_point(game):
    before = deepcopy(game)
    assert audit_final_game(game) == []
    assert game == before
    del game["flow"]["score"][1]["foulOrder"]
    assert audit_final_game(game) == [
        "away Player0 plus/minus -1", "away Player5 plus/minus +1",
        "home Player0 plus/minus +1", "home Player5 plus/minus -1",
    ]


def test_detects_gap_and_minutes_but_allows_empty_stints(game):
    game["flow"]["segments"]["away"]["Player0"][0]["end"] = "0602.00"
    game["flow"]["segments"]["home"]["Sub"] = [
        {"quarter": 1, "start": "0600.00", "end": "0600.00"}
    ]
    issues = audit_final_game(game)
    assert "away Q1 invalid lineup at 362s remaining" in issues
    assert "away Player0 time -2s" in issues
    assert not any(issue.startswith("home") for issue in issues)


def test_skip_target_score_game():
    assert audit_final_game({"id": "0030000001", "flow": {"periods": 1}}) == []


def test_legacy_scores_and_fractional_minutes(game):
    for score in game["flow"]["score"]:
        score.pop("order", None)
        score.pop("foulOrder", None)
    team = game["flow"]["segments"]["away"]
    team["Player0"][0].pop("endOrder")
    team["Player5"][0].pop("startOrder")
    team["Player5"][-1]["end"] = "0000.40"
    team["Sub"] = [{"quarter": 5, "start": "0000.40", "end": "0000.00"}]
    assert audit_final_game(game) == []
