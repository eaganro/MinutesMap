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


@pytest.fixture
def fractional_game(game):
    # Like AJ Green's two late substitutions on 2025-02-09. The clocks
    # add 53.30 seconds while the official box credits just 52.13.
    spans = game["flow"]["segments"]["away"]
    for q, clock in [(2, "0008.90"), (3, "0044.40")]:
        spans["Player0"].append({"quarter": q, "start": clock, "end": "0000.00"})
        spans["Player5"][q - 1]["end"] = clock
    players = game["box"]["teams"]["away"]["players"]
    players[0]["stats"].update(min="06:52", secondsExact=412.13)
    players[5]["stats"].update(min="46:07", secondsExact=2767.87)
    return game


@pytest.mark.parametrize("legacy", [True, False])
def test_fraction_pattern_preserves_clocks_and_other_warnings(fractional_game, legacy):
    players = fractional_game["box"]["teams"]["away"]["players"]
    if legacy:
        for player in players:
            player["stats"].pop("secondsExact", None)
    players[0]["stats"]["pm"] += 1
    original = deepcopy(fractional_game)
    assert audit_final_game(fractional_game) == ["away Player0 plus/minus -1"]
    assert fractional_game == original


def test_fraction_pattern_requires_exact_match_across_both_teams(fractional_game):
    fractional_game["box"]["teams"]["home"]["players"][0]["stats"]["secondsExact"] = 360.01
    assert "away Player0 time +1.17s" in audit_final_game(fractional_game)


def test_real_time_gap_is_not_suppressed(fractional_game):
    fractional_game["box"]["teams"]["away"]["players"][0]["stats"].update(
        min="06:51", secondsExact=411.13,
    )
    assert "away Player0 time +2.17s" in audit_final_game(fractional_game)
