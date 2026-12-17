import os
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest


ET_ZONE = ZoneInfo("America/New_York")


class TestNbaGamePollerHelpers:
    @pytest.fixture(autouse=True)
    def setup_env(self, lambda_loader):
        os.environ["AWS_REGION"] = "us-east-1"
        os.environ["DATA_BUCKET"] = "test-bucket"

        path = os.path.join(os.path.dirname(__file__), "../nba-game-poller/nba_game_poller/poller.py")
        self.module = lambda_loader(path, "poller_under_test")
        yield

    def test_parse_start_time_et_handles_z_as_et(self):
        # NBA API uses 'Z' for ET; ensure we interpret it as ET.
        dt = self.module.parse_start_time_et("2025-01-01T19:00:00Z")
        assert dt is not None
        assert dt.tzinfo == ET_ZONE
        assert dt.hour == 19

    def test_parse_start_time_et_invalid(self):
        # Invalid timestamps should return None.
        assert self.module.parse_start_time_et("not-a-date") is None

    def test_status_indicates_live(self):
        # Common in-game status strings should be recognized as live.
        assert self.module.status_indicates_live({"status": "Q3 10:21"})
        assert self.module.status_indicates_live({"status": "Halftime"})
        assert self.module.status_indicates_live({"status": "OT"})
        assert not self.module.status_indicates_live({"status": "Final"})
        assert not self.module.status_indicates_live({"status": "7:30 PM ET"})

    def test_has_game_started_uses_time_when_not_live(self):
        # If not live, start time should gate game start.
        game = {"status": "Scheduled", "starttime": "2025-01-01T19:00:00Z"}
        now_et = datetime(2025, 1, 1, 19, 30, tzinfo=ET_ZONE)
        assert self.module.has_game_started(game, now_et)

        now_before = datetime(2025, 1, 1, 18, 0, tzinfo=ET_ZONE)
        assert not self.module.has_game_started(game, now_before)

    def test_protect_final_schedule_state_prevents_pregame_regression(self):
        existing = {
            "status": "Final",
            "homescore": 111,
            "awayscore": 109,
            "time": "",
        }
        incoming = {
            "status": "10:00 PM ET",
            "homescore": 0,
            "awayscore": 0,
            "time": "",
        }

        safe = self.module.protect_final_schedule_state(existing, incoming)
        assert safe["status"] == "Final"
        assert safe["homescore"] == 111
        assert safe["awayscore"] == 109

    def test_is_confirmed_terminal_game_requires_final_confirmation(self):
        assert not self.module.is_confirmed_terminal_game(
            {"status": "Final", "finalConfirmed": False}
        )
        assert self.module.is_confirmed_terminal_game({"status": "Final"})
        assert self.module.is_confirmed_terminal_game({"status": "Postponed"})

    def test_nba_cup_final_ids_are_regular_season(self):
        from nba_game_poller.season_types import season_type_from_game_id

        assert season_type_from_game_id("0062600001") == "regular"
        assert season_type_from_game_id("0012600024") == "preseason"

    def test_merge_flow_odds_drops_entries_ahead_of_last_play(self):
        # A bad boxscore clock (Q2 3:00 while plays are at Q2 10:49) must not stay in the timeline.
        existing_flow = {
            "last": {"quarter": 2, "time": "1049.00"},
            "odds": [
                {"quarter": 2, "time": "1101.00", "awayWinProb": 0.825},
                {"quarter": 2, "time": "0300.00", "awayWinProb": 0.865},
            ],
        }
        processed = {"last": {"quarter": 2, "time": "1021.00"}}
        snapshot = [
            {"quarter": 2, "time": "1021.00", "awayWinProb": 0.855},
            # Boxscore slightly ahead of the play feed is fine.
            {"quarter": 2, "time": "0945.00", "awayWinProb": 0.845},
        ]

        merged = self.module.merge_flow_odds(processed, existing_flow, snapshot)

        assert [(e["quarter"], e["time"]) for e in merged["odds"]] == [
            (2, "1101.00"),
            (2, "1021.00"),
            (2, "0945.00"),
        ]

    def test_merge_flow_odds_keeps_entries_across_period_and_overtime_boundaries(self):
        processed = {"last": {"quarter": 5, "time": "0430.00"}}
        snapshot = [
            {"quarter": 4, "time": "0000.00", "awayWinProb": 0.5},
            {"quarter": 5, "time": "0500.00", "awayWinProb": 0.5},
            {"quarter": 5, "time": "0400.00", "awayWinProb": 0.6},
            {"quarter": 5, "time": "0200.00", "awayWinProb": 0.7},
        ]

        merged = self.module.merge_flow_odds(processed, None, snapshot)

        assert [(e["quarter"], e["time"]) for e in merged["odds"]] == [
            (4, "0000.00"),
            (5, "0500.00"),
            (5, "0400.00"),
        ]
