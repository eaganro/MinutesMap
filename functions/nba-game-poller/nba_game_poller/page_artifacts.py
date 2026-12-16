"""Maintain season pages and current team status during polling."""

from datetime import datetime, timezone

from nba_game_poller import page_artifact_builder as builder
from nba_game_poller.storage import load_json_from_s3, upload_json_to_s3


UNPLAYED_STATUS_PREFIXES = (
    "scheduled",
    "pre",
    "tbd",
    "postponed",
    "cancelled",
    "canceled",
    "ppd",
)
TERMINAL_STATUS_PREFIXES = (
    "final",
    "postponed",
    "cancelled",
    "canceled",
    "ppd",
)
# The schedule feed only carries abbreviations, so team files first created from it
# (before the team's first gamepack of the season) need names from here.
NBA_TEAM_NAMES = {
    "ATL": "Hawks",
    "BOS": "Celtics",
    "BKN": "Nets",
    "CHA": "Hornets",
    "CHI": "Bulls",
    "CLE": "Cavaliers",
    "DAL": "Mavericks",
    "DEN": "Nuggets",
    "DET": "Pistons",
    "GSW": "Warriors",
    "HOU": "Rockets",
    "IND": "Pacers",
    "LAC": "Clippers",
    "LAL": "Lakers",
    "MEM": "Grizzlies",
    "MIA": "Heat",
    "MIL": "Bucks",
    "MIN": "Timberwolves",
    "NOP": "Pelicans",
    "NYK": "Knicks",
    "OKC": "Thunder",
    "ORL": "Magic",
    "PHI": "76ers",
    "PHX": "Suns",
    "POR": "Trail Blazers",
    "SAC": "Kings",
    "SAS": "Spurs",
    "TOR": "Raptors",
    "UTA": "Jazz",
    "WAS": "Wizards",
}


def _fill_missing_team_name(artifact, team):
    """Sets the artifact's team name if it is blank and `team` has one. Returns True if it changed."""
    name = str((team or {}).get("name") or "").strip()
    meta = artifact.get("team")
    if not name or not isinstance(meta, dict) or str(meta.get("name") or "").strip():
        return False
    meta["name"] = name
    return True


def _today_utc():
    return datetime.now(timezone.utc).date()


def _date_str_for_game(game):
    if not isinstance(game, dict):
        return ""
    date_str = str(game.get("date") or "").strip()
    if date_str:
        return date_str
    start = str(game.get("start") or "").strip()
    if len(start) >= 10:
        return start[:10]
    return builder.extract_date_from_game_key(str(game.get("gameId") or ""))


def _upsert_unplayed_game_row(games, row):
    row = dict(row)
    game_id = row.get("gameId")
    updated = []
    replaced = False
    changed = False

    for existing in games or []:
        if existing.get("gameId") != game_id:
            updated.append(existing)
            continue

        replaced = True
        if not _is_unplayed_game_row(existing):
            updated.append(existing)
            continue

        merged = {**existing, **row}
        if not merged.get("opponentName") and existing.get("opponentName"):
            merged["opponentName"] = existing.get("opponentName")
        updated.append(merged)
        changed = changed or merged != existing

    if not replaced:
        updated.append(row)
        changed = True

    updated.sort(key=builder.game_sort_key)
    return updated, changed


def _status_text(game):
    return str((game or {}).get("status") or "").strip().lower()


def _is_terminal_schedule_row(game):
    status = _status_text(game)
    return any(status.startswith(prefix) for prefix in TERMINAL_STATUS_PREFIXES)


def _numeric_mapping_has_output(values):
    for key, value in (values or {}).items():
        if key == "min":
            continue
        if builder.safe_int(value):
            return True
    return False


def _player_row_has_output(player):
    if not isinstance(player, dict):
        return False
    if _numeric_mapping_has_output(player.get("box")):
        return True
    detail = player.get("detail") or {}
    if detail.get("actions"):
        return True
    for segment in detail.get("segments") or []:
        if builder.clock_to_seconds(segment.get("start")) > builder.clock_to_seconds(segment.get("end")):
            return True
    return False


def _game_row_has_output(game):
    if not isinstance(game, dict):
        return False
    if builder.safe_int(game.get("teamScore")) or builder.safe_int(game.get("oppScore")):
        return True
    if _numeric_mapping_has_output(game.get("teamStats")) or _numeric_mapping_has_output(game.get("box")):
        return True
    return any(_player_row_has_output(player) for player in game.get("players") or [])


