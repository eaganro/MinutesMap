"""Read-only checks of a completed gamepack against its box score."""

from collections import Counter, defaultdict
from math import inf

from nba_game_poller.page_artifact_builder import (
    clock_to_seconds, minutes_to_seconds, resolve_player_flow_key,
)


def _scoring_events(scores):
    # Match the client's playMoments.js. Compute deltas in scoreboard order
    # before crediting free throws to the players on court at the foul.
    def score_key(score):
        return score["quarter"], -clock_to_seconds(score["time"]), score.get("order", 0)

    previous = 0
    for score in sorted(scores, key=score_key):
        margin = int(score["homeScore"]) - int(score["awayScore"])
        order = score.get("order", 0)
        moment = (clock_to_seconds(score["time"]), -min(order, score.get("foulOrder", order)))
        if margin != previous:
            yield score["quarter"], moment, margin - previous
        previous = margin


def _check_team(segments, players, periods, scores, sign):
    issues = []
    seconds = Counter()
    plus_minus = Counter()
    changes = defaultdict(lambda: defaultdict(Counter))
    for name, spans in segments.items():
        for span in spans:
            q = span["quarter"]
            length = 720 if q <= 4 else 300
            start = clock_to_seconds(span["start"])
            end = clock_to_seconds(span["end"])
            if not 1 <= q <= periods or not 0 <= end <= start <= length:
                issues.append(f"{name} invalid stint Q{q}")
                continue
            seconds[name] += start - end
            changes[q][start][name] += 1
            changes[q][end][name] -= 1
            # More time remaining sorts earlier. At a tied clock the
            # outgoing player gets an unordered score, except at the period start.
            enter = (start, -span.get("startOrder", -inf if start == length else inf))
            leave = (end, -span.get("endOrder", -inf if end == length else inf))
            for moment, delta in scores[q]:
                if enter > moment >= leave:
                    plus_minus[name] += sign * delta

    for q in range(1, periods + 1):
        active = Counter()
        length = 720 if q <= 4 else 300
        for clock in sorted({length, *changes[q]}, reverse=True):
            active.update(changes[q][clock])
            if clock and (sum(active.values()) != 5 or any(n not in (0, 1) for n in active.values())):
                issues.append(f"Q{q} invalid lineup at {clock:g}s remaining")
                break

    seen = set()
    for player in players:
        stats = player["stats"]
        name = resolve_player_flow_key(player, segments)
        expected = minutes_to_seconds(stats["min"])
        if name is None:
            if expected or stats["pm"]:
                issues.append(f"player {player['id']} missing from rotation")
            continue
        if name in seen:
            issues.append(f"{name} shared by multiple players")
            continue
        seen.add(name)
        # Box minutes truncate fractional seconds.
        gap = round(seconds[name] - expected, 3)
        if abs(gap) >= 1:
            issues.append(f"{name} time {gap:+g}s")
        if plus_minus[name] != stats["pm"]:
            issues.append(f"{name} plus/minus {plus_minus[name] - stats['pm']:+d}")
    # A player with less than one second and no stats may be omitted from the box.
    for name in segments.keys() - seen:
        if seconds[name] >= 1 or plus_minus[name]:
            issues.append(f"{name} missing from box")
    return issues


def audit_final_game(gamepack):
    """Return discrepancies for standard games. Deltas are rotation minus box."""
    flow = gamepack["flow"]
    periods = flow["periods"]
    if periods < 4 or str(gamepack["id"]).startswith("003"):
        return []
    scores = defaultdict(list)
    for q, moment, delta in _scoring_events(flow["score"]):
        scores[q].append((moment, delta))
    issues = []
    for side, sign in (("away", -1), ("home", 1)):
        team = gamepack["box"]["teams"][side]
        problems = _check_team(flow["segments"][side], team["players"], periods, scores, sign)
        issues.extend(f"{side} {problem}" for problem in problems)
    return issues
