"""The league index: every team's season in short form, in one small file per season.

The site's standings, player table, league ranks and search read it instead of 30 team
files. It is only a projection of those files. The site builds the same thing itself for a
season without an index (front/src/domain/season/leagueIndex.js); keep the two in step.
Both are tested against functions/tests/fixtures/league_index.json.
"""
from nba_game_poller import page_artifact_builder as builder
from nba_game_poller.page_artifacts import NBA_TEAM_NAMES
from nba_game_poller.storage import load_json_from_s3, upload_json_to_s3

LEAGUE_INDEX_VERSION = 1
# The order of the numbers in each team's and player's stats.
INDEX_STATS = (
    "seconds", "pts", "fgm", "fga", "tpm", "tpa", "ftm", "fta",
    "oreb", "reb", "ast", "stl", "blk", "to", "pf", "pm",
)


def league_index_key(page_prefix, season):
    return f"{page_prefix}league/{season}.json"


def _pack_stats(box):
    return [(box or {}).get(key) or 0 for key in INDEX_STATS]


def _pack_game(game):
    played = bool(game.get("result"))
    row = [
        game["gameId"],
        game.get("seasonType") or "regular",
        game["oppScore"] if played else None,
        game["teamScore"] if played else None,
    ]
    return row if played else [*row, game.get("status") or ""]


def project_team(artifact):
    """One team's part of the index, from its season file."""
    games = artifact.get("games") or []
    last_played = {}
    for game in games:
        for player in game.get("players") or []:
            player_id = player["playerId"]
            last_played[player_id] = max(last_played.get(player_id, ""), game["date"])

    stats, players = {}, {}
    for season_type, split in (artifact.get("bySeasonType") or {}).items():
        if not split.get("games"):
            continue
        stats[season_type] = [split["games"], *_pack_stats(split.get("totals"))]
        players[season_type] = [
            [
                player["playerId"], player["name"], last_played.get(player["playerId"], ""),
                player["games"], *_pack_stats(player.get("box")),
            ]
            for player in split.get("players") or []
        ]
    return {
        # Each game is listed once, under its home team.
        "games": [_pack_game(game) for game in games if game.get("homeAway") == "home"],
        "stats": stats,
        "players": players,
    }


def _load_team(s3_client, bucket, root_prefix, page_prefix, abbr, season):
    key = builder.season_key_for_team(page_prefix, abbr, season)
    return load_json_from_s3(
        s3_client=s3_client, bucket=bucket, key=f"{root_prefix}{key}.gz", allow_missing=True,
    )


def _upload(s3_client, bucket, root_prefix, page_prefix, index):
    upload_json_to_s3(
        s3_client=s3_client, bucket=bucket, prefix=root_prefix,
        key=league_index_key(page_prefix, index["season"]), data=index,
    )


def build_league_index(*, s3_client, bucket, root_prefix, page_prefix, season):
    """The index from all 30 team files, or None while any of them is missing."""
    teams = {}
    for abbr in NBA_TEAM_NAMES:
        artifact = _load_team(s3_client, bucket, root_prefix, page_prefix, abbr, season)
        if not artifact:
            return None
        teams[abbr] = project_team(artifact)
    return {"v": LEAGUE_INDEX_VERSION, "season": season, "teams": teams}


def rebuild_league_index(*, s3_client, bucket, root_prefix, page_prefix, season):
    """Writes the whole index again. Returns False, writing nothing, if a team has no file."""
    index = build_league_index(
        s3_client=s3_client, bucket=bucket, root_prefix=root_prefix,
        page_prefix=page_prefix, season=season,
    )
    if index is None:
        return False
    _upload(s3_client, bucket, root_prefix, page_prefix, index)
    return True


def update_league_index(*, s3_client, bucket, root_prefix, page_prefix, season, teams):
    """Replaces a few teams' parts after their files change. An index that doesn't exist yet
    is left to the daily rebuild: the site would take one with a few teams for the league."""
    index = load_json_from_s3(
        s3_client=s3_client, bucket=bucket,
        key=f"{root_prefix}{league_index_key(page_prefix, season)}.gz", allow_missing=True,
    )
    if not index or index.get("v") != LEAGUE_INDEX_VERSION:
        return False
    changed = False
    for abbr in teams:
        artifact = abbr in NBA_TEAM_NAMES and _load_team(
            s3_client, bucket, root_prefix, page_prefix, abbr, season,
        )
        if artifact:
            projected = project_team(artifact)
            changed = changed or index["teams"].get(abbr) != projected
            index["teams"][abbr] = projected
    if changed:
        _upload(s3_client, bucket, root_prefix, page_prefix, index)
    return changed
