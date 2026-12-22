"""Build team and player season pages for incremental updates and batch backfills.

The callers own storage, schedule selection and pruning. This module works
only with decoded gamepacks, schedule entries and season artifacts.
"""

import re
from collections import Counter
from datetime import datetime, timezone

from nba_game_poller.season_types import CANONICAL_SEASON_TYPES, derive_season_type

GAME_KEY_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})-[a-z0-9]+-[a-z0-9]+$")
NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def parse_date(value):
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        return None


def extract_date_from_game_key(game_key):
    match = GAME_KEY_RE.match((game_key or "").strip())
    return match.group(1) if match else None


def safe_int(value):
    if value in (None, ""):
        return 0
    try:
        return int(value)
    except (TypeError, ValueError):
        try:
            return int(float(value))
        except (TypeError, ValueError):
            return 0


def safe_float(value):
    if value in (None, ""):
        return 0.0
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def normalize_minutes(value):
    raw = str(value or "").strip()
    if not raw:
        return "00:00"
    if ":" not in raw:
        return "00:00"
    mins, secs = raw.split(":", 1)
    return f"{safe_int(mins):02d}:{safe_int(secs):02d}"


def minutes_to_seconds(value):
    normalized = normalize_minutes(value)
    mins, secs = normalized.split(":", 1)
    return safe_int(mins) * 60 + safe_int(secs)


def seconds_to_clock(total_seconds):
    total_seconds = max(0, safe_int(round(total_seconds)))
    minutes, seconds = divmod(total_seconds, 60)
    return f"{minutes:02d}:{seconds:02d}"


def clock_to_seconds(value):
    raw = str(value or "").strip().upper()
    if not raw:
        return 0.0
    if raw.startswith("PT"):
        raw = raw[2:]
    if raw.endswith("S"):
        raw = raw[:-1]
    if "M" in raw:
        mins, secs = raw.split("M", 1)
        return safe_int(mins) * 60 + safe_float(secs)
    if ":" in raw:
        mins, secs = raw.split(":", 1)
        return safe_int(mins) * 60 + safe_float(secs)
    compact = re.match(r"^(\d+)(\d{2})(?:\.(\d+))?$", raw)
    if compact:
        minutes = safe_int(compact.group(1))
        seconds = safe_int(compact.group(2))
        fraction = compact.group(3) or "0"
        return minutes * 60 + seconds + safe_float(f"0.{fraction}")
    return 0.0


def iso_utc_now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def derive_season_label(date_str):
    parsed = parse_date(date_str)
    if not parsed:
        return ""
    start_year = parsed.year if parsed.month >= 10 else parsed.year - 1
    return f"{start_year}-{(start_year + 1) % 100:02d}"


def player_full_name(player):
    first = str((player or {}).get("first") or "").strip()
    last = str((player or {}).get("last") or "").strip()
    full = f"{first} {last}".strip()
    return full


def normalize_player_name(value):
    text = str(value or "").strip().lower()
    text = re.sub(r"\s+", " ", text)
    return text


def slugify(value):
    text = normalize_player_name(value)
    text = NON_ALNUM_RE.sub("-", text)
    return text.strip("-")


def player_key_candidates(player):
    full = player_full_name(player)
    first = str((player or {}).get("first") or "").strip()
    last = str((player or {}).get("last") or "").strip()
    player_id = safe_int((player or {}).get("id"))
    candidates = []
    if full:
        candidates.append(full)
    if first and last:
        candidates.append(f"{first[:1]}. {last}")
    if full and player_id > 0:
        candidates.append(f"{full}#{player_id}")
    if first and last and player_id > 0:
        candidates.append(f"{first[:1]}. {last}#{player_id}")
    return candidates


