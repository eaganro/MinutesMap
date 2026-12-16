"""Stage historical lineup repairs locally, using NBA play-by-play with person IDs.

Inputs are <publicId>.json.gz gamepacks and playbyplay_<nbaGameId>.json feeds.
Only teams with a shared flow key are replayed. The output contains replacement
gamepacks and per-game player page edits. A null row removes a false appearance.
No network access or production writes.
"""

import argparse
import gzip
import json
import sys
from collections import Counter, defaultdict
from copy import deepcopy
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "functions" / "nba-game-poller"))

from nba_game_poller.gamepack_utils import build_player_label_map  # noqa: E402
from nba_game_poller.page_artifact_builder import (  # noqa: E402
    clock_to_seconds,
    derive_game_artifacts,
    minutes_to_seconds,
    player_full_name,
    resolve_player_flow_key,
)
from nba_game_poller.playbyplay_processing import process_playbyplay_payload  # noqa: E402


def shared_labels(game, side):
    flow = game["flow"]
    actions = flow["players"][side]
    counts = Counter(
        resolve_player_flow_key(player, actions)
        for player in game["box"]["teams"][side]["players"]
    )
    return {
        key for key, count in counts.items()
        if key and count > 1 and (actions[key] or flow["segments"][side].get(key))
    }


def validate_rotation(segments, periods):
    # Sweep substitution boundaries, treating all changes at one clock as simultaneous.
    for period in range(1, periods + 1):
        length = 720 if period <= 4 else 300
        changes = defaultdict(int, {0: 0, length: 0})
        for name, stints in segments.items():
            previous = length
            for stint in stints:
                if stint["quarter"] != period:
                    continue
                start, end = (clock_to_seconds(stint[key]) for key in ("start", "end"))
                if not 0 <= end <= start <= previous:
                    raise ValueError(f"Invalid or overlapping stints for {name} in period {period}")
                previous = end
                changes[start] += 1
                changes[end] -= 1
        count = 0
        for clock in sorted(changes, reverse=True):
            count += changes[clock]
            if clock and count != 5:
                raise ValueError(f"{count} players in period {period} with {clock}s left")


def repair_side(game, fresh, side, shared, events):
    flow = game["flow"]
    old_players = flow["players"][side]
    old_segments = flow["segments"][side]
    # Keep the original action text, scores and sequence numbers. Replay determines
    # ownership, including assists and jump balls attributed to the wrong teammate.
    actions = [a for group in old_players.values() for a in group]
    by_seq = {a["seq"]: a for a in actions}
    owners = fresh["players"][side]
    replayed = [a["seq"] for group in owners.values() for a in group]
    if len(actions) != len(by_seq) or Counter(replayed) != Counter(by_seq.keys()):
        raise ValueError("Replay does not account for every original action exactly once")

    players, segments = {}, {}
    for player in game["box"]["teams"][side]["players"]:
        full = player_full_name(player)
        old = resolve_player_flow_key(player, old_players)
        if old in shared and not player.get("id"):
            raise ValueError(f"Missing player ID for {full}")
        if full not in owners:
            if minutes_to_seconds(player["stats"]["min"]):
                raise ValueError(f"Missing replay for {full}")
            continue
        name = full if old in shared or not old else old
        if name in players:
            raise ValueError(f"Ambiguous replay label {name}")
        players[name] = [by_seq[a["seq"]] for a in owners[full]]
        if old in shared:
            for action in players[name]:
                seq = str(action["seq"])
                event = events[seq.removesuffix("a")]
                owner = event.get("assistPersonId" if seq.endswith("a") else "personId")
                if owner != player["id"]:
                    raise ValueError(f"Unverified owner for {full} on play {seq}")
        # These archived scores predate play order. Keep their original clock semantics.
        stints = [
            {k: s[k] for k in ("quarter", "start", "end")}
            for s in fresh["segments"][side][full]
        ]
        previous = old_segments.get(old, [])
        if old not in shared:
            # Preserve harmless zero-length stints on other players.
            old_times = [s for s in previous if s["start"] != s["end"]]
            new_times = [s for s in stints if s["start"] != s["end"]]
            if old_times == new_times:
                stints = previous
        segments[name] = stints
    if sum(map(len, players.values())) != len(actions):
        raise ValueError("Replay includes an unidentified player")
    validate_rotation(segments, flow["periods"])
    flow["players"][side] = players
    flow["segments"][side] = segments