def _is_unplayed_game_row(game):
    if not isinstance(game, dict):
        return False
    if game.get("played") is False:
        return True
    status = _status_text(game)
    if status.startswith("final"):
        return False
    if status.startswith(UNPLAYED_STATUS_PREFIXES):
        return not _game_row_has_output(game)
    if game.get("result") in (None, "") and not _game_row_has_output(game):
        return True
    return False


def _is_stale_unplayed_game(game, today=None):
    if not _is_unplayed_game_row(game):
        return False
    parsed = builder.parse_date(_date_str_for_game(game))
    if not parsed:
        return False
    return parsed < (today or _today_utc())


def _prune_stale_unplayed_games(games, today=None):
    return [game for game in games or [] if not _is_stale_unplayed_game(game, today=today)]


def _is_played_game(game):
    return not _is_unplayed_game_row(game)


def _recalc_team_artifact(artifact, today=None):
    artifact["games"] = _prune_stale_unplayed_games(artifact.get("games"), today=today)
    return builder.recalc_team_artifact(artifact, is_played=_is_played_game)


def _recalc_player_artifact(artifact, today=None):
    artifact["games"] = _prune_stale_unplayed_games(artifact.get("games"), today=today)
    return builder.recalc_player_artifact(artifact, is_played=_is_played_game)


def _team_status_key(page_prefix, team_abbr, season):
    return f"{page_prefix}team-status/{team_abbr}/{season}.json"


def _load_or_init_team_artifact(*, s3_client, bucket, root_prefix, key, team, season):
    existing = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=f"{root_prefix}{key}.gz",
        allow_missing=True,
    )
    return existing if isinstance(existing, dict) else builder.init_team_artifact(team, season)


def _load_or_init_player_artifact(*, s3_client, bucket, root_prefix, key, player, season):
    existing = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=f"{root_prefix}{key}.gz",
        allow_missing=True,
    )
    return existing if isinstance(existing, dict) else builder.init_player_artifact(player, season)


def _init_team_status_artifact(team, season):
    return {
        "schemaVersion": 1,
        "updatedAt": builder.iso_utc_now(),
        "season": season,
        "team": {"id": builder.safe_int(team.get("id")), "abbr": team.get("abbr"), "name": team.get("name") or ""},
        "currentGame": None,
    }


def _load_or_init_team_status_artifact(*, s3_client, bucket, root_prefix, key, team, season):
    existing = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=f"{root_prefix}{key}.gz",
        allow_missing=True,
    )
    return existing if isinstance(existing, dict) else _init_team_status_artifact(team, season)


def _is_live_status_text(status):
    text = str(status or "").strip().lower()
    if not text or _is_terminal_schedule_row({"status": text}):
        return False
    if text.startswith(UNPLAYED_STATUS_PREFIXES) or "tbd" in text:
        return False
    if ":" in text and (" am" in text or " pm" in text or text.endswith("am") or text.endswith("pm") or " et" in text):
        return False
    if text.startswith("q") and any(ch.isdigit() for ch in text):
        return True
    if text.startswith("end "):
        return True
    if any(token in text for token in ("qtr", "quarter", "half", "halftime", "in progress", "end of")):
        return True
    if "overtime" in text or text == "ot" or " ot" in text:
        return True
    if text.endswith("ot") and text[:-2].isdigit():
        return True
    return False


def _parse_game_datetime(value):
    text = str(value or "").strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = f"{text[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _status_game_priority(game):
    if not isinstance(game, dict):
        return (3, datetime.max.replace(tzinfo=timezone.utc), "")
    status_priority = 0 if _is_live_status_text(game.get("status")) else 1
    start = _parse_game_datetime(game.get("start"))
    if start is None:
        parsed_date = builder.parse_date(_date_str_for_game(game))
        if parsed_date:
            start = datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=timezone.utc)
        else:
            start = datetime.max.replace(tzinfo=timezone.utc)
    return (status_priority, start, str(game.get("gameId") or ""))


def _choose_team_status_game(existing_game, candidate_game):
    if not existing_game:
        return candidate_game
    if not candidate_game:
        return existing_game
    return min(existing_game, candidate_game, key=_status_game_priority)


def _active_team_status_game(game, today=None):
    if not isinstance(game, dict):
        return None
    if today is None:
        return game
    parsed_date = builder.parse_date(_date_str_for_game(game))
    if parsed_date and parsed_date < today:
        return None
    return game