def resolve_player_flow_key(player, player_map):
    if not isinstance(player_map, dict):
        return None
    for candidate in player_key_candidates(player):
        if candidate in player_map:
            return candidate
    normalized_candidates = {normalize_player_name(candidate) for candidate in player_key_candidates(player)}
    normalized_matches = [
        key for key in player_map.keys() if normalize_player_name(key) in normalized_candidates
    ]
    if len(normalized_matches) == 1:
        return normalized_matches[0]
    full = player_full_name(player)
    player_id = safe_int((player or {}).get("id"))
    if not full:
        return None
    normalized_full = normalize_player_name(full)
    prefix = f"{full}#"
    matches = [
        key
        for key in player_map.keys()
        if key == full
        or key.startswith(prefix)
        or normalize_player_name(key) == normalized_full
        or normalize_player_name(key).startswith(f"{normalized_full}#")
    ]
    if len(matches) == 1:
        return matches[0]
    if player_id > 0:
        exact = f"{full}#{player_id}"
        if exact in player_map:
            return exact
    # The feed sometimes gives only a last name ("Hansen" for Yang Hansen).
    last = str((player or {}).get("last") or "").strip()
    return last if last and last in player_map else None


def build_identity_registry(gamepacks):
    by_team_name = {}
    by_name_ids = {}

    for gamepack in gamepacks or []:
        box = (gamepack or {}).get("box") or {}
        teams = box.get("teams") or {}
        for side in ("away", "home"):
            team = teams.get(side) or {}
            team_abbr = str(team.get("abbr") or "").strip().upper()
            for player in team.get("players") or []:
                full_name = player_full_name(player)
                if not full_name:
                    continue
                player_id = safe_int(player.get("id"))
                if player_id <= 0:
                    continue
                normalized_name = normalize_player_name(full_name)
                if team_abbr:
                    by_team_name[(team_abbr, normalized_name)] = player_id
                by_name_ids.setdefault(normalized_name, set()).add(player_id)

    unique_by_name = {
        name: next(iter(ids))
        for name, ids in by_name_ids.items()
        if len(ids) == 1
    }
    return {
        "byTeamName": by_team_name,
        "uniqueByName": unique_by_name,
    }


def resolve_player_identity(player, team_abbr, registry):
    full_name = player_full_name(player)
    official_id = safe_int((player or {}).get("id"))
    # Only a backfill can recover an ID across games or emit a name-based key.
    if official_id <= 0 and registry is None:
        return None
    normalized_name = normalize_player_name(full_name)
    team_abbr = str(team_abbr or "").strip().upper()

    if official_id <= 0 and normalized_name:
        official_id = safe_int((registry.get("byTeamName") or {}).get((team_abbr, normalized_name)))
    if official_id <= 0 and normalized_name:
        official_id = safe_int((registry.get("uniqueByName") or {}).get(normalized_name))

    return {
        "id": official_id or None,
        "key": str(official_id) if official_id > 0 else f"name-{slugify(full_name) or 'unknown'}",
        "name": full_name,
    }


def build_team_meta(team):
    if not isinstance(team, dict):
        return {"id": 0, "abbr": "", "name": ""}
    return {
        "id": safe_int(team.get("id")),
        "abbr": str(team.get("abbr") or "").strip().upper(),
        "name": str(team.get("name") or "").strip(),
    }


def build_player_box_stats(player):
    stats = ((player or {}).get("stats") or {}) if isinstance(player, dict) else {}
    oreb = safe_int(stats.get("oreb"))
    dreb = safe_int(stats.get("dreb"))
    return {
        "min": normalize_minutes(stats.get("min")),
        "seconds": minutes_to_seconds(stats.get("min")),
        "pts": safe_int(stats.get("pts")),
        "fgm": safe_int(stats.get("fgm")),
        "fga": safe_int(stats.get("fga")),
        "tpm": safe_int(stats.get("tpm")),
        "tpa": safe_int(stats.get("tpa")),
        "ftm": safe_int(stats.get("ftm")),
        "fta": safe_int(stats.get("fta")),
        "oreb": oreb,
        "dreb": dreb,
        "reb": oreb + dreb,
        "ast": safe_int(stats.get("ast")),
        "stl": safe_int(stats.get("stl")),
        "blk": safe_int(stats.get("blk")),
        "to": safe_int(stats.get("to")),
        "pf": safe_int(stats.get("pf")),
        "pm": safe_int(stats.get("pm")),
    }


