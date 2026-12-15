import argparse
import os
import re
import sys
from datetime import datetime, timedelta, timezone

import boto3

ROOT = os.path.dirname(os.path.dirname(__file__))
sys.path.insert(0, os.path.join(ROOT, "functions", "nba-game-poller"))

from nba_game_poller.page_artifact_builder import (  # noqa: E402
    build_identity_registry,
    derive_game_artifacts,
    derive_scheduled_team_artifacts,
    extract_date_from_game_key,
    init_player_artifact,
    init_team_artifact,
    parse_date,
    recalc_player_artifact,
    recalc_team_artifact,
    season_key_for_team,
    upsert_game_row,
)
from nba_game_poller.storage import load_json_from_s3, upload_json_to_s3  # noqa: E402

DEFAULT_PREFIX = "data/"
DEFAULT_GAMEPACK_PREFIX = "gamepack/"
DEFAULT_PAGE_PREFIX = "pages/"
DEFAULT_SCHEDULE_PREFIX = "schedule/"
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def parse_args():
    parser = argparse.ArgumentParser(
        description="Build team/player page artifacts from finalized gamepacks."
    )
    parser.add_argument(
        "--game-key",
        action="append",
        default=[],
        help="Public game key to process, e.g. 2026-02-03-phi-gsw. May be repeated.",
    )
    parser.add_argument(
        "--date",
        default=None,
        help="NBA date in YYYY-MM-DD (single date run).",
    )
    parser.add_argument(
        "--start-date",
        default=None,
        help="Start date in YYYY-MM-DD (inclusive).",
    )
    parser.add_argument(
        "--end-date",
        default=None,
        help="End date in YYYY-MM-DD (inclusive).",
    )
    parser.add_argument(
        "--all-s3",
        action="store_true",
        help="Process every date that has a schedule file in S3.",
    )
    parser.add_argument(
        "--bucket",
        default=os.environ.get("DATA_BUCKET", "roryeagan.com-nba-processed-data"),
        help="S3 bucket for reads/writes.",
    )
    parser.add_argument(
        "--region",
        default=os.environ.get("AWS_REGION", "us-east-1"),
        help="AWS region.",
    )
    parser.add_argument(
        "--prefix",
        default=DEFAULT_PREFIX,
        help="Root S3 prefix for processed data (default: data/).",
    )
    parser.add_argument(
        "--gamepack-prefix",
        default=DEFAULT_GAMEPACK_PREFIX,
        help="Gamepack prefix relative to --prefix (default: gamepack/).",
    )
    parser.add_argument(
        "--page-prefix",
        default=DEFAULT_PAGE_PREFIX,
        help="Page artifact prefix relative to --prefix (default: pages/).",
    )
    parser.add_argument(
        "--schedule-prefix",
        default=DEFAULT_SCHEDULE_PREFIX,
        help="Schedule prefix at bucket root (default: schedule/).",
    )
    parser.add_argument(
        "--summary-only",
        action="store_true",
        help="Store only per-game summaries in player season files (omit actions/segments).",
    )
    parser.add_argument(
        "--teams-only",
        action="store_true",
        help="Update only team season files and skip player season files.",
    )
    parser.add_argument(
        "--include-non-final",
        action="store_true",
        help="Process games even when schedule status is not final.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print what would be updated without writing to S3.",
    )
    parser.add_argument(
        "--max-dates",
        type=int,
        default=None,
        help="Optional date cap for backfill safety.",
    )
    return parser.parse_args()


def ensure_trailing_slash(value):
    if not value:
        return ""
    return value if value.endswith("/") else f"{value}/"


def list_schedule_dates_from_s3(s3_client, bucket, prefix):
    dates = []
    paginator = s3_client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
        for entry in page.get("Contents", []) or []:
            key = entry.get("Key") or ""
            if not key.startswith(prefix):
                continue
            name = key[len(prefix) :]
            if not name.endswith(".json.gz"):
                continue
            date_part = name[: -len(".json.gz")]
            if DATE_RE.match(date_part):
                dates.append(date_part)
    return sorted(set(dates))


def load_schedule_from_s3(s3_client, bucket, date_str, prefix):
    key = f"{prefix}{date_str}.json.gz"
    data = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=key,
        allow_missing=True,
    )
    return data if isinstance(data, list) else []


def expand_date_range(start_date, end_date):
    start = parse_date(start_date)
    end = parse_date(end_date)
    if not start or not end or end < start:
        return []
    days = (end - start).days
    return [(start + timedelta(days=offset)).isoformat() for offset in range(days + 1)]