def _build_team_status_game(row):
    return {
        "gameId": row.get("gameId"),
        "nbaGameId": row.get("nbaGameId"),
        "date": row.get("date"),
        "start": row.get("start"),
        "homeAway": row.get("homeAway"),
        "season": row.get("season"),
        "seasonType": row.get("seasonType"),
        "opponentId": row.get("opponentId"),
        "opponentAbbr": row.get("opponentAbbr"),
        "opponentName": row.get("opponentName"),
        "status": row.get("status"),
        "played": False,
        "result": None,
        "teamScore": row.get("teamScore", 0),
        "oppScore": row.get("oppScore", 0),
        "teamStats": {},
        "leaders": {},
        "players": [],
        "playerCount": 0,
        "gamepackKey": row.get("gamepackKey"),
        "recordAfter": {"wins": 0, "losses": 0, "ties": 0},
        "recordAfterBySeasonType": None,
    }


def _upsert_team_status_artifact(*, status_cache, s3_client, bucket, root_prefix, page_prefix, item, today=None):
    team = item["team"]
    team_abbr = str(team.get("abbr") or "").strip().upper()
    key = _team_status_key(page_prefix, team_abbr, item["season"])
    if key not in status_cache:
        status_cache[key] = _load_or_init_team_status_artifact(
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            key=key,
            team=team,
            season=item["season"],
        )

    artifact = status_cache[key]
    current = _active_team_status_game(artifact.get("currentGame"), today=today)
    candidate = _build_team_status_game(item["row"])
    next_game = _choose_team_status_game(current, candidate)
    if next_game == current:
        return key, False

    artifact["currentGame"] = next_game
    artifact["updatedAt"] = builder.iso_utc_now()
    artifact["season"] = item["season"]
    artifact["team"] = {"id": builder.safe_int(team.get("id")), "abbr": team_abbr, "name": team.get("name") or ""}
    return key, True


def _flush_team_status_artifacts(*, status_cache, changed_keys, s3_client, bucket, root_prefix):
    writes = 0
    for key in sorted(changed_keys):
        upload_json_to_s3(
            s3_client=s3_client,
            bucket=bucket,
            prefix=root_prefix,
            key=key,
            data=status_cache[key],
            is_final=False,
        )
        writes += 1
    return writes


def _clear_team_status_for_game(*, s3_client, bucket, root_prefix, page_prefix, team, season, game_id):
    team_abbr = str(team.get("abbr") or "").strip().upper()
    key = _team_status_key(page_prefix, team_abbr, season)
    artifact = _load_or_init_team_status_artifact(
        s3_client=s3_client,
        bucket=bucket,
        root_prefix=root_prefix,
        key=key,
        team=team,
        season=season,
    )
    current_game = artifact.get("currentGame")
    if not isinstance(current_game, dict) or current_game.get("gameId") != game_id:
        return False

    artifact["currentGame"] = None
    artifact["updatedAt"] = builder.iso_utc_now()
    artifact["season"] = season
    artifact["team"] = {"id": builder.safe_int(team.get("id")), "abbr": team_abbr, "name": team.get("name") or ""}
    upload_json_to_s3(
        s3_client=s3_client,
        bucket=bucket,
        prefix=root_prefix,
        key=key,
        data=artifact,
        is_final=False,
    )
    return True


# A game is marked live once and its row is not touched again until it ends, so a clock or
# score copied in at that moment would go stale (e.g. "Halftime" for the rest of the game).
# Live rows get a fixed status and the usual unplayed 0-0; live scores come from the gamepack.
LIVE_TEAM_ROW_STATUS = "In Progress"


def _derive_live_team_artifacts(schedule_game, *, root_prefix):
    if not isinstance(schedule_game, dict):
        return []
    game_id = str(schedule_game.get("id") or "").strip()
    return builder.derive_scheduled_team_artifacts(
        {**schedule_game, "status": LIVE_TEAM_ROW_STATUS, "awayscore": 0, "homescore": 0},
        team_names=NBA_TEAM_NAMES,
        gamepack_key=f"{root_prefix}gamepack/{game_id}.json.gz",
    )


def _derive_scheduled_team_artifacts(schedule_game, *, today=None):
    if not isinstance(schedule_game, dict) or _is_terminal_schedule_row(schedule_game):
        return []

    parsed_date = builder.parse_date(builder.schedule_date(schedule_game))
    if today is not None and parsed_date and parsed_date < today:
        return []
    return builder.derive_scheduled_team_artifacts(schedule_game, team_names=NBA_TEAM_NAMES)