def player_has_output(box_stats, actions, segments, *, round_segment_seconds):
    if box_stats.get("seconds", 0) > 0 or actions:
        return True
    numeric_keys = ("pts", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "reb", "ast", "stl", "blk", "to", "pf")
    if any(safe_int(box_stats.get(key)) for key in numeric_keys):
        return True

    # Backfills historically used whole seconds from the play-by-play summary.
    # The poller counts even a fraction of a second on court.
    seconds = 0.0
    for seg in segments:
        duration = clock_to_seconds(seg.get("start")) - clock_to_seconds(seg.get("end"))
        if duration > 0:
            if not round_segment_seconds:
                return True
            seconds += duration
    return round(seconds) > 0


def aggregate_team_player_stats(players):
    totals = {
        "seconds": 0,
        "pts": 0,
        "fgm": 0,
        "fga": 0,
        "tpm": 0,
        "tpa": 0,
        "ftm": 0,
        "fta": 0,
        "oreb": 0,
        "dreb": 0,
        "reb": 0,
        "ast": 0,
        "stl": 0,
        "blk": 0,
        "to": 0,
        "pf": 0,
    }
    for player in players or []:
        stats = build_player_box_stats(player)
        for key in totals.keys():
            totals[key] += safe_int(stats.get(key))
    totals["min"] = seconds_to_clock(totals["seconds"])
    return totals


def elapsed_seconds(period, clock):
    """Seconds from tip-off, from a period and the time left in it."""
    if period <= 4:
        return (period - 1) * 720 + 720 - clock_to_seconds(clock)
    return 2880 + (period - 5) * 300 + 300 - clock_to_seconds(clock)


def build_stints(segments):
    """When a player was on court, as [in, out, in, out, ...] in seconds from tip-off.

    Stretches that meet, as across a quarter break, are joined. The site builds a team's
    rotation from these (front/src/domain/season/rotation.js) instead of from every game.
    """
    spans = []
    for segment in segments or []:
        period = safe_int(segment.get("quarter") or segment.get("period"))
        if period > 0:
            start, end = (round(elapsed_seconds(period, segment.get(key)), 2) for key in ("start", "end"))
            if end > start:
                spans.append((start, end))
    stints = []
    for start, end in sorted(spans):
        if stints and start <= stints[-1]:
            stints[-1] = max(stints[-1], end)
        else:
            stints += [start, end]
    return [int(value) if value == int(value) else value for value in stints]


def build_team_player_rows(players, segments_map=None):
    rows = []
    for player in players or []:
        name = player_full_name(player)
        player_id = safe_int(player.get("id")) or None
        if not name and player_id is None:
            continue
        row = {
            "playerId": player_id,
            "name": name,
            "box": build_player_box_stats(player),
        }
        if segments_map and row["box"]["seconds"] > 0:
            flow_key = resolve_player_flow_key(player, segments_map)
            row["stints"] = build_stints(segments_map.get(flow_key))
        rows.append(row)
    rows.sort(key=lambda item: (item.get("name") or "", item.get("playerId") or 0))
    return rows


def pick_team_leader(players, stat_key):
    best = None
    for player in players or []:
        name = player_full_name(player)
        if not name:
            continue
        stats = build_player_box_stats(player)
        value = safe_int(stats.get(stat_key))
        candidate = {"id": safe_int(player.get("id")) or None, "name": name, "value": value}
        if best is None or candidate["value"] > best["value"]:
            best = candidate
    return best or {"id": None, "name": "", "value": 0}


def game_period_count(flow):
    """Periods the game lasted (4, or more with overtime), for every player in it."""
    flow = flow if isinstance(flow, dict) else {}
    last = flow.get("last") or {}
    return max(4, safe_int(flow.get("periods")), safe_int(last.get("quarter")))


