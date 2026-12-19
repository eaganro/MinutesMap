import re

from nba_game_poller.season_types import derive_season_type


def safe_int(value):
    if value is None:
        return 0
    try:
        return int(value)
    except (TypeError, ValueError):
        try:
            return int(float(value))
        except (TypeError, ValueError):
            return 0


def _playing_time(raw_minutes):
    """Return display minutes and, when supplied, the source's fractional time."""
    raw = str(raw_minutes or "").strip()
    match = (re.fullmatch(r"PT(?:(\d+)M)?(\d+)(\.\d+)?S", raw)
             or re.fullmatch(r"(\d+):(\d+)(\.\d+)?", raw))
    if not match:
        return "00:00", None
    minutes, seconds, fraction = match.groups()
    minutes, seconds = int(minutes or 0), int(seconds)
    exact = minutes * 60 + seconds + float(fraction) if fraction else None
    return f"{minutes:02d}:{seconds:02d}", exact


def normalize_minutes(raw_minutes):
    return _playing_time(raw_minutes)[0]


def _extract_player_id(player):
    if not isinstance(player, dict):
        return None
    for key in ("personId", "playerId", "id"):
        value = safe_int(player.get(key))
        if value > 0:
            return value
    return None


def _extract_player_label(player):
    if not isinstance(player, dict):
        return ""
    first = (player.get("firstName") or player.get("first") or "").strip()
    last = (player.get("familyName") or player.get("last") or "").strip()
    full = f"{first} {last}".strip()
    if full:
        return full
    return (
        player.get("nameI")
        or player.get("name")
        or player.get("familyName")
        or player.get("last")
        or ""
    ).strip()


def build_team_payload(team):
    if not isinstance(team, dict):
        return None
    players = []
    for player in team.get("players") or []:
        if not isinstance(player, dict):
            continue
        stats = player.get("statistics") or {}
        minutes, exact_seconds = _playing_time(stats.get("minutes"))
        box_stats = {
            "pts": safe_int(stats.get("points")),
            "fgm": safe_int(stats.get("fieldGoalsMade")),
            "fga": safe_int(stats.get("fieldGoalsAttempted")),
            "tpm": safe_int(stats.get("threePointersMade")),
            "tpa": safe_int(stats.get("threePointersAttempted")),
            "ftm": safe_int(stats.get("freeThrowsMade")),
            "fta": safe_int(stats.get("freeThrowsAttempted")),
            "oreb": safe_int(stats.get("reboundsOffensive")),
            "dreb": safe_int(stats.get("reboundsDefensive")),
            "ast": safe_int(stats.get("assists")),
            "stl": safe_int(stats.get("steals")),
            "blk": safe_int(stats.get("blocks")),
            "to": safe_int(stats.get("turnovers")),
            "pf": safe_int(stats.get("foulsPersonal")),
            "pm": safe_int(stats.get("plusMinusPoints")),
        }
        # Players can take free throws or be substituted while the clock is stopped.
        if minutes == "00:00" and not exact_seconds and not any(box_stats.values()):
            continue
        if exact_seconds is not None:
            box_stats["secondsExact"] = exact_seconds
        players.append(
            {
                "id": _extract_player_id(player),
                "first": (player.get("firstName") or "").strip(),
                "last": (player.get("familyName") or "").strip(),
                "stats": {"min": minutes, **box_stats},
            }
        )
    return {
        "id": team.get("teamId"),
        "abbr": team.get("teamTricode"),
        "name": team.get("teamName"),
        "players": players,
    }


def build_box_payload(box_game):
    if not isinstance(box_game, dict):
        return None
    return {
        "start": (
            box_game.get("gameEt")
            or box_game.get("gameTimeUTC")
            or box_game.get("gameDateTimeUTC")
        ),
        "seasonType": derive_season_type(box_game, nba_game_id=box_game.get("gameId")),
        "teams": {
            "away": build_team_payload(box_game.get("awayTeam")),
            "home": build_team_payload(box_game.get("homeTeam")),
        },
    }


def _extract_oncourt_players(team):
    if not isinstance(team, dict):
        return []
    players = team.get("players") or []
    selected = []
    seen = set()

    def append_player(player):
        name = _extract_player_label(player)
        if not name or name in seen:
            return
        seen.add(name)
        selected.append({"id": _extract_player_id(player), "name": name})

    for player in players:
        if not isinstance(player, dict):
            continue
        if str(player.get("oncourt") or "").strip() != "1":
            continue
        append_player(player)
    if selected:
        return selected

    for player in players:
        if not isinstance(player, dict):
            continue
        if str(player.get("starter") or "").strip() != "1":
            continue
        append_player(player)
    return selected


def extract_oncourt_names(team):
    return [player.get("name") for player in _extract_oncourt_players(team) if player.get("name")]


def extract_oncourt_ids(team):
    return [player.get("id") for player in _extract_oncourt_players(team) if player.get("id")]


def build_player_label_map(team):
    labels = {}
    players = team.get("players") if isinstance(team, dict) else []
    for player in players or []:
        if not isinstance(player, dict):
            continue
        player_id = _extract_player_id(player)
        if not player_id:
            continue
        label = _extract_player_label(player)
        if label:
            labels[player_id] = label
    return labels


def _format_game_date(box_game):
    game_code = (box_game.get("gameCode") or "").strip()
    if game_code and "/" in game_code:
        date_part = game_code.split("/", 1)[0]
        if len(date_part) == 8 and date_part.isdigit():
            return f"{date_part[:4]}-{date_part[4:6]}-{date_part[6:]}"
    game_time = (
        box_game.get("gameTimeUTC")
        or box_game.get("gameEt")
        or box_game.get("gameDateTimeUTC")
        or ""
    )
    if isinstance(game_time, str) and len(game_time) >= 10:
        return game_time[:10]
    return ""


def build_game_key(box_game, fallback_game_id):
    if not isinstance(box_game, dict):
        return fallback_game_id
    date_str = _format_game_date(box_game)
    away = (box_game.get("awayTeam") or {}).get("teamTricode")
    home = (box_game.get("homeTeam") or {}).get("teamTricode")
    away = (away or "").strip().lower()
    home = (home or "").strip().lower()
    if date_str and away and home:
        return f"{date_str}-{away}-{home}"
    return fallback_game_id
