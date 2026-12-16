import gzip
import json
import sys
from copy import deepcopy
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "jobs"))

import repair_gamepack_collisions as repair  # noqa: E402


def finals_game(day):
    path = ROOT / "functions/tests/fixtures/page_artifacts" / f"2025-06-{day}-ind-okc.json.gz"
    return json.loads(gzip.decompress(path.read_bytes()))


def merge_williams(game):
    legacy = deepcopy(game)
    for field in ("players", "segments"):
        group = legacy["flow"][field]["home"]
        group["J. Williams"] = group.pop("Jalen Williams") + group.pop("Jaylin Williams", [])
    return legacy


@pytest.mark.parametrize("day", ["05", "08"])
def test_repair_separates_stints_and_removes_false_appearances(day, monkeypatch):
    game = finals_game(day)
    legacy = merge_williams(game)
    assert repair.shared_labels(legacy, "home") == {"J. Williams"}

    # Reconstruct just the identity fields for the archived actions. The full raw
    # NBA feed isn't checked in, so supply its verified replay at the parser boundary.
    events = {}
    for name, pid in [("Jalen Williams", 1631114), ("Jaylin Williams", 1631119)]:
        for action in game["flow"]["players"]["home"].get(name, []):
            seq = str(action["seq"])
            number = int(seq.removesuffix("a"))
            event = events.setdefault(number, {"actionNumber": number})
            event["assistPersonId" if seq.endswith("a") else "personId"] = pid
    play = {"game": {"gameId": game["id"], "actions": list(events.values())}}

    def replay(**kwargs):
        assert kwargs["home_player_labels"][1631114] == "Jalen Williams"
        assert kwargs["home_player_labels"][1631119] == "Jaylin Williams"
        fresh = deepcopy(game["flow"])
        for field in ("players", "segments"):
            group = fresh[field]["home"]
            for player in game["box"]["teams"]["home"]["players"]:
                key = repair.resolve_player_flow_key(player, group)
                if key:
                    group[repair.player_full_name(player)] = group.pop(key)
        return fresh

    monkeypatch.setattr(repair, "process_playbyplay_payload", replay)
    result = repair.repair_gamepack(legacy, play)
    assert result == game
    assert legacy == merge_williams(game)
    assert not repair.shared_labels(result, "home")
    assert not list(repair.review_rotation(legacy, result))
    assert repair.repair_gamepack(result, play) == result
    jaylin = "pages/players/1631119/2024-25.json"
    assert jaylin in repair.player_rows(legacy)
    assert (jaylin in repair.player_rows(result)) == (day == "08")

    events[next(iter(events))].update(personId=0, assistPersonId=0)
    with pytest.raises(ValueError, match="Unverified owner"):
        repair.repair_gamepack(legacy, play)


def test_rejects_wrong_game_and_differing_scores(monkeypatch):
    game = merge_williams(finals_game("08"))
    with pytest.raises(ValueError, match="game ID"):
        repair.repair_gamepack(game, {"game": {"gameId": "other"}})
    flow = deepcopy(game["flow"])
    flow["score"].pop()
    monkeypatch.setattr(repair, "process_playbyplay_payload", lambda **kwargs: flow)
    with pytest.raises(ValueError, match="scoring timeline"):
        repair.repair_gamepack(game, {"game": {"gameId": game["id"], "actions": []}})


def test_rejects_incomplete_rotation():
    segments = finals_game("08")["flow"]["segments"]["home"]
    del segments["Jaylin Williams"]
    with pytest.raises(ValueError, match="4 players in period 4"):
        repair.validate_rotation(segments, 4)