def build_team_game_row(
    *,
    season,
    season_type,
    game_id,
    nba_game_id,
    start,
    date_str,
    side,
    opponent,
    team_players,
    team_score,
    opp_score,
    gamepack_key,
    periods,
    segments_map=None,
):
    team_stats = aggregate_team_player_stats(team_players)
    return {
        "gameId": game_id,
        "nbaGameId": nba_game_id,
        "date": date_str,
        "start": start,
        "homeAway": side,
        "season": season,
        "seasonType": season_type,
        "opponentId": safe_int(opponent.get("id")),
        "opponentAbbr": opponent.get("abbr"),
        "opponentName": opponent.get("name"),
        "result": "W" if team_score > opp_score else "L" if team_score < opp_score else "T",
        "teamScore": team_score,
        "oppScore": opp_score,
        "periods": periods,
        "teamStats": team_stats,
        "leaders": {
            "pts": pick_team_leader(team_players, "pts"),
            "reb": pick_team_leader(team_players, "reb"),
            "ast": pick_team_leader(team_players, "ast"),
        },
        "players": build_team_player_rows(team_players, segments_map),
        "playerCount": sum(1 for player in team_players or [] if player_full_name(player)),
        "gamepackKey": gamepack_key,
    }


def build_scheduled_team_game_row(
    *,
    season,
    season_type,
    schedule_game,
    side,
    opponent,
    gamepack_key,
):
    if side == "home":
        team_score = safe_int(schedule_game.get("homescore"))
        opp_score = safe_int(schedule_game.get("awayscore"))
    else:
        team_score = safe_int(schedule_game.get("awayscore"))
        opp_score = safe_int(schedule_game.get("homescore"))
    return {
        "gameId": str(schedule_game.get("id") or "").strip(),
        "nbaGameId": str(schedule_game.get("nbaGameId") or "").strip(),
        "date": str(schedule_game.get("date") or "").strip(),
        "start": str(schedule_game.get("starttime") or "").strip() or None,
        "homeAway": side,
        "season": season,
        "seasonType": season_type,
        "opponentId": safe_int(opponent.get("id")),
        "opponentAbbr": opponent.get("abbr"),
        "opponentName": opponent.get("name"),
        "status": str(schedule_game.get("status") or "").strip(),
        "played": False,
        "result": None,
        "teamScore": team_score,
        "oppScore": opp_score,
        "teamStats": {},
        "leaders": {},
        "players": [],
        "playerCount": 0,
        "gamepackKey": gamepack_key,
    }


def schedule_date(schedule_game):
    date_str = str(schedule_game.get("date") or "").strip()
    return date_str or str(schedule_game.get("starttime") or "").strip()[:10]


def derive_scheduled_team_artifacts(schedule_game, *, team_names=None, gamepack_key=None):
    if not isinstance(schedule_game, dict):
        return []
    game_id = str(schedule_game.get("id") or "").strip()
    date_str = schedule_date(schedule_game)
    if not game_id or not date_str:
        return []
    away_abbr = str(schedule_game.get("awayteam") or "").strip().upper()
    home_abbr = str(schedule_game.get("hometeam") or "").strip().upper()
    if not away_abbr or not home_abbr:
        return []
    season = derive_season_label(date_str)
    season_type = derive_season_type(
        schedule_game,
        nba_game_id=schedule_game.get("nbaGameId"),
    )
    team_names = team_names or {}
    away_team = {
        "id": safe_int(schedule_game.get("awayTeamId")),
        "abbr": away_abbr,
        "name": team_names.get(away_abbr, ""),
    }
    home_team = {
        "id": safe_int(schedule_game.get("homeTeamId")),
        "abbr": home_abbr,
        "name": team_names.get(home_abbr, ""),
    }
    schedule_game = {**schedule_game, "date": date_str}
    return [
        {
            "team": team,
            "season": season,
            "row": build_scheduled_team_game_row(
                season=season,
                season_type=season_type,
                schedule_game=schedule_game,
                side=side,
                opponent=opponent,
                gamepack_key=gamepack_key,
            ),
        }
        for side, team, opponent in (("away", away_team, home_team), ("home", home_team, away_team))
    ]