def repair_gamepack(game, play):
    teams = game["box"]["teams"]
    feed = play["game"]
    if not game.get("id") or feed["gameId"] != game["id"]:
        raise ValueError("Wrong play-by-play game ID")
    fresh = process_playbyplay_payload(
        game_id=game["id"], actions=feed["actions"],
        away_team_id=teams["away"]["id"], home_team_id=teams["home"]["id"],
        away_player_labels=build_player_label_map(teams["away"]),
        home_player_labels=build_player_label_map(teams["home"]),
        include_actions=False, include_all_actions=False,
    )
    old = game["flow"]
    scores = [{k: v for k, v in entry.items() if k != "order"} for entry in fresh["score"]]
    if (
        old["score"] != scores
        or old["periods"] != fresh["periods"]
        or any(old["last"][k] != fresh["last"][k] for k in ("quarter", "time", "homeScore", "awayScore"))
    ):
        raise ValueError("Replay differs from the archived game clock or scoring timeline")

    events = {str(a["actionNumber"]): a for a in feed["actions"]}
    if len(events) != len(feed["actions"]):
        raise ValueError("Duplicate play-by-play event numbers")
    patched = deepcopy(game)
    for side in ("away", "home"):
        shared = shared_labels(game, side)
        if shared:
            repair_side(patched, fresh, side, shared, events)
            if shared_labels(patched, side):
                raise ValueError(f"Unresolved player collision on {side}")
    return patched


def player_rows(game):
    derived = derive_game_artifacts(
        gamepack=game, root_prefix="data/", gamepack_prefix="gamepack/", page_prefix="pages/",
    )
    return {item["seasonKey"]: item["row"] for item in derived["players"]}


def review_rotation(game, repaired):
    """Flag box score discrepancies without moving a substitution to force a match."""
    flow = repaired["flow"]

    def margin(period, clock):
        # Without play order a basket at a substitution clock belongs to the outgoing five.
        for score in reversed(flow["score"]):
            if score["quarter"] < period or (
                score["quarter"] == period and clock_to_seconds(score["time"]) >= clock_to_seconds(clock)
            ):
                return int(score["homeScore"]) - int(score["awayScore"])
        return 0

    for side in ("away", "home"):
        shared = shared_labels(game, side)
        if not shared:
            continue
        for player in game["box"]["teams"][side]["players"]:
            old = resolve_player_flow_key(player, game["flow"]["players"][side])
            name = player_full_name(player) if old in shared else old
            stints = flow["segments"][side].get(name, [])
            if old not in shared and stints == game["flow"]["segments"][side].get(old, []):
                continue
            seconds = sum(clock_to_seconds(s["start"]) - clock_to_seconds(s["end"]) for s in stints)
            pm = sum(margin(s["quarter"], s["end"]) - margin(s["quarter"], s["start"]) for s in stints)
            stats = player["stats"]
            seconds_delta = round(seconds - minutes_to_seconds(stats["min"]), 2)
            pm_delta = (pm if side == "home" else -pm) - stats["pm"]
            if abs(seconds_delta) >= 1 or pm_delta:
                yield {"player": name, "secondsDelta": seconds_delta, "plusMinusDelta": pm_delta}


def stage(game_dir, play_dir, output):
    output.mkdir(parents=True, exist_ok=False)
    edits = defaultdict(dict)
    review = {}
    for path in sorted(game_dir.glob("20*.json.gz")):
        game = json.loads(gzip.decompress(path.read_bytes()))
        if not any(shared_labels(game, side) for side in ("away", "home")):
            continue
        if path.name != f'{game["publicId"]}.json.gz' or not str(game["id"]).isdigit():
            raise ValueError(f"Invalid game identifier in {path.name}")
        play = json.loads((play_dir / f'playbyplay_{game["id"]}.json').read_text())
        repaired = repair_gamepack(game, play)
        issues = list(review_rotation(game, repaired))
        if issues:
            review[game["publicId"]] = issues
        before, after = player_rows(game), player_rows(repaired)
        for key in sorted(before.keys() | after.keys()):
            if before.get(key) != after.get(key):
                edits[key][game["publicId"]] = after.get(key)
        (output / path.name).write_bytes(gzip.compress(json.dumps(repaired).encode(), mtime=0))
    (output / "player-edits.json").write_text(json.dumps(edits))
    (output / "review.json").write_text(json.dumps(review, indent=2))
    print(f"Staged {len(list(output.glob('*.json.gz')))} gamepacks and edits for {len(edits)} player pages.")
    print(f"{len(review)} games with discrepancies listed in review.json.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game_dir", type=Path)
    parser.add_argument("play_dir", type=Path)
    parser.add_argument("output", type=Path, help="New directory for review")
    args = parser.parse_args()
    stage(args.game_dir, args.play_dir, args.output)
