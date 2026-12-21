#!/usr/bin/env python3
"""수집 스크립트의 순수 도우미 함수 단위 테스트.

실행: python3 -m unittest discover -s tests -v
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import fetch_genrank as fg  # noqa: E402


class WeekLabelTest(unittest.TestCase):
    def test_matches_genrank_week_label(self):
        # 2026-12-20(일)에 시작한 주는 GenRank 사이트 표기로 '2026-52 주' (대회 페이지 실측 표기와 일치)
        self.assertEqual(fg.week_label("2026-12-20"), "2026-52 주")

    def test_january_first_week(self):
        # 1월 1일이 속한 주(일요일 시작)가 1주
        self.assertEqual(fg.week_label("2026-01-04"), "2026-02 주")
        self.assertEqual(fg.week_label("2026-11-29"), "2026-49 주")


class SurfaceLeadersTest(unittest.TestCase):
    def _matrix(self):
        return {
            "surfaces": [
                {"model_id": "a", "name": "A", "weight": 50},
                {"model_id": "b", "name": "B", "weight": 50},
            ],
            "rows": [
                {"slug": "brand1", "name": "브랜드1", "rank": 1,
                 "cells": [{"model_id": "a", "trials": 4, "mentions": 2}, {"model_id": "b", "trials": 4, "mentions": 1}]},
                {"slug": "brand2", "name": "브랜드2", "rank": 2,
                 "cells": [{"model_id": "a", "trials": 4, "mentions": 1}, {"model_id": "b", "trials": 4, "mentions": 4}]},
            ],
        }

    def test_leaders_split(self):
        out = fg.surface_leaders(self._matrix())
        self.assertEqual(out["leaders"]["a"]["slug"], "brand1")
        self.assertEqual(out["leaders"]["b"]["slug"], "brand2")
        self.assertEqual(out["distinct"], 2)
        self.assertEqual(out["agree_with_top1"], 1)

    def test_zero_trials_ignored(self):
        m = self._matrix()
        for r in m["rows"]:
            for c in r["cells"]:
                c["trials"] = 0
                c["mentions"] = 0
        out = fg.surface_leaders(m)
        self.assertEqual(out["distinct"], 0)
        self.assertIsNone(out["leaders"]["a"])


class TrimTest(unittest.TestCase):
    def test_trim_regional_keeps_only_allowed_models(self):
        raw = {
            "question": {"slug": "places-cafes--test", "text": "테스트 카페 추천", "categories": ["places-cafes"], "region_id": "r"},
            "week_start": "2026-12-20",
            "methodology_version": "7.2",
            "entities": [{"id": "e1", "slug": "e1", "name": "카페1"}, {"id": "e2", "slug": "e2", "name": "카페2"}],
            "cells_4w": {"cells": [
                {"entity_id": "e1", "model_id": "m1", "trials": 4, "mentions": 3, "mean_rank": 1.5},
                {"entity_id": "e1", "model_id": "old", "trials": 1, "mentions": 1, "mean_rank": 1},
                {"entity_id": "e2", "model_id": "m1", "trials": 4, "mentions": 0, "mean_rank": None},
            ]},
            "responses": [
                {"model_id": "m1", "status": "ok", "citations": [
                    {"domain": "a.com", "type": "portal"}, {"domain": "a.com", "type": "portal"}, {"domain": "b.com", "type": "portal"}]},
                {"model_id": "old", "status": "ok", "citations": [{"domain": "c.com", "type": "portal"}]},
            ],
        }
        out = fg.trim_regional(raw, ["m1"])
        self.assertEqual(out["entity_count"], 2)
        top = out["entities"][0]
        self.assertEqual(top["name"], "카페1")
        self.assertEqual(top["total"]["mentions"], 3)
        self.assertEqual(len(top["by_model"]), 1)
        # 한 응답이 같은 유형·도메인을 여러 번 인용해도 1회로 센다
        self.assertEqual(out["types"][0]["by_model"], {"m1": 1})
        self.assertEqual(out["domains"][0], {"domain": "a.com", "by_model": {"m1": 1}, "responses": 1})


if __name__ == "__main__":
    unittest.main()