def season_key_for_player(page_prefix, player_id, season):
    return f"{page_prefix}players/{player_id}/{season}.json"


def season_key_for_team(page_prefix, team_abbr, season):
    return f"{page_prefix}teams/{team_abbr}/{season}.json"


def build_player_game_row(*, team_row, team, identity, box_stats, actions, segments, include_detail):
    row = {
        "gameId": team_row["gameId"],
        "nbaGameId": team_row["nbaGameId"],
        "date": team_row["date"],
        "start": team_row["start"],
        "season": team_row["season"],
        "seasonType": team_row["seasonType"],
        "homeAway": team_row["homeAway"],
        "result": team_row["result"],
        "teamScore": team_row["teamScore"],
        "oppScore": team_row["oppScore"],
        "periods": team_row["periods"],
        "teamId": safe_int(team.get("id")),
        "teamAbbr": team.get("abbr"),
        "teamName": team.get("name"),
        "opponentId": team_row["opponentId"],
        "opponentAbbr": team_row["opponentAbbr"],
        "opponentName": team_row["opponentName"],
        "box": box_stats,
        "gamepackKey": team_row["gamepackKey"],
    }
    if include_detail:
        row["detail"] = {"actions": actions, "segments": segments}
    row["playerId"] = identity["id"]
    row["playerKey"] = identity["key"]
    return row


def derive_game_artifacts(
    *,
    gamepack,
    root_prefix,
    gamepack_prefix,
    page_prefix,
    identity_registry=None,
    round_segment_seconds=True,
    include_player_detail=True,
):
    """Derive both sides of a game. Without a registry, require official player IDs."""
    if not isinstance(gamepack, dict):
        raise ValueError("Gamepack payload must be an object.")

    box = gamepack.get("box") or {}
    teams = box.get("teams") or {}
    away_team = build_team_meta(teams.get("away"))
    home_team = build_team_meta(teams.get("home"))
    away_players = (teams.get("away") or {}).get("players") or []
    home_players = (teams.get("home") or {}).get("players") or []
    flow = gamepack.get("flow") or {}

    game_id = str(gamepack.get("publicId") or "").strip()
    nba_game_id = str(gamepack.get("id") or gamepack.get("nbaGameId") or "").strip()
    start = str(box.get("start") or "").strip() or None
    date_str = extract_date_from_game_key(game_id) or (start[:10] if start and len(start) >= 10 else "")
    if not date_str:
        raise ValueError(f"Could not determine game date for {game_id or nba_game_id}.")
    season = derive_season_label(date_str)
    season_type = derive_season_type(gamepack, box, nba_game_id=nba_game_id)
    gamepack_key = f"{root_prefix}{gamepack_prefix}{game_id}.json.gz"
    periods = game_period_count(flow)

    last = flow.get("last") or {}
    away_score = safe_int(last.get("awayScore"))
    home_score = safe_int(last.get("homeScore"))
    if away_score == 0 and home_score == 0:
        away_score = aggregate_team_player_stats(away_players).get("pts", 0)
        home_score = aggregate_team_player_stats(home_players).get("pts", 0)

    team_rows = []
    player_rows = []
    for side, team, opponent, team_players, team_score, opp_score in (
        ("away", away_team, home_team, away_players, away_score, home_score),
        ("home", home_team, away_team, home_players, home_score, away_score),
    ):
        segments_map = (flow.get("segments") or {}).get(side) or {}
        team_row = build_team_game_row(
            season=season,
            season_type=season_type,
            game_id=game_id,
            nba_game_id=nba_game_id,
            start=start,
            date_str=date_str,
            side=side,
            opponent=opponent,
            team_players=team_players,
            team_score=team_score,
            opp_score=opp_score,
            gamepack_key=gamepack_key,
            periods=periods,
            segments_map=segments_map,
        )
        team_rows.append({"team": team, "season": season, "row": team_row})

        player_map = (flow.get("players") or {}).get(side) or {}
        for player in team_players:
            identity = resolve_player_identity(player, team.get("abbr"), identity_registry)
            if identity is None:
                continue
            flow_key = resolve_player_flow_key(player, player_map)
            actions = list(player_map.get(flow_key) or []) if flow_key else []
            segments = list(segments_map.get(flow_key) or []) if flow_key else []
            box_stats = build_player_box_stats(player)
            if not player_has_output(box_stats, actions, segments, round_segment_seconds=round_segment_seconds):
                continue
            season_key = season_key_for_player(page_prefix, identity["key"], season)
            row = build_player_game_row(
                team_row=team_row,
                team=team,
                identity=identity,
                box_stats=box_stats,
                actions=actions,
                segments=segments,
                include_detail=include_player_detail,
            )
            player_rows.append(
                {
                    "player": {
                        "id": identity["id"],
                        "key": identity["key"],
                        "first": str(player.get("first") or "").strip(),
                        "last": str(player.get("last") or "").strip(),
                        "name": identity["name"],
                    },
                    "team": team,
                    "season": season,
                    "seasonKey": season_key,
                    "row": row,
                }
            )

    return {
        "gameId": game_id,
        "date": date_str,
        "season": season,
        "seasonType": season_type,
        "teams": team_rows,
        "players": player_rows,
    }


