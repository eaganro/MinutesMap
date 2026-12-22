"""Writes a season's league index (standings, player totals) from its 30 team files.

The poller keeps the current season's index up to date; this is for earlier seasons, and
for checking one with --dry-run.
"""
import argparse
import gzip
import json
import os
import sys

import boto3

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "functions", "nba-game-poller"))

from nba_game_poller.league_index import build_league_index, rebuild_league_index  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--season", required=True, help="For example 2025-26.")
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--dry-run", action="store_true", help="Build it without writing.")
    args = parser.parse_args()

    options = {
        "s3_client": boto3.client("s3", region_name=args.region),
        "bucket": args.bucket,
        "root_prefix": "data/",
        "page_prefix": "pages/",
        "season": args.season,
    }
    if args.dry_run:
        index = build_league_index(**options)
        size = len(gzip.compress(json.dumps(index).encode("utf-8"))) if index else 0
        print(f"DRY RUN: {args.season} would be {size:,} bytes." if index else "A team file is missing.")
        return 0 if index else 1
    if not rebuild_league_index(**options):
        print("Nothing written: a team file is missing.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
