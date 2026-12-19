"""Final game recovery across poll ticks and schedule reconciliation."""

import gzip
import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from moto import mock_aws

from nba_game_poller.storage import load_json_from_s3, upload_schedule_s3


DATE = "2026-02-03"
GAME = f"{DATE}-phi-gsw"
PACK = f"gamepack/{GAME}.json"
FIXTURES = Path(__file__).parent / "fixtures" / "page_artifacts"
GAMEPACK = json.loads(gzip.decompress((FIXTURES / f"{GAME}.json.gz").read_bytes()))
FINAL_BOX = {
    "gameStatusText": "Final",
    "homeTeam": {"teamId": GAMEPACK["box"]["teams"]["home"]["id"], "score": GAMEPACK["flow"]["last"]["homeScore"]},
    "awayTeam": {"teamId": GAMEPACK["box"]["teams"]["away"]["id"], "score": GAMEPACK["flow"]["last"]["awayScore"]},
}


@pytest.fixture
def poller(lambda_loader, monkeypatch):
    monkeypatch.setenv("AWS_REGION", "us-east-1")
    monkeypatch.setenv("DATA_BUCKET", "test-bucket")
    path = Path(__file__).parents[1] / "nba-game-poller" / "nba_game_poller" / "poller.py"
    with mock_aws():
        module = lambda_loader(path, "poller_final_updates")
        module.s3_client.create_bucket(Bucket=module.BUCKET)
        module.get_nba_date = MagicMock(return_value=DATE)
        module.upload_init_state = MagicMock()
        module.load_game_id_map = MagicMock(return_value={})
        module.fetch_schedule_feed = MagicMock(return_value=None)
        module.build_kalshi_odds_snapshot = MagicMock(return_value=[])
        module.request_minutesmap_revalidation = MagicMock(return_value=True)
        module.MINUTESMAP_REVALIDATE_URL = "https://example.org"
        module.MINUTESMAP_REVALIDATE_SECRET = "testing"

        # Play-by-play finished last tick. Only the box score changes to confirm the final.
        payload = (FIXTURES / f"{GAME}.json.gz").read_bytes()
        module.s3_client.put_object(Bucket=module.BUCKET, Key=f"data/{PACK}.gz", Body=payload)
        game = {
            "id": GAME, "nbaGameId": GAMEPACK["id"], "date": DATE,
            "status": "Final", "finalConfirmed": False, "starttime": f"{DATE}T19:00:00",
            "play_etag": "play", "box_etag": "live",
        }
        upload_schedule_s3(s3_client=module.s3_client, bucket=module.BUCKET, date_str=DATE, games_list=[game])
        module.build_box_payload = MagicMock(return_value=GAMEPACK["box"])
        module.fetch_nba_data = MagicMock(side_effect=[
            (None, "play"), ({"game": FINAL_BOX}, "final"),
        ])
        yield module


def test_partial_player_write_recovers_from_saved_gamepack(poller, monkeypatch):
    put = poller.s3_client.put_object
    writes = []
    failed = None

    def interrupt_once(**kwargs):
        nonlocal failed
        key = kwargs["Key"]
        if not failed and "/players/" in key and any("/players/" in k for k in writes):
            failed = key
            raise OSError("interrupted player upload")
        writes.append(key)
        return put(**kwargs)

    monkeypatch.setattr(poller.s3_client, "put_object", interrupt_once)
    poller.poll_once(enqueue_caption=None)
    game, = poller.get_games_from_s3(DATE)
    assert failed and game["pendingFinalUpdates"] == {"pages": True}
    assert game["finalConfirmed"] and game["box_etag"] == "final"
    poller.request_minutesmap_revalidation.assert_not_called()

    assert poller.poll_once(enqueue_caption=None) is False
    game, = poller.get_games_from_s3(DATE)
    assert "pendingFinalUpdates" not in game
    assert poller.fetch_nba_data.call_count == 2
    poller.load_game_id_map.assert_called_once()
    poller.fetch_schedule_feed.assert_not_called()
    poller.build_kalshi_odds_snapshot.assert_called_once()
    assert writes.count(f"data/{PACK}.gz") == writes.count("data/manifest.json") == 1

    poller.request_minutesmap_revalidation.assert_called_once()
    result = poller.request_minutesmap_revalidation.call_args.args[0]
    assert result["teamFiles"] == 0 and set(result["teams"]) == {"PHI", "GSW"}
    assert result["playerFiles"] == len(result["players"]) - 1
    pages = [key for key in writes if key.startswith("data/pages/")]
    assert failed in pages
    assert len(pages) == len(set(pages)) == len(result["players"]) + 2
    for key in pages:
        page = load_json_from_s3(s3_client=poller.s3_client, bucket=poller.BUCKET, key=key)
        assert [row["gameId"] for row in page["games"]] == [GAME]