def is_final_schedule_game(game):
    status = str((game or {}).get("status") or "").strip().lower()
    return status.startswith("final")


def is_cancelled_schedule_game(game):
    status = str((game or {}).get("status") or "").strip().lower()
    return status.startswith(("postponed", "cancelled", "canceled", "ppd"))


def parse_iso_datetime(value):
    text = str(value or "").strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def is_future_schedule_game(game, *, now=None):
    if not isinstance(game, dict) or is_final_schedule_game(game) or is_cancelled_schedule_game(game):
        return False
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)
    start = parse_iso_datetime(game.get("starttime"))
    if start:
        return start > now
    game_date = parse_date(game.get("date"))
    if game_date:
        return game_date > now.date()
    return False


def collect_date_targets(args, s3_client, schedule_prefix, *, include_game_key_dates=False):
    if args.date:
        date_targets = [args.date]
    elif args.start_date and args.end_date:
        date_targets = expand_date_range(args.start_date, args.end_date)
    elif args.all_s3:
        date_targets = list_schedule_dates_from_s3(s3_client, args.bucket, schedule_prefix)
    else:
        date_targets = []

    if include_game_key_dates:
        for game_key in args.game_key or []:
            game_date = extract_date_from_game_key(str(game_key or "").strip())
            if game_date:
                date_targets.append(game_date)

    deduped = []
    seen = set()
    for date_str in date_targets:
        if date_str in seen:
            continue
        seen.add(date_str)
        deduped.append(date_str)

    if args.max_dates is not None:
        deduped = deduped[: max(0, args.max_dates)]
    return deduped


def collect_targets(args, s3_client, schedule_prefix):
    game_targets = []
    schedule_cache = {}

    def get_schedule(date_str):
        if date_str not in schedule_cache:
            schedule_cache[date_str] = load_schedule_from_s3(
                s3_client,
                args.bucket,
                date_str,
                schedule_prefix,
            )
        return schedule_cache[date_str]

    def add_date(date_str):
        schedule = get_schedule(date_str)
        if not schedule:
            print(f"Skip {date_str}: missing schedule file.")
            return
        for item in schedule:
            if not isinstance(item, dict):
                continue
            game_id = str(item.get("id") or "").strip()
            if not game_id:
                continue
            if not args.include_non_final and not is_final_schedule_game(item):
                continue
            game_targets.append(
                {
                    "gameKey": game_id,
                    "date": date_str,
                    "scheduleGame": item,
                }
            )

    seen = set()
    for game_key in args.game_key or []:
        normalized = str(game_key or "").strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        game_date = extract_date_from_game_key(normalized)
        schedule_game = None
        if game_date:
            schedule = get_schedule(game_date)
            schedule_game = next((item for item in schedule if str(item.get("id")) == normalized), None)
            if schedule_game and not args.include_non_final and not is_final_schedule_game(schedule_game):
                print(f"Skip {normalized}: schedule status is not final.")
                continue
        game_targets.append({"gameKey": normalized, "date": game_date, "scheduleGame": schedule_game})

    for date_str in collect_date_targets(args, s3_client, schedule_prefix):
        add_date(date_str)

    deduped = []
    seen = set()
    for target in game_targets:
        game_key = target["gameKey"]
        if game_key in seen:
            continue
        seen.add(game_key)
        deduped.append(target)
    return deduped


def collect_future_team_items(args, s3_client, schedule_prefix, *, now=None):
    items = []
    seen = set()
    for date_str in collect_date_targets(args, s3_client, schedule_prefix, include_game_key_dates=True):
        for schedule_game in load_schedule_from_s3(s3_client, args.bucket, date_str, schedule_prefix):
            game_id = str((schedule_game or {}).get("id") or "").strip()
            if not game_id or game_id in seen:
                continue
            if not is_future_schedule_game(schedule_game, now=now):
                continue
            seen.add(game_id)
            items.extend(derive_scheduled_team_artifacts(schedule_game))
    return items


def load_or_init_team_artifact(cache, *, s3_client, bucket, root_prefix, page_prefix, team, season):
    key = season_key_for_team(page_prefix, team.get("abbr"), season)
    if key in cache:
        return key, cache[key]
    existing = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=f"{root_prefix}{key}.gz",
        allow_missing=True,
    )
    artifact = existing if isinstance(existing, dict) else init_team_artifact(team, season)
    cache[key] = artifact
    return key, artifact