def init_team_artifact(team, season):
    return {
        "schemaVersion": 1,
        "updatedAt": iso_utc_now(),
        "season": season,
        "team": {
            "id": safe_int(team.get("id")),
            "abbr": team.get("abbr"),
            "name": team.get("name"),
        },
        "games": [],
        "players": [],
        "record": {"wins": 0, "losses": 0, "ties": 0},
        "totals": {},
        "averages": {},
        "bySeasonType": {},
    }


def init_player_artifact(player, season):
    return {
        "schemaVersion": 1,
        "updatedAt": iso_utc_now(),
        "season": season,
        "player": {
            "id": safe_int(player.get("id")) or None,
            "key": str(player.get("key") or "").strip(),
            "first": player.get("first"),
            "last": player.get("last"),
            "name": player.get("name"),
        },
        "teams": [],
        "games": [],
        "record": {"wins": 0, "losses": 0, "ties": 0},
        "totals": {},
        "averages": {},
        "bySeasonType": {},
    }


def game_sort_key(game):
    return (game.get("date") or "", game.get("start") or "", game.get("gameId") or "")


def upsert_game_row(games, row):
    row = dict(row)
    game_id = row.get("gameId")
    replaced = False
    updated = []
    for existing in games or []:
        if existing.get("gameId") == game_id:
            updated.append(row)
            replaced = True
        else:
            updated.append(existing)
    if not replaced:
        updated.append(row)
    updated.sort(key=game_sort_key)
    return updated


def average_numeric_fields(totals, games_played, exclude=None):
    exclude = set(exclude or [])
    averages = {}
    divisor = games_played if games_played > 0 else 1
    for key, value in (totals or {}).items():
        if key in exclude:
            continue
        averages[key] = round(safe_int(value) / divisor, 2)
    return averages


def season_type_sort_key(item):
    season_type = item[0] if isinstance(item, tuple) else item
    try:
        return (0, CANONICAL_SEASON_TYPES.index(season_type))
    except ValueError:
        return (1, str(season_type))


def game_season_type(game):
    return derive_season_type(game, nba_game_id=(game or {}).get("nbaGameId"))


def is_played_team_game(game):
    return not (isinstance(game, dict) and game.get("played") is False)


def new_team_split_bucket():
    return {
        "games": 0,
        "wins": 0,
        "losses": 0,
        "ties": 0,
        "totals": Counter(),
        "players": {},
    }


def accumulate_team_player(players, player):
    player_id = safe_int(player.get("playerId")) or None
    name = str(player.get("name") or "").strip()
    player_key = player_id if player_id is not None else f"name:{name.lower()}"
    if player_key not in players:
        players[player_key] = {
            "playerId": player_id,
            "name": name,
            "games": 0,
            "box": Counter(),
        }
    entry = players[player_key]
    entry["games"] += 1
    for key, value in ((player.get("box") or {}).items()):
        if key == "min":
            continue
        entry["box"][key] += safe_int(value)