@pytest.mark.parametrize("feed_available", [True, False])
def test_repeated_failure_retries_after_date_rollover(poller, feed_available):
    poller.update_page_artifacts_for_gamepack = MagicMock(side_effect=OSError("write failed"))
    poller.poll_once(enqueue_caption=None)
    poller.load_gamepack = MagicMock(return_value=None)
    poller.poll_once(enqueue_caption=None)
    assert poller.get_games_from_s3(DATE)[0]["pendingFinalUpdates"] == {"pages": True, "retried": True}
    poller.poll_once(enqueue_caption=None)
    poller.load_gamepack.assert_called_once_with(GAME)

    poller.get_nba_date.return_value = "2026-02-04"
    poller.load_gamepack.return_value = GAMEPACK
    poller.update_page_artifacts_for_gamepack.side_effect = None
    poller.update_page_artifacts_for_gamepack.return_value = {
        "teamFiles": 2, "playerFiles": 1, "teams": ["PHI", "GSW"], "players": [1],
    }
    if feed_available:
        poller.fetch_schedule_feed.return_value = {"gameDates": []}
        poller.build_schedule_feed_map = MagicMock(return_value={DATE: {}})
    poller.reconcile_recent_schedule()
    poller.reconcile_recent_schedule()
    assert "pendingFinalUpdates" not in poller.get_games_from_s3(DATE)[0]
    assert poller.update_page_artifacts_for_gamepack.call_count == 2
    poller.request_minutesmap_revalidation.assert_called_once()
    assert poller.fetch_nba_data.call_count == 2


def test_only_failed_manifest_and_revalidation_are_retried(poller):
    poller.update_manifest = MagicMock(side_effect=[OSError("read failed"), None])
    poller.request_minutesmap_revalidation.side_effect = [False, True]
    poller.poll_once(enqueue_caption=None)
    game, = poller.get_games_from_s3(DATE)
    result = poller.request_minutesmap_revalidation.call_args.args[0]
    targets = {key: result[key] for key in ("teams", "players")}
    assert game["pendingFinalUpdates"] == {"manifest": True, "revalidate": targets}

    poller.load_gamepack = MagicMock()
    poller.update_page_artifacts_for_gamepack = MagicMock()
    poller.poll_once(enqueue_caption=None)
    assert "pendingFinalUpdates" not in poller.get_games_from_s3(DATE)[0]
    poller.load_gamepack.assert_not_called()
    poller.update_page_artifacts_for_gamepack.assert_not_called()
    poller.request_minutesmap_revalidation.assert_called_with(targets)
    assert poller.update_manifest.call_count == 2