def update_team_schedule_artifacts_for_schedule_games(
    *,
    s3_client,
    bucket,
    root_prefix,
    page_prefix,
    schedule_games,
    today=None,
    prune_unplayed_from=None,
):
    """With prune_unplayed_from, schedule_games must be the complete schedule from that date on:
    unplayed rows from then on that aren't in it (moved games, unneeded "if necessary" playoff
    games) are dropped from every team file this call touches."""
    team_cache = {}
    status_cache = {}
    changed_keys = set()
    changed_status_keys = set()
    affected_teams = []
    game_ids = []
    seasons = set()
    season_types = set()

    for schedule_game in schedule_games or []:
        items = _derive_scheduled_team_artifacts(schedule_game, today=today)
        if not items:
            continue

        game_id = str((schedule_game or {}).get("id") or "").strip()
        if game_id and game_id not in game_ids:
            game_ids.append(game_id)

        for item in items:
            team = item["team"]
            team_abbr = str(team.get("abbr") or "").strip().upper()
            key = builder.season_key_for_team(page_prefix, team_abbr, item["season"])
            if key not in team_cache:
                team_cache[key] = _load_or_init_team_artifact(
                    s3_client=s3_client,
                    bucket=bucket,
                    root_prefix=root_prefix,
                    key=key,
                    team=team,
                    season=item["season"],
                )

            artifact = team_cache[key]
            if _fill_missing_team_name(artifact, team):
                changed_keys.add(key)
            games, changed = _upsert_unplayed_game_row(artifact.get("games"), item["row"])
            seasons.add(item["season"])
            season_types.add(item["row"]["seasonType"])
            if team_abbr and team_abbr not in affected_teams:
                affected_teams.append(team_abbr)

            status_key, status_changed = _upsert_team_status_artifact(
                status_cache=status_cache,
                s3_client=s3_client,
                bucket=bucket,
                root_prefix=root_prefix,
                page_prefix=page_prefix,
                item=item,
                today=today,
            )
            if status_changed:
                changed_status_keys.add(status_key)

            if not changed:
                continue

            artifact["games"] = games
            changed_keys.add(key)

    if prune_unplayed_from is not None:
        scheduled_ids = {str((game or {}).get("id") or "").strip() for game in schedule_games or []}
        prune_from = prune_unplayed_from.isoformat()
        for key, artifact in team_cache.items():
            kept = [
                game
                for game in artifact.get("games") or []
                if not (
                    _is_unplayed_game_row(game)
                    and str(game.get("date") or "") >= prune_from
                    and game.get("gameId")
                    and game.get("gameId") not in scheduled_ids
                )
            ]
            if len(kept) != len(artifact.get("games") or []):
                artifact["games"] = kept
                changed_keys.add(key)

    team_writes = 0
    for key in sorted(changed_keys):
        artifact = team_cache[key]
        _recalc_team_artifact(artifact, today=today)
        upload_json_to_s3(
            s3_client=s3_client,
            bucket=bucket,
            prefix=root_prefix,
            key=key,
            data=artifact,
            is_final=False,
        )
        team_writes += 1
    status_writes = _flush_team_status_artifacts(
        status_cache=status_cache,
        changed_keys=changed_status_keys,
        s3_client=s3_client,
        bucket=bucket,
        root_prefix=root_prefix,
    )

    return {
        "teamFiles": team_writes,
        "teamStatusFiles": status_writes,
        "playerFiles": 0,
        "teams": affected_teams,
        "players": [],
        "gameIds": game_ids,
        "seasons": sorted(seasons),
        "seasonTypes": sorted(season_types),
    }