def load_or_init_player_artifact(cache, *, s3_client, bucket, root_prefix, season_key, player, season):
    if season_key in cache:
        return season_key, cache[season_key]
    existing = load_json_from_s3(
        s3_client=s3_client,
        bucket=bucket,
        key=f"{root_prefix}{season_key}.gz",
        allow_missing=True,
    )
    artifact = existing if isinstance(existing, dict) else init_player_artifact(player, season)
    cache[season_key] = artifact
    return season_key, artifact


def main():
    args = parse_args()
    args.prefix = ensure_trailing_slash(args.prefix)
    args.gamepack_prefix = ensure_trailing_slash(args.gamepack_prefix)
    args.page_prefix = ensure_trailing_slash(args.page_prefix)
    args.schedule_prefix = ensure_trailing_slash(args.schedule_prefix)

    s3_client = boto3.client("s3", region_name=args.region)
    targets = collect_targets(args, s3_client, args.schedule_prefix)
    future_team_items = collect_future_team_items(args, s3_client, args.schedule_prefix)
    if not targets and not future_team_items:
        print("No game targets to process.")
        return 0

    print(f"Processing {len(targets)} finalized game(s).")
    team_cache = {}
    player_cache = {}
    loaded_gamepacks = {}
    processed_games = 0
    skipped_games = 0

    for index, target in enumerate(targets, start=1):
        game_key = target["gameKey"]
        print(f"[{index}/{len(targets)}] {game_key}")
        gamepack_key = f"{args.prefix}{args.gamepack_prefix}{game_key}.json.gz"
        gamepack = load_json_from_s3(
            s3_client=s3_client,
            bucket=args.bucket,
            key=gamepack_key,
            allow_missing=True,
        )
        if not isinstance(gamepack, dict):
            print(f"Skip {game_key}: missing gamepack at {gamepack_key}")
            skipped_games += 1
            continue
        loaded_gamepacks[game_key] = gamepack

    identity_registry = build_identity_registry(loaded_gamepacks.values())

    for game_key, gamepack in loaded_gamepacks.items():
        derived = derive_game_artifacts(
            gamepack=gamepack,
            root_prefix=args.prefix,
            gamepack_prefix=args.gamepack_prefix,
            page_prefix=args.page_prefix,
            identity_registry=identity_registry,
            include_player_detail=not args.summary_only,
        )
        for item in derived["teams"]:
            team = item["team"]
            season = item["season"]
            _, artifact = load_or_init_team_artifact(
                team_cache,
                s3_client=s3_client,
                bucket=args.bucket,
                root_prefix=args.prefix,
                page_prefix=args.page_prefix,
                team=team,
                season=season,
            )
            artifact["games"] = upsert_game_row(artifact.get("games"), item["row"])
            recalc_team_artifact(artifact)

        if not args.teams_only:
            for item in derived["players"]:
                _, artifact = load_or_init_player_artifact(
                    player_cache,
                    s3_client=s3_client,
                    bucket=args.bucket,
                    root_prefix=args.prefix,
                    season_key=item["seasonKey"],
                    player=item["player"],
                    season=item["season"],
                )
                artifact["games"] = upsert_game_row(artifact.get("games"), item["row"])
                recalc_player_artifact(artifact)

        processed_games += 1

    for item in future_team_items:
        team = item["team"]
        season = item["season"]
        _, artifact = load_or_init_team_artifact(
            team_cache,
            s3_client=s3_client,
            bucket=args.bucket,
            root_prefix=args.prefix,
            page_prefix=args.page_prefix,
            team=team,
            season=season,
        )
        artifact["games"] = upsert_game_row(artifact.get("games"), item["row"])
        recalc_team_artifact(artifact)

    if args.dry_run:
        print(
            f"DRY RUN: would write {len(team_cache)} team season files, "
            f"and {len(player_cache)} player season files."
        )
        return 0

    for key, artifact in sorted(team_cache.items()):
        upload_json_to_s3(
            s3_client=s3_client,
            bucket=args.bucket,
            prefix=args.prefix,
            key=key,
            data=artifact,
            is_final=False,
        )

    for key, artifact in sorted(player_cache.items()):
        upload_json_to_s3(
            s3_client=s3_client,
            bucket=args.bucket,
            prefix=args.prefix,
            key=key,
            data=artifact,
            is_final=False,
        )

    print(
        f"Done. Processed {processed_games} game(s), skipped {skipped_games}, "
        f"wrote {len(team_cache)} team files and {len(player_cache)} player files."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