def test_live_game_updates_and_recovery_share_one_schedule_write(poller):
    live = {"id": "live", "status": "Q3 05:00", "starttime": f"{DATE}T19:00:00"}
    final = {"id": GAME, "status": "Final", "pendingFinalUpdates": {"manifest": True}}
    poller.get_games_from_s3 = MagicMock(return_value=[live, final])
    poller.upload_schedule_s3 = MagicMock()
    poller.process_game = MagicMock(return_value=(False, {"homescore": 75}))
    poller.update_manifest = MagicMock()

    enqueue = MagicMock()
    assert poller.poll_once(enqueue_caption=enqueue) is True
    assert poller.process_game.call_args.kwargs["enqueue_caption"] is enqueue
    poller.process_game.assert_called_once()
    assert poller.process_game.call_args.args[0] is live
    poller.update_manifest.assert_called_once()
    poller.upload_schedule_s3.assert_called_once()
    games = poller.upload_schedule_s3.call_args.kwargs["games_list"]
    assert games[0]["homescore"] == 75
    assert "pendingFinalUpdates" not in games[1]


def test_unconfigured_revalidation_is_optional(poller):
    poller.MINUTESMAP_REVALIDATE_SECRET = ""
    poller.request_minutesmap_revalidation.return_value = False
    poller.poll_once(enqueue_caption=None)
    assert "pendingFinalUpdates" not in poller.get_games_from_s3(DATE)[0]


def test_missing_flow_requires_fresh_play_by_play_before_confirming_final(poller):
    poller.load_gamepack = MagicMock(return_value=None)
    poller.update_manifest = MagicMock()
    poller.poll_once(enqueue_caption=None)
    game, = poller.get_games_from_s3(DATE)
    assert game["finalConfirmed"] is False and game["box_etag"] == "live"
    assert game["play_etag"] is None
    poller.update_manifest.assert_not_called()
    poller.request_minutesmap_revalidation.assert_not_called()

    poller.process_playbyplay_payload = MagicMock(return_value=GAMEPACK["flow"])
    poller.fetch_nba_data.side_effect = [
        ({"game": {"actions": [{"description": "Game End"}]}}, "fresh"),
        ({"game": FINAL_BOX}, "final"),
    ]
    poller.poll_once(enqueue_caption=None)
    assert poller.fetch_nba_data.call_args_list[2].args[1] is None
    game, = poller.get_games_from_s3(DATE)
    assert game["finalConfirmed"] and game["play_etag"] == "fresh"
    poller.update_manifest.assert_called_once()
    poller.request_minutesmap_revalidation.assert_called_once()


@pytest.mark.parametrize("last_change", [
    {"time": "0224.00"},  # Even with no further scoring the rotation is incomplete.
    {"homeScore": "0"},
    {"quarter": 3},
    {"time": None},
])
@pytest.mark.parametrize("cached", [True, False])
def test_final_box_waits_for_complete_matching_flow(poller, last_change, cached):
    stale = {**GAMEPACK["flow"], "last": {**GAMEPACK["flow"]["last"], **last_change}}
    poller.load_gamepack = MagicMock(return_value={"flow": stale})
    poller.process_playbyplay_payload = MagicMock(return_value=stale)
    play = {"game": {"actions": [{"description": "Period End"}]}}
    poller.fetch_nba_data.side_effect = [
        (None if cached else play, "partial"), ({"game": FINAL_BOX}, "final"),
        (play, "complete"), ({"game": FINAL_BOX}, "final"),
    ]
    poller.upload_json_to_s3 = MagicMock()
    poller.publish_final_pages = MagicMock(return_value=None)
    poller.publish_manifest_entry = MagicMock(return_value=True)

    poller.poll_once(enqueue_caption=None)
    game, = poller.get_games_from_s3(DATE)
    assert game["status"] == "Final" and not game["finalConfirmed"]
    assert game["play_etag"] is None and game["box_etag"] == "live"
    poller.upload_json_to_s3.assert_not_called()
    poller.publish_final_pages.assert_not_called()
    poller.publish_manifest_entry.assert_not_called()

    poller.process_playbyplay_payload.return_value = GAMEPACK["flow"]
    poller.poll_once(enqueue_caption=None)
    game, = poller.get_games_from_s3(DATE)
    assert all(call.args[1] is None for call in poller.fetch_nba_data.call_args_list[2:])
    assert game["finalConfirmed"] and game["play_etag"] == "complete"
    poller.publish_final_pages.assert_called_once()
    poller.publish_manifest_entry.assert_called_once()