def team_players_summary(players):
    season_players = []
    for entry in players.values():
        box_totals = dict(entry["box"])
        if "seconds" in box_totals:
            box_totals["min"] = seconds_to_clock(box_totals["seconds"])
        averages = average_numeric_fields(box_totals, entry["games"], exclude={"seconds"})
        if "seconds" in box_totals and entry["games"]:
            averages["min"] = seconds_to_clock(
                safe_int(round(box_totals["seconds"] / entry["games"]))
            )
        season_players.append(
            {
                "playerId": entry["playerId"],
                "name": entry["name"],
                "games": entry["games"],
                "box": box_totals,
                "averages": averages,
            }
        )
    season_players.sort(
        key=lambda item: (
            -safe_int((item.get("box") or {}).get("pts")),
            -(item.get("games") or 0),
            item.get("name") or "",
        )
    )
    return season_players


def finalize_team_split(bucket):
    totals_dict = dict(bucket["totals"])
    if "seconds" in totals_dict:
        totals_dict["min"] = seconds_to_clock(totals_dict["seconds"])
    averages = average_numeric_fields(totals_dict, bucket["games"], exclude={"seconds"})
    if "seconds" in totals_dict and bucket["games"]:
        averages["min"] = seconds_to_clock(
            safe_int(round(totals_dict["seconds"] / bucket["games"]))
        )
    return {
        "games": bucket["games"],
        "record": {"wins": bucket["wins"], "losses": bucket["losses"], "ties": bucket["ties"]},
        "totals": totals_dict,
        "averages": averages,
        "players": team_players_summary(bucket["players"]),
    }


def new_player_split_bucket():
    return {
        "games": 0,
        "wins": 0,
        "losses": 0,
        "ties": 0,
        "box": Counter(),
        "teams": {},
    }


def finalize_player_split(bucket):
    box_totals = dict(bucket["box"])
    if "seconds" in box_totals:
        box_totals["min"] = seconds_to_clock(box_totals["seconds"])
    averages_box = average_numeric_fields(dict(bucket["box"]), bucket["games"], exclude={"seconds"})
    if "seconds" in bucket["box"] and bucket["games"]:
        averages_box["min"] = seconds_to_clock(
            safe_int(round(bucket["box"]["seconds"] / bucket["games"]))
        )
    return {
        "games": bucket["games"],
        "teams": sorted(bucket["teams"].values(), key=lambda item: (item["abbr"], item["id"])),
        "record": {"wins": bucket["wins"], "losses": bucket["losses"], "ties": bucket["ties"]},
        "totals": {
            "games": bucket["games"],
            "wins": bucket["wins"],
            "losses": bucket["losses"],
            "ties": bucket["ties"],
            "box": box_totals,
        },
        "averages": {"box": averages_box},
    }