def update_team_live_artifacts_for_schedule_game(*, s3_client, bucket, root_prefix, page_prefix, schedule_game):
    items = _derive_live_team_artifacts(schedule_game, root_prefix=root_prefix)
    game_id = str((schedule_game or {}).get("id") or "").strip()
    season = items[0]["season"] if items else ""
    season_type = items[0]["row"]["seasonType"] if items else ""
    team_writes = 0
    status_cache = {}
    changed_status_keys = set()
    affected_teams = []

    for item in items:
        team = item["team"]
        team_abbr = str(team.get("abbr") or "").strip().upper()
        if team_abbr and team_abbr not in affected_teams:
            affected_teams.append(team_abbr)
        key = builder.season_key_for_team(page_prefix, team_abbr, item["season"])
        artifact = _load_or_init_team_artifact(
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            key=key,
            team=team,
            season=item["season"],
        )
        name_filled = _fill_missing_team_name(artifact, team)
        games, changed = _upsert_unplayed_game_row(artifact.get("games"), item["row"])
        if not changed and not name_filled:
            status_key, status_changed = _upsert_team_status_artifact(
                status_cache=status_cache,
                s3_client=s3_client,
                bucket=bucket,
                root_prefix=root_prefix,
                page_prefix=page_prefix,
                item=item,
            )
            if status_changed:
                changed_status_keys.add(status_key)
            continue

        artifact["games"] = games
        _recalc_team_artifact(artifact, today=builder.parse_date(_date_str_for_game(item["row"])))
        upload_json_to_s3(
            s3_client=s3_client,
            bucket=bucket,
            prefix=root_prefix,
            key=key,
            data=artifact,
            is_final=False,
        )
        team_writes += 1

        status_key, status_changed = _upsert_team_status_artifact(
            status_cache=status_cache,
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            page_prefix=page_prefix,
            item=item,
        )
        if status_changed:
            changed_status_keys.add(status_key)

    status_writes = _flush_team_status_artifacts(
        status_cache=status_cache,
        changed_keys=changed_status_keys,
        s3_client=s3_client,
        bucket=bucket,
        root_prefix=root_prefix,
    )

    return {
        "teamFiles": team_writes,
        "teamStatusFiles": status_writes,
        "playerFiles": 0,
        "teams": affected_teams,
        "players": [],
        "gameId": game_id,
        "season": season,
        "seasonType": season_type,
    }


def _has_final_row(artifact, row):
    # Team records are calculated after the row is inserted. Compare only the source fields.
    for saved in artifact.get("games") or []:
        if saved.get("gameId") == row["gameId"]:
            return all(key in saved and saved[key] == value for key, value in row.items())
    return False


def update_page_artifacts_for_gamepack(*, s3_client, bucket, root_prefix, page_prefix, gamepack):
    derived = builder.derive_game_artifacts(
        gamepack=gamepack,
        root_prefix=root_prefix,
        gamepack_prefix="gamepack/",
        page_prefix=page_prefix,
        round_segment_seconds=False,
    )
    season = derived["season"]
    game_id = derived["gameId"]
    team_writes = 0
    team_status_writes = 0
    player_writes = 0
    affected_teams = []
    affected_players = []

    for item in derived["teams"]:
        team = item["team"]
        team_abbr = str(team.get("abbr") or "").strip().upper()
        key = builder.season_key_for_team(page_prefix, team.get("abbr"), season)
        artifact = _load_or_init_team_artifact(
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            key=key,
            team=team,
            season=season,
        )
        name_filled = _fill_missing_team_name(artifact, team)
        if name_filled or not _has_final_row(artifact, item["row"]):
            artifact["games"] = builder.upsert_game_row(artifact.get("games"), item["row"])
            _recalc_team_artifact(artifact)
            upload_json_to_s3(
                s3_client=s3_client,
                bucket=bucket,
                prefix=root_prefix,
                key=key,
                data=artifact,
                is_final=False,
            )
            team_writes += 1
        if team_abbr and team_abbr not in affected_teams:
            affected_teams.append(team_abbr)
        if _clear_team_status_for_game(
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            page_prefix=page_prefix,
            team=team,
            season=season,
            game_id=game_id,
        ):
            team_status_writes += 1

    for item in derived["players"]:
        key = item["seasonKey"]
        player_meta = item["player"]
        player_id = player_meta["id"]
        artifact = _load_or_init_player_artifact(
            s3_client=s3_client,
            bucket=bucket,
            root_prefix=root_prefix,
            key=key,
            player=player_meta,
            season=season,
        )
        if not _has_final_row(artifact, item["row"]):
            artifact["games"] = builder.upsert_game_row(artifact.get("games"), item["row"])
            _recalc_player_artifact(artifact)
            upload_json_to_s3(
                s3_client=s3_client,
                bucket=bucket,
                prefix=root_prefix,
                key=key,
                data=artifact,
                is_final=False,
            )
            player_writes += 1
        if player_id not in affected_players:
            affected_players.append(player_id)

    return {
        "teamFiles": team_writes,
        "teamStatusFiles": team_status_writes,
        "playerFiles": player_writes,
        "teams": affected_teams,
        "players": affected_players,
        "gameId": game_id,
        "season": season,
        "seasonType": derived["seasonType"],
    }