def test_final_flow_retries_move_to_reconciliation_and_preserve_page_retry(poller):
    poller.FINAL_FLOW_FAST_ATTEMPTS = 2
    poller.load_gamepack = MagicMock(return_value=None)
    poller.fetch_nba_data.side_effect = [
        (None, "play"), ({"game": FINAL_BOX}, "final"),
        (None, None), (None, None),
        ({"game": {"actions": [{"description": "Game End"}]}}, "new"),
        ({"game": FINAL_BOX}, "final"),
    ]
    poller.process_playbyplay_payload = MagicMock(return_value=GAMEPACK["flow"])
    poller.publish_final_pages = MagicMock(return_value={"pages": True})
    poller.publish_manifest_entry = MagicMock(return_value=False)
    assert [poller.poll_once(enqueue_caption=None) for _ in range(3)] == [True, True, False]
    game, = poller.get_games_from_s3(DATE)
    assert game["pendingFinalUpdates"] == {"flow": GAMEPACK["id"], "retried": True}
    assert poller.fetch_nba_data.call_count == 4
    poller.reconcile_schedule_date(DATE, {GAME: {"id": GAME, "status": "Final"}})
    game, = poller.get_games_from_s3(DATE)
    assert game["finalConfirmed"] and not game["finalFlowAttempts"]
    assert game["pendingFinalUpdates"] == {"pages": True, "manifest": True}


def test_game_end_can_precede_a_late_scorer_edit_in_the_raw_feed(poller):
    actions = [
        {"description": "Game End", "period": 4, "clock": "PT00M00.00S"},
        {"description": "Period End", "period": 1, "clock": "PT00M00.00S"},
    ]
    poller.fetch_nba_data.side_effect = [({"game": {"actions": actions}}, "new"), (None, "live")]
    poller.process_playbyplay_payload = MagicMock(return_value=GAMEPACK["flow"])
    done, updates = poller.process_game({"id": GAME, "nbaGameId": GAMEPACK["id"], "status": "Q4",
                                        "homeTeamId": 1, "awayTeamId": 2})
    assert not done and updates["status"] == "Final" and not updates["finalConfirmed"]


def test_matching_scores_still_require_the_correct_final_period(poller):
    last = GAMEPACK["flow"]["last"]
    assert not poller.final_flow_matches_box({"last": {**last, "quarter": 4}}, {**FINAL_BOX, "period": 5})
    assert poller.final_flow_matches_box({"last": {**last, "quarter": 5}}, {**FINAL_BOX, "period": 5})
    short = {"last": {**last, "quarter": 1, "time": "000.00"}}
    assert poller.final_flow_matches_box(short, {**FINAL_BOX, "gameId": "0032500004", "period": 1})
    assert not poller.final_flow_matches_box(
        {"last": {**last, "homeScore": "0", "awayScore": "0"}},
        {"homeTeam": {"score": 0}, "awayTeam": {"score": 0}},
    )


@pytest.mark.parametrize("failure", [None, ValueError("bad clock")])
def test_audit_cannot_interrupt_final_publication(poller, capsys, failure):
    poller.audit_final_game = MagicMock(return_value=["away time mismatch"], side_effect=failure)
    poller.publish_final_pages = MagicMock(return_value=None)
    poller.poll_once(enqueue_caption=None)

    game, = poller.get_games_from_s3(DATE)
    assert game["finalConfirmed"] and not game.get("pendingFinalUpdates")
    poller.publish_final_pages.assert_called_once()
    poller.audit_final_game.assert_called_once_with(poller.publish_final_pages.call_args.args[1])
    assert poller.fetch_nba_data.call_count == 2
    output = capsys.readouterr().out
    assert "Final audit:" in output and GAME in output
    assert ("bad clock" if failure else "away time mismatch") in output