def recalc_team_artifact(artifact, *, is_played=is_played_team_game):
    games = list(artifact.get("games") or [])
    totals = Counter()
    players = {}
    by_season_type = {}
    wins = losses = ties = 0
    for game in games:
        season_type = game_season_type(game)
        game["seasonType"] = season_type
        if not is_played(game):
            game["recordAfter"] = {
                "wins": wins,
                "losses": losses,
                "ties": ties,
            }
            game["recordAfterBySeasonType"] = None
            continue
        split = by_season_type.setdefault(season_type, new_team_split_bucket())
        split["games"] += 1
        result = game.get("result")
        if result == "W":
            wins += 1
            split["wins"] += 1
        elif result == "L":
            losses += 1
            split["losses"] += 1
        else:
            ties += 1
            split["ties"] += 1
        game["recordAfter"] = {
            "wins": wins,
            "losses": losses,
            "ties": ties,
        }
        game["recordAfterBySeasonType"] = {
            "wins": split["wins"],
            "losses": split["losses"],
            "ties": split["ties"],
        }
        totals["pointsFor"] += safe_int(game.get("teamScore"))
        totals["pointsAgainst"] += safe_int(game.get("oppScore"))
        split["totals"]["pointsFor"] += safe_int(game.get("teamScore"))
        split["totals"]["pointsAgainst"] += safe_int(game.get("oppScore"))
        for key, value in ((game.get("teamStats") or {}).items()):
            totals[key] += safe_int(value)
            split["totals"][key] += safe_int(value)
        for player in game.get("players") or []:
            accumulate_team_player(players, player)
            accumulate_team_player(split["players"], player)

    artifact["games"] = games
    artifact["players"] = team_players_summary(players)
    artifact["record"] = {"wins": wins, "losses": losses, "ties": ties}
    totals_dict = dict(totals)
    if "seconds" in totals_dict:
        totals_dict["min"] = seconds_to_clock(totals_dict["seconds"])
    artifact["totals"] = totals_dict
    played_games = wins + losses + ties
    artifact["averages"] = average_numeric_fields(totals_dict, played_games, exclude={"seconds"})
    if "seconds" in totals_dict and played_games:
        artifact["averages"]["min"] = seconds_to_clock(round(totals_dict["seconds"] / played_games))
    artifact["bySeasonType"] = {
        season_type: finalize_team_split(bucket)
        for season_type, bucket in sorted(by_season_type.items(), key=season_type_sort_key)
    }
    artifact["updatedAt"] = iso_utc_now()
    return artifact


def recalc_player_artifact(artifact, *, is_played=None):
    games = list(artifact.get("games") or [])
    totals_box = Counter()
    wins = losses = ties = 0
    teams = {}
    by_season_type = {}
    for game in games:
        season_type = game_season_type(game)
        game["seasonType"] = season_type
        if is_played is not None and not is_played(game):
            continue
        split = by_season_type.setdefault(season_type, new_player_split_bucket())
        split["games"] += 1
        result = game.get("result")
        if result == "W":
            wins += 1
            split["wins"] += 1
        elif result == "L":
            losses += 1
            split["losses"] += 1
        else:
            ties += 1
            split["ties"] += 1

        team_id = safe_int(game.get("teamId"))
        team_abbr = str(game.get("teamAbbr") or "").strip().upper()
        team_name = str(game.get("teamName") or "").strip()
        if team_id > 0 or team_abbr or team_name:
            teams[(team_id, team_abbr)] = {
                "id": team_id,
                "abbr": team_abbr,
                "name": team_name,
            }
            split["teams"][(team_id, team_abbr)] = {
                "id": team_id,
                "abbr": team_abbr,
                "name": team_name,
            }

        for key, value in ((game.get("box") or {}).items()):
            if key == "min":
                continue
            totals_box[key] += safe_int(value)
            split["box"][key] += safe_int(value)

    games_played = len(games)
    totals = {
        "games": games_played,
        "wins": wins,
        "losses": losses,
        "ties": ties,
        "box": dict(totals_box),
    }
    if "seconds" in totals["box"]:
        totals["box"]["min"] = seconds_to_clock(totals["box"]["seconds"])
    averages = {
        "box": average_numeric_fields(dict(totals_box), games_played, exclude={"seconds"}),
    }
    if "seconds" in totals_box and games_played:
        averages["box"]["min"] = seconds_to_clock(
            safe_int(round(totals_box["seconds"] / games_played))
        )

    artifact["games"] = games
    artifact["teams"] = sorted(teams.values(), key=lambda item: (item["abbr"], item["id"]))
    artifact["record"] = {"wins": wins, "losses": losses, "ties": ties}
    artifact["totals"] = totals
    artifact["averages"] = averages
    artifact["bySeasonType"] = {
        season_type: finalize_player_split(bucket)
        for season_type, bucket in sorted(by_season_type.items(), key=season_type_sort_key)
    }
    artifact["updatedAt"] = iso_utc_now()
    return artifact
