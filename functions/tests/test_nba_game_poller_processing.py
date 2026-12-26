import json
import os
import unittest
from nba_game_poller.playbyplay_processing import (
    process_playbyplay_payload,
    resolve_overfull_lineups,
    sort_actions_by_order,
    time_to_seconds,
)

class TestPlayByPlayProcessing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture_path = os.path.join(os.path.dirname(__file__), "fixtures/0012200039.json")
        with open(fixture_path, "r", encoding="utf-8") as f:
            payload = json.load(f)
        cls.actions = payload["actions"] if isinstance(payload, dict) else payload

        cls.home_team_id = "1610612759"  # SAS
        cls.away_team_id = "1610612740"  # NOP

    def test_outputs_expected_shape(self):
        processed = process_playbyplay_payload(
            game_id="0012200039",
            actions=self.actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )

        self.assertEqual(processed["v"], 2)
        self.assertEqual(processed["periods"], 4)

        self.assertIsInstance(processed["feed"], list)
        self.assertEqual(len(processed["feed"]), len(self.actions))

        self.assertIsInstance(processed["score"], list)
        self.assertIsInstance(processed["players"], dict)
        self.assertIsInstance(processed["segments"], dict)
        self.assertIsInstance(processed["events"], list)

    def test_score_timeline_final_score_present(self):
        processed = process_playbyplay_payload(
            game_id="0012200039",
            actions=self.actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        self.assertGreater(len(processed["score"]), 0)

        last = processed["score"][-1]
        self.assertEqual(last["awayScore"], "111")
        self.assertEqual(last["homeScore"], "97")
        self.assertEqual(last["quarter"], 4)

    def test_a_final_entry_with_an_impossible_clock_stays_at_the_end(self):
        # On 2026-12-21 the feed ended Chicago at Miami with 19:26 left in the fourth, which
        # put the final score before the quarter's first play.
        def process(actions):
            return process_playbyplay_payload(
                game_id="0012200039", actions=actions,
                away_team_id=self.away_team_id, home_team_id=self.home_team_id,
            )

        last = self.actions[-1]
        self.assertEqual(last["actionType"], "period")
        broken = [
            {**action, "clock": "PT19M26.00S"} if action is last else action
            for action in self.actions
        ]
        self.assertEqual(process(broken)["score"], process(self.actions)["score"])
        self.assertEqual(sort_actions_by_order(broken)[-1]["actionNumber"], last["actionNumber"])

    def test_a_basket_with_an_impossible_clock_takes_the_play_before_its_clock(self):
        def play(order, period, clock):
            return {"orderNumber": order, "actionNumber": order, "period": period, "clock": clock}

        plays = [
            play(1, 1, "PT00M00.00S"),
            play(2, 2, "PT14M59.00S"),
            play(3, 2, "PT11M40.00S"),
            play(4, 2, "PT13M10.00S"),
            play(5, 2, "PT11M20.00S"),
            play(6, 5, "PT06M00.00S"),
            play(7, 5, "PT05M00.00S"),
        ]
        self.assertEqual(
            [(action["orderNumber"], action["clock"]) for action in sort_actions_by_order(plays)],
            [
                (1, "PT00M00.00S"), (2, "PT12M00.00S"), (3, "PT11M40.00S"), (4, "PT11M40.00S"),
                (5, "PT11M20.00S"), (6, "PT05M00.00S"), (7, "PT05M00.00S"),
            ],
        )
        self.assertEqual(plays[1]["clock"], "PT14M59.00S")

    def test_assist_actions_are_injected(self):
        processed = process_playbyplay_payload(
            game_id="0012200039",
            actions=self.actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )

        # In the fixture: "Murphy III ... (Jones 1 AST)" at actionNumber 11, NOP.
        away_players = processed["players"]["away"].values()
        self.assertTrue(
            any(
                a.get("type") == "Assist" and a.get("seq") == "11a"
                for player_actions in away_players
                for a in (player_actions or [])
            ),
            "Expected injected assist action '11a' in away player action maps",
        )

    def test_assist_only_player_has_timeline(self):
        actions = [
            {
                "actionNumber": 1,
                "actionId": 1,
                "clock": "PT11M10.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 999,
                "playerName": "Scorer",
                "playerNameI": "S. Scorer",
                "description": "Scorer 2PT Jump Shot (2 PTS) (A. Helper 1 AST)",
                "actionType": "Made Shot",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "2",
            }
        ]
        processed = process_playbyplay_payload(
            game_id="test-assist-only",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        helper_timeline = processed["segments"]["away"].get("A. Helper")
        self.assertIsNotNone(helper_timeline)
        self.assertGreater(len(helper_timeline), 0)
        self.assertEqual(helper_timeline[0]["start"], "1200.00")
        self.assertEqual(helper_timeline[0]["end"], "1110.00")

    def test_all_actions_sorted_period_then_clock_desc(self):
        processed = process_playbyplay_payload(
            game_id="0012200039",
            actions=self.actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        all_actions = processed["events"]
        self.assertGreater(len(all_actions), 0)

        def key(a):
            return (int(a.get("quarter") or 0), -time_to_seconds(a.get("time")))

        for prev, cur in zip(all_actions, all_actions[1:]):
            self.assertLessEqual(key(prev), key(cur))

    def test_player_timelines_have_complete_segments(self):
        processed = process_playbyplay_payload(
            game_id="0012200039",
            actions=self.actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )

        timelines = [processed["segments"]["away"], processed["segments"]["home"]]
        checked = 0
        for team_tl in timelines:
            for _, segments in team_tl.items():
                for seg in segments or []:
                    checked += 1
                    self.assertIn("start", seg)
                    self.assertIn("end", seg)
                    self.assertIsNotNone(seg["start"])
                    self.assertIsNotNone(seg["end"])
        self.assertGreater(checked, 0, "Expected at least one playtime segment to be produced")

    def test_seed_players_create_q1_segments(self):
        processed = process_playbyplay_payload(
            game_id="seed-q1",
            actions=[],
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            seed_home=["A. Starter"],
            seed_away=["B. Starter"],
            seed_clock="PT11M34.00S",
            seed_period=1,
        )
        self.assertIn("A. Starter", processed["players"]["home"])
        self.assertIn("B. Starter", processed["players"]["away"])

        home_segments = processed["segments"]["home"]["A. Starter"]
        away_segments = processed["segments"]["away"]["B. Starter"]
        self.assertEqual(home_segments[0]["start"], "1200.00")
        self.assertEqual(home_segments[0]["end"], "1134.00")
        self.assertEqual(away_segments[0]["start"], "1200.00")
        self.assertEqual(away_segments[0]["end"], "1134.00")

    def test_seed_players_never_exceed_five_on_court(self):
        names = ["One", "Two", "Three", "Four", "Five"]
        actions = [
            {
                "actionNumber": idx + 1,
                "clock": f"PT11M{50 - idx * 5:02d}.00S",
                "period": 1,
                "teamId": int(self.home_team_id),
                "teamTricode": "SAS",
                "personId": 3000 + idx,
                "playerName": name,
                "playerNameI": f"P. {name}",
                "description": f"P. {name} 2PT Jump Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": str(2 * (idx + 1)),
                "scoreAway": "0",
            }
            for idx, name in enumerate(names)
        ]

        processed = process_playbyplay_payload(
            game_id="seed-sixth",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            seed_home=[f"P. {name}" for name in names] + ["D. Extra"],
            seed_away=[],
            seed_clock="PT11M20.00S",
            seed_period=1,
        )

        home_segments = processed["segments"]["home"]
        self.assertEqual(home_segments.get("D. Extra", []), [])
        on_court = [name for name, segments in home_segments.items() if segments]
        self.assertEqual(len(on_court), 5)

    @staticmethod
    def _full_quarter_five():
        return {
            name: [{"start": "PT12M00.00S", "end": "PT00M00.00S", "period": 1}]
            for name in ("One", "Two", "Three", "Four", "Five")
        }

    def test_overfull_lineup_drops_unbacked_guess(self):
        playtimes = self._full_quarter_five()
        playtimes["Extra"] = [
            {"start": "PT12M00.00S", "end": "PT03M00.00S", "period": 1, "guess": True}
        ]

        resolved = resolve_overfull_lineups(playtimes, {"Extra": []}, "home")

        self.assertEqual(resolved["Extra"], [])
        self.assertEqual(len(resolved["One"]), 1)

    def test_overfull_lineup_trims_guess_to_first_action(self):
        playtimes = self._full_quarter_five()
        playtimes["Five"] = [{"start": "PT12M00.00S", "end": "PT06M00.00S", "period": 1}]
        playtimes["Late"] = [
            {"start": "PT12M00.00S", "end": "PT00M00.00S", "period": 1, "guess": True}
        ]
        actions = {"Late": [{"clock": "PT06M00.00S", "period": 1}]}

        resolved = resolve_overfull_lineups(playtimes, actions, "home")

        self.assertEqual(
            [(seg["start"], seg["end"]) for seg in resolved["Late"]],
            [("PT06M00.00S", "PT00M00.00S")],
        )

    def test_overfull_lineup_leaves_ambiguous_guesses(self):
        playtimes = self._full_quarter_five()
        del playtimes["Five"]
        for name in ("GuessA", "GuessB"):
            playtimes[name] = [
                {"start": "PT12M00.00S", "end": "PT00M00.00S", "period": 1, "guess": True}
            ]

        resolved = resolve_overfull_lineups(playtimes, {}, "home")

        self.assertEqual(len(resolved["GuessA"]), 1)
        self.assertEqual(len(resolved["GuessB"]), 1)

    def test_seed_players_without_clock_have_no_segments(self):
        processed = process_playbyplay_payload(
            game_id="seed-no-clock",
            actions=[],
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            seed_home=["A. Starter"],
            seed_away=["B. Starter"],
            seed_clock=None,
            seed_period=1,
        )
        self.assertIn("A. Starter", processed["players"]["home"])
        self.assertIn("B. Starter", processed["players"]["away"])
        self.assertEqual(processed["segments"]["home"]["A. Starter"], [])
        self.assertEqual(processed["segments"]["away"]["B. Starter"], [])

    def test_play_order_separates_a_substitution_between_free_throws(self):
        team_id = int(self.away_team_id)

        def action(number, order, action_type, description, person_id, name, sub_type="", away="0"):
            return {
                "actionNumber": number,
                "orderNumber": order,
                "clock": "PT06M40.00S",
                "period": 1,
                "teamId": team_id,
                "teamTricode": "NOP",
                "personId": person_id,
                "playerNameI": name,
                "description": description,
                "actionType": action_type,
                "subType": sub_type,
                "scoreHome": "0",
                "scoreAway": away,
            }

        actions = [
            action(10, 100, "freethrow", "MISS L. Shooter Free Throw 1 of 2", 1, "L. Shooter", "1 of 2"),
            action(11, 110, "substitution", "SUB out: M. Out", 2, "M. Out", "out"),
            action(12, 111, "substitution", "SUB in: Q. In", 3, "Q. In", "in"),
            action(13, 120, "freethrow", "L. Shooter Free Throw 2 of 2 (1 PTS)", 1, "L. Shooter", "2 of 2", "1"),
        ]
        processed = process_playbyplay_payload(
            game_id="ft-sub",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )

        score = processed["score"]
        self.assertEqual(len(score), 1)
        goes_out = processed["segments"]["away"]["M. Out"][0]
        comes_in = processed["segments"]["away"]["Q. In"][0]
        self.assertEqual(goes_out["end"], comes_in["start"])
        # The made free throw comes after the substitution in play order.
        self.assertLess(goes_out["endOrder"], score[0]["order"])
        self.assertLess(comes_in["startOrder"], score[0]["order"])
        self.assertNotIn("_playOrder", json.dumps(processed))

    def test_interrupted_free_throws_keep_both_foul_and_scoring_order(self):
        def event(kind, score, **details):
            return {
                "actionType": kind, "scoreAway": str(score), "scoreHome": "0",
                "clock": "PT00M27.30S", "period": 4, **details,
            }

        actions = [
            event("foul", 0, subType="personal"),
            event("freethrow", 1, subType="1 of 2"),
            event("substitution", 1, subType="out"),
            event("foul", 1, subType="technical"),
            event("freethrow", 2, descriptor="technical"),
            event("freethrow", 3, subType="2 of 2"),
            event("freethrow", 4, clock="PT00M02.00S"),
            event("freethrow", 5, period=5),
        ]
        for i, action in enumerate(actions):
            action.update(actionNumber=i + 1, orderNumber=i + 1)
        result = process_playbyplay_payload(game_id="interrupted", actions=actions)
        self.assertEqual(
            [(s["awayScore"], s["order"], s.get("foulOrder")) for s in result["score"]],
            [("1", 2, 1), ("2", 5, 4), ("3", 6, 1), ("4", 7, None), ("5", 8, None)],
        )

    def test_off_court_technical_foul_does_not_start_segment(self):
        actions = [
            {
                "actionNumber": 0,
                "actionId": 0,
                "clock": "PT12M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "SUB in: J. Brown",
                "actionType": "substitution",
                "subType": "in",
                "scoreHome": "50",
                "scoreAway": "50",
            },
            {
                "actionNumber": 1,
                "actionId": 1,
                "clock": "PT05M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "SUB out: J. Brown",
                "actionType": "substitution",
                "subType": "out",
                "scoreHome": "50",
                "scoreAway": "50",
            },
            {
                "actionNumber": 2,
                "actionId": 2,
                "clock": "PT05M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "J. Brown technical FOUL (1 Tech)",
                "actionType": "foul",
                "subType": "technical",
                "scoreHome": "50",
                "scoreAway": "50",
            },
        ]
        processed = process_playbyplay_payload(
            game_id="off-court-tech",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        brown_segments = processed["segments"]["away"].get("J. Brown") or []
        self.assertEqual(len(brown_segments), 1)
        self.assertEqual(brown_segments[0]["start"], "1200.00")
        self.assertEqual(brown_segments[0]["end"], "0500.00")

    def test_off_court_ejection_does_not_start_segment(self):
        actions = [
            {
                "actionNumber": 0,
                "actionId": 0,
                "clock": "PT12M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "SUB in: J. Brown",
                "actionType": "substitution",
                "subType": "in",
                "scoreHome": "50",
                "scoreAway": "50",
            },
            {
                "actionNumber": 1,
                "actionId": 1,
                "clock": "PT05M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "SUB out: J. Brown",
                "actionType": "substitution",
                "subType": "out",
                "scoreHome": "50",
                "scoreAway": "50",
            },
            {
                "actionNumber": 2,
                "actionId": 2,
                "clock": "PT05M00.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 101,
                "playerName": "Brown",
                "playerNameI": "J. Brown",
                "description": "Ejection J. Brown",
                "actionType": "ejection",
                "subType": "other",
                "scoreHome": "50",
                "scoreAway": "50",
            },
        ]
        processed = process_playbyplay_payload(
            game_id="off-court-ejection",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        brown_segments = processed["segments"]["away"].get("J. Brown") or []
        self.assertEqual(len(brown_segments), 1)
        self.assertEqual(brown_segments[0]["start"], "1200.00")
        self.assertEqual(brown_segments[0]["end"], "0500.00")

    def test_unlabeled_non_roster_technical_does_not_create_player_row(self):
        actions = [
            {
                "actionNumber": 142,
                "actionId": 142,
                "clock": "PT01M26.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 200755,
                "playerName": "",
                "playerNameI": "",
                "description": "NOP technical FOUL",
                "actionType": "foul",
                "subType": "technical",
                "scoreHome": "26",
                "scoreAway": "16",
            }
        ]

        processed = process_playbyplay_payload(
            game_id="unlabeled-staff-technical",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            away_player_labels={2544: "LeBron James"},
        )

        self.assertNotIn("Player 200755", processed["players"]["away"])
        self.assertNotIn("Player 200755", processed["segments"]["away"])

    def test_off_court_personal_foul_does_not_create_sixth_player(self):
        actions = [
            {
                "actionNumber": 1,
                "actionId": 1,
                "clock": "PT12M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 201,
                "playerName": "One",
                "playerNameI": "P. One",
                "description": "SUB in: P. One",
                "actionType": "substitution",
                "subType": "in",
                "qualifiers": ["startperiod"],
            },
            {
                "actionNumber": 2,
                "actionId": 2,
                "clock": "PT12M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 202,
                "playerName": "Two",
                "playerNameI": "P. Two",
                "description": "SUB in: P. Two",
                "actionType": "substitution",
                "subType": "in",
                "qualifiers": ["startperiod"],
            },
            {
                "actionNumber": 3,
                "actionId": 3,
                "clock": "PT12M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 203,
                "playerName": "Three",
                "playerNameI": "P. Three",
                "description": "SUB in: P. Three",
                "actionType": "substitution",
                "subType": "in",
                "qualifiers": ["startperiod"],
            },
            {
                "actionNumber": 4,
                "actionId": 4,
                "clock": "PT12M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 204,
                "playerName": "Four",
                "playerNameI": "P. Four",
                "description": "SUB in: P. Four",
                "actionType": "substitution",
                "subType": "in",
                "qualifiers": ["startperiod"],
            },
            {
                "actionNumber": 5,
                "actionId": 5,
                "clock": "PT12M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 205,
                "playerName": "Five",
                "playerNameI": "P. Five",
                "description": "SUB in: P. Five",
                "actionType": "substitution",
                "subType": "in",
                "qualifiers": ["startperiod"],
            },
            {
                "actionNumber": 6,
                "actionId": 6,
                "clock": "PT10M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 205,
                "playerName": "Five",
                "playerNameI": "P. Five",
                "description": "SUB out: P. Five",
                "actionType": "substitution",
                "subType": "out",
            },
            {
                "actionNumber": 7,
                "actionId": 7,
                "clock": "PT10M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 206,
                "playerName": "Six",
                "playerNameI": "P. Six",
                "description": "SUB in: P. Six",
                "actionType": "substitution",
                "subType": "in",
            },
            {
                "actionNumber": 8,
                "actionId": 8,
                "clock": "PT09M59.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 205,
                "playerName": "Five",
                "playerNameI": "P. Five",
                "description": "P. Five personal FOUL (2 PF)",
                "actionType": "foul",
                "subType": "personal",
            },
        ]
        processed = process_playbyplay_payload(
            game_id="off-court-foul-cap",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )

        five_segments = processed["segments"]["away"].get("P. Five") or []
        self.assertEqual(len(five_segments), 1)
        self.assertEqual(five_segments[0]["start"], "1200.00")
        self.assertEqual(five_segments[0]["end"], "1000.00")

        away_segments = processed["segments"]["away"]
        boundaries = set()
        for segments in away_segments.values():
            for seg in segments or []:
                boundaries.add(time_to_seconds(seg.get("start")))
                boundaries.add(time_to_seconds(seg.get("end")))
        sorted_boundaries = sorted((b for b in boundaries if b is not None), reverse=True)
        max_on = 0
        for idx in range(len(sorted_boundaries) - 1):
            start = sorted_boundaries[idx]
            end = sorted_boundaries[idx + 1]
            if start <= end:
                continue
            on_count = 0
            for segments in away_segments.values():
                is_on = any(
                    time_to_seconds(seg.get("start")) >= start
                    and time_to_seconds(seg.get("end")) <= end
                    for seg in (segments or [])
                )
                if is_on:
                    on_count += 1
            max_on = max(max_on, on_count)

        self.assertEqual(max_on, 5)

    def test_carryover_player_stays_on_next_period(self):
        actions = [
            {
                "actionNumber": 1,
                "actionId": 1,
                "orderNumber": 1000,
                "clock": "PT01M00.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 500,
                "playerName": "Carry",
                "playerNameI": "C. Carry",
                "description": "C. Carry 2PT Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "2",
            },
            {
                "actionNumber": 2,
                "actionId": 2,
                "orderNumber": 2000,
                "clock": "PT11M50.00S",
                "period": 2,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 501,
                "playerName": "Other",
                "playerNameI": "O. Other",
                "description": "O. Other 2PT Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "4",
            },
            {
                "actionNumber": 3,
                "actionId": 3,
                "orderNumber": 3000,
                "clock": "PT11M50.00S",
                "period": 3,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 501,
                "playerName": "Other",
                "playerNameI": "O. Other",
                "description": "O. Other 2PT Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "6",
            },
        ]
        processed = process_playbyplay_payload(
            game_id="carryover-test",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        carry_segments = processed["segments"]["away"].get("C. Carry") or []
        q2_segments = [s for s in carry_segments if s.get("quarter") == 2]
        self.assertEqual(len(q2_segments), 1)
        self.assertEqual(q2_segments[0]["start"], "1200.00")
        self.assertEqual(q2_segments[0]["end"], "0000.00")

    def test_order_number_interleaving_periods_does_not_duplicate_segments(self):
        def shot(action_number, order_number, period, clock):
            return {
                "actionNumber": action_number,
                "actionId": action_number,
                "orderNumber": order_number,
                "clock": clock,
                "period": period,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 500,
                "playerName": "Carry",
                "playerNameI": "C. Carry",
                "description": "C. Carry 2PT Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "2",
            }

        # Late-Q3 actions carry higher orderNumbers than early-Q4 ones (seen in 0012600027).
        actions = [
            shot(1, 1000, 3, "PT11M00.00S"),
            shot(3, 2000, 4, "PT11M00.00S"),
            shot(2, 3000, 3, "PT02M00.00S"),
            shot(4, 4000, 4, "PT01M00.00S"),
        ]
        processed = process_playbyplay_payload(
            game_id="interleaved-order-test",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        segments = processed["segments"]["away"]["C. Carry"]
        self.assertEqual(
            [(s["quarter"], s["start"], s["end"]) for s in segments],
            [(3, "1200.00", "0000.00"), (4, "1200.00", "0100.00")],
        )

    def test_edited_action_order_number_does_not_reorder_within_period(self):
        def shot(action_number, order_number, clock, away_score):
            return {
                "actionNumber": action_number,
                "actionId": action_number,
                "orderNumber": order_number,
                "clock": clock,
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 500,
                "playerName": "Carry",
                "playerNameI": "C. Carry",
                "description": "C. Carry 2PT Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": away_score,
            }

        # An edited late-period action can get an orderNumber below the period's first actions.
        actions = [
            shot(3, 10, "PT00M45.00S", "6"),
            shot(1, 1000, "PT11M00.00S", "2"),
            shot(2, 2000, "PT06M00.00S", "4"),
        ]
        processed = process_playbyplay_payload(
            game_id="edited-order-test",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
        )
        self.assertEqual([s["awayScore"] for s in processed["score"]], ["2", "4", "6"])

    def test_players_with_same_initial_last_name_do_not_merge(self):
        actions = [
            {
                "actionNumber": 1,
                "actionId": 1,
                "clock": "PT11M50.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 1631114,
                "playerName": "Williams",
                "playerNameI": "J. Williams",
                "description": "J. Williams 2PT Jump Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "2",
            },
            {
                "actionNumber": 2,
                "actionId": 2,
                "clock": "PT11M40.00S",
                "period": 1,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 1631119,
                "playerName": "Williams",
                "playerNameI": "J. Williams",
                "description": "J. Williams 2PT Jump Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "4",
            },
        ]

        processed = process_playbyplay_payload(
            game_id="same-initials-test",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            away_player_labels={
                1631114: "Jalen Williams",
                1631119: "Jaylin Williams",
            },
        )

        away_players = processed["players"]["away"]
        away_segments = processed["segments"]["away"]

        self.assertIn("Jalen Williams", away_players)
        self.assertIn("Jaylin Williams", away_players)
        self.assertIn("Jalen Williams", away_segments)
        self.assertIn("Jaylin Williams", away_segments)
        self.assertEqual(len(away_players), 2)

    def test_target_score_games_use_single_period_without_synthetic_segments(self):
        actions = [
            {
                "actionNumber": 2,
                "actionId": 2,
                "orderNumber": 1000,
                "clock": "PT00M00.00S",
                "timeActual": "2026-02-14T02:00:00.000Z",
                "period": 1,
                "isTargetScoreLastPeriod": True,
                "teamId": int(self.away_team_id),
                "teamTricode": "NOP",
                "personId": 1001,
                "playerName": "Away",
                "playerNameI": "A. Away",
                "description": "A. Away 2PT Jump Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "0",
                "scoreAway": "2",
            },
            {
                "actionNumber": 3,
                "actionId": 3,
                "orderNumber": 2000,
                "clock": "PT00M00.00S",
                "timeActual": "2026-02-14T02:10:00.000Z",
                "period": 1,
                "isTargetScoreLastPeriod": True,
                "teamId": int(self.home_team_id),
                "teamTricode": "SAS",
                "personId": 2001,
                "playerName": "Home",
                "playerNameI": "H. Home",
                "description": "H. Home 2PT Jump Shot",
                "actionType": "2pt",
                "subType": "Jump Shot",
                "scoreHome": "2",
                "scoreAway": "2",
            },
        ]

        processed = process_playbyplay_payload(
            game_id="target-score-test",
            actions=actions,
            away_team_id=self.away_team_id,
            home_team_id=self.home_team_id,
            seed_home=["Starter"],
            seed_away=["Starter"],
            seed_clock="PT00M00.00S",
            seed_period=1,
        )

        self.assertEqual(processed["periods"], 1)
        self.assertEqual(processed["last"]["quarter"], 1)
        self.assertEqual(processed["last"]["time"], "000.00")
        self.assertEqual(processed["last"]["seq"], 3)
        self.assertEqual(processed["score"][0]["time"], "1200.00")
        self.assertEqual(processed["score"][-1]["time"], "000.00")

        action_times = set()
        for team_key in ("away", "home"):
            for actions_for_player in processed["players"][team_key].values():
                for action in actions_for_player:
                    action_times.add(action.get("time"))
        self.assertGreater(len(action_times), 1)

        all_segments = []
        for team_key in ("away", "home"):
            for segments in processed["segments"][team_key].values():
                all_segments.extend(segments or [])
        self.assertGreater(len(all_segments), 0)
