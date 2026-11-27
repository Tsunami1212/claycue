"""One small contract check using an in-process stub, never a provider or a model."""
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from engine.planner import model_plan

ROOT=Path(__file__).resolve().parents[1]


class PlannerTest(unittest.TestCase):
    def test_a_submitted_brief_becomes_an_additive_plan(self):
        sample = json.loads((ROOT / "examples/inspection-plan.json").read_text(encoding="utf-8"))
        stage = {"title":"Room", "seconds":5, "world":"Y up", "actors":[], "sets":[], "shots":[]}
        with patch("engine.planner.request.build_opener") as opener:
            fake = opener.return_value.open
            fake.return_value.__enter__.return_value.read.return_value = json.dumps({"choices":[{"message":{"content":json.dumps(sample)}}]}).encode()
            plan = model_plan("Place a shelf", stage, config=("https://provider.invalid/v1","test-model","test-only"))
            self.assertEqual(fake.call_count,1)
            req = fake.call_args.args[0]
            self.assertEqual(req.full_url,"https://provider.invalid/v1/chat/completions")
            payload = json.loads(req.data)
            self.assertEqual(payload["model"],"test-model")
            self.assertEqual(json.loads(payload["messages"][1]["content"])["brief"],"Place a shelf")
            self.assertEqual([g["name"] for g in plan["objects"]],[g["name"] for g in sample["groups"]])
