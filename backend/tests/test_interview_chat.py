import unittest
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, patch
from types import SimpleNamespace
from fastapi.testclient import TestClient

from backend.main import app
from backend.services.ledger_service import ledger_service
from backend.services import blueprint_service
from backend.services.blueprint_service import build_fallback_blueprint, save_blueprint

class TestInterviewChatAPI(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        path = str(Path(directory) / "voice.db")
        self.enterContext(patch("backend.services.ledger_service._DB_PATH", path))
        self.enterContext(patch.object(blueprint_service, "_BP_DB_PATH", path))
        self.enterContext(patch.object(blueprint_service, "_blueprint_store", {}))
        ledger_service.init_db()
        blueprint_service._init_blueprint_table()
        self.enterContext(patch("backend.services.chat_service._groq_client", None))
        self.client = TestClient(app)
        self.session_id = "test_chat_unit_999"
        bp = build_fallback_blueprint("Google", "Staff Software Engineer", "Staff")
        save_blueprint(self.session_id, bp)

    def test_start_interview_greeting(self):
        res = self.client.post("/api/interview/start", json={
            "session_id": self.session_id,
            "persona_id": "alex",
            "company": "Google",
            "role": "Staff Software Engineer",
            "seniority": "Staff",
            "participant_name": "Aarit"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("interviewer_text", data)
        self.assertTrue(len(data["interviewer_text"]) > 10)
        self.assertIn("Alex Rivera", data["interviewer_text"])
        self.assertEqual(data["question_index"], 0)

        # Verify ledger has the greeting recorded
        turns = ledger_service.get_session_turns(self.session_id)
        self.assertTrue(len(turns) >= 1)
        self.assertEqual(turns[0].speaker, "interviewer")

    def test_chat_turn_progression(self):
        # 1. Start session
        self.client.post("/api/interview/start", json={
            "session_id": self.session_id,
            "persona_id": "alex",
        })

        # 2. Candidate intro
        res = self.client.post("/api/interview/chat", json={
            "session_id": self.session_id,
            "candidate_text": "Hi Alex, I'm Aarit with 4 years of experience building distributed systems in Python.",
            "persona_id": "alex"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("interviewer_text", data)
        self.assertFalse(data["is_finished"])

        # Check that candidate turn + interviewer reply were logged in ledger
        turns = ledger_service.get_session_turns(self.session_id)
        self.assertTrue(len(turns) >= 3)
        speakers = [t.speaker for t in turns]
        self.assertIn("candidate", speakers)
        self.assertIn("interviewer", speakers)

    def turn(self, text, **kwargs):
        res = self.client.post("/api/interview/chat", json={
            "session_id": self.session_id, "candidate_text": text, **kwargs,
        })
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def test_hands_free_progression(self):
        self.client.post("/api/interview/start", json={"session_id": self.session_id})
        self.assertEqual(self.turn("Hello")["question_index"], 0)
        intro = self.turn("I build payment systems in Python.")
        self.assertEqual(intro["question_index"], 1)
        self.assertEqual(ledger_service.get_session_turns(self.session_id)[-1].question_index, 1)
        self.assertEqual(self.turn("Um")["question_index"], 1)
        probe = self.turn("I use Kafka", persona_id="marcus")
        self.assertEqual(probe["stage"], "follow_up")
        self.assertIn("Kafka", probe["interviewer_text"])
        self.assertEqual(probe["question_index"], 1)
        repeat = self.turn("Could you repeat that?")
        self.assertEqual(repeat["interviewer_text"], probe["interviewer_text"])
        self.assertEqual(self.turn("Can you clarify the constraints?")["stage"], "clarification")
        self.assertEqual(self.turn("[inaudible]")["question_index"], 1)
        answer = self.turn("Kafka consumers commit offsets after writes", persona_id="marcus")
        self.assertEqual(answer["question_index"], 2)
        self.assertIn(answer["current_question_text"], answer["interviewer_text"])
        self.assertEqual(self.turn("", code_snippet="return items[0]")["question_index"], 3)
        for number in range(4, intro["total_questions"] + 1):
            self.assertEqual(self.turn("Next question")["question_index"], number)
        self.assertFalse(self.turn("I used a queue")["is_finished"])
        self.assertTrue(self.turn("The queue buffers traffic spikes.")["is_finished"])
        count = len(ledger_service.get_session_turns(self.session_id))
        self.assertTrue(self.turn("One more thing")["is_finished"])
        self.assertEqual(len(ledger_service.get_session_turns(self.session_id)), count)

    def test_partial_answers_and_requests_to_move_on(self):
        self.client.post("/api/interview/start", json={"session_id": self.session_id})
        self.turn("I work on payments.")
        with patch("backend.services.chat_service._spoken_reply", return_value="Why?"):
            for index, answer in enumerate([
                "Arrays because indexing is faster.",
                "I would use Kafka to avoid blocking.",
                "Honestly I don't know the answer.",
                "Can we please move on to the next question?",
            ], start=2):
                response = self.turn(answer)
                self.assertEqual(response["question_index"], index)
                self.assertNotIn("Why?", response["interviewer_text"])
            self.assertEqual(self.turn("Could you clarify?")["stage"], "clarification")
            self.assertEqual(self.turn("Maybe queues")["question_index"], 6)

    def test_repeated_hints_cannot_stall_the_interview(self):
        self.client.post("/api/interview/start", json={"session_id": self.session_id})
        self.turn("I work on payments.")
        for expected in [1, 1, 2]:
            self.assertEqual(self.turn("Give me a hint")["question_index"], expected)

    def test_model_probe_is_limited_to_one_per_question(self):
        self.client.post("/api/interview/start", json={"session_id": self.session_id})
        self.turn("I work on payments.")
        question = "What if that retry charges the card twice?"
        response = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=question))])
        with patch("backend.services.chat_service._groq_client") as client:
            client.chat.completions.create = AsyncMock(return_value=response)
            probe = self.turn("I would retry failed operations after waiting for a few seconds.")
            self.assertEqual(probe["interviewer_text"], question)
            self.assertEqual(probe["question_index"], 1)
            second = self.turn("I would use a unique payment identifier.")
            self.assertEqual(second["question_index"], 2)
            self.assertNotIn(question, second["interviewer_text"])

    def test_fresh_attempt_uses_intake_plan_and_scores_only_current_answers(self):
        intake = self.session_id + "_intake"
        bp = build_fallback_blueprint("Example", "Engineer", "Junior")
        bp.questions[0].text = "How did you test the search feature on your project?"
        save_blueprint(intake, bp)
        other = build_fallback_blueprint("Another Company", "Developer", "Senior")
        save_blueprint("other_interview", other)
        blueprint_service._blueprint_store.clear()
        self.assertIsNone(blueprint_service.get_blueprint("unrelated_session"))
        self.session_id += "_fresh"
        self.client.post("/api/interview/start", json={
            "session_id": self.session_id, "blueprint_session_id": intake,
        })
        self.assertEqual(self.turn("I am a student.")["current_question_text"], bp.questions[0].text)
        self.assertEqual(self.turn("I used JUnit.")["stage"], "follow_up")
        self.turn("Can you clarify the requirements?")
        self.turn("I added tests for blank searches and misspelled names.")
        with patch("backend.services.evaluation_service.evaluate_question_assertions",
                   new_callable=AsyncMock, return_value=[]) as evaluate, patch(
            "backend.services.evaluation_service.synthesize_executive_spoken_debrief",
            new_callable=AsyncMock, return_value="Test debrief",
        ):
            report = self.client.post(f"/api/evaluate/{self.session_id}")
            self.assertEqual(report.status_code, 200, report.text)
            self.assertEqual(report.json()["unreached_question_count"], len(bp.questions) - 2)
            speeches = [call.kwargs["candidate_speech"] for call in evaluate.await_args_list]
            self.assertEqual(speeches, [
                "I used JUnit. I added tests for blank searches and misspelled names.", "",
            ])


if __name__ == "__main__":
    unittest.main()

