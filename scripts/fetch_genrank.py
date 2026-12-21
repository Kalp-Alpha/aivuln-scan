#!/usr/bin/env python3
"""
fetch_genrank.py — GenRank.com API v2 → AIVuln Scan 정적 데이터 수집기

하는 일
  1. GenRank.com API v2(https://www.genrank.com/api/v2)에서
     - 색인 기본 정보(/categories, /models, /runs, /sources, /regions)
     - 진단 대상 30개 카테고리의 순위(/rankings), 6개 AI별 언급(/matrix),
       인용 출처(/citations), 주간 추이(/history)
     - 8개 지역 × 지역 질문(/questions/{slug}/results) 결과
     를 가져와 화면이 바로 읽을 수 있는 크기로 다듬어 data/ 아래에 저장한다.
  2. data/manifest.json 에 측정 주, 가중치, 카테고리 요약, 지역 요약을 기록한다.

인증
  환경변수 GENRANK_API_KEY 를 읽는다. 키 값은 출력·기록·저장하지 않는다.
  (대회 규정: 저장소에 API 키를 올리지 않는다. GitHub Actions에서는 secret으로 주입)

한도
  응답 헤더의 X-RateLimit-Limit 를 보고 요청 간격을 스스로 조절하며,
  429/503 을 받으면 Retry-After 만큼 기다렸다가 다시 시도한다.
  (개발 트랙 키: 분당 30 · 하루 1,000 · 한 달 10,000. 일요일 KST에는 기본 한도)

사용 예
  GENRANK_API_KEY="..." python3 scripts/fetch_genrank.py
  python3 scripts/fetch_genrank.py --only-categories   # 카테고리만 다시 수집
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

API_BASE = "https://www.genrank.com/api/v2"
ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ATTRIBUTION = "출처: GenRank.com"
SOURCE_URL = "https://www.genrank.com"

# ---------------------------------------------------------------------------
# 수집 범위 설정
# ---------------------------------------------------------------------------

# 마케터·자영업자·창업자가 바로 진단해 볼 만한 30개 카테고리
TARGET_CATEGORIES: list[dict[str, str]] = [
    {"key": "services-restaurant-brands", "blurb": "외식 프랜차이즈 본사·가맹 마케터"},
    {"key": "places-cafes", "blurb": "카페·베이커리 사장님"},
    {"key": "places-study-cafes", "blurb": "스터디카페·독서실 운영자"},
    {"key": "places-workspaces", "blurb": "코워킹 스페이스 운영자"},
    {"key": "services-beauty-hair", "blurb": "미용실 원장님"},
    {"key": "services-health-dental", "blurb": "치과 원장님"},
    {"key": "services-fitness-gyms", "blurb": "헬스장·피트니스 운영자"},
    {"key": "services-food", "blurb": "배달·밀키트 브랜드 마케터"},
    {"key": "services-travel-booking", "blurb": "여행사·예약 플랫폼 마케터"},
    {"key": "services-financial-creditcards", "blurb": "카드사 브랜드 마케터"},
    {"key": "services-financial-banks", "blurb": "은행 디지털 마케터"},
    {"key": "services-financial-insurance", "blurb": "보험사 마케터"},
    {"key": "services-telecom-mobile", "blurb": "통신사 마케터"},
    {"key": "services-rental", "blurb": "가전 렌탈 마케터"},
    {"key": "software-ecommerce-platforms", "blurb": "이커머스 SaaS 마케터"},
    {"key": "software-ecommerce-shopping", "blurb": "쇼핑앱·오픈마켓 PM"},
    {"key": "software-ecommerce-sitebuilders", "blurb": "웹사이트 빌더 마케터"},
    {"key": "software-entertainment-live", "blurb": "라이브 스트리밍 플랫폼 마케터"},
    {"key": "software-entertainment-videostreaming", "blurb": "OTT 마케터"},
    {"key": "software-entertainment-musicstreaming", "blurb": "음악 스트리밍 앱 마케터"},
    {"key": "software-entertainment-webtoon", "blurb": "웹툰·웹소설 플랫폼 마케터"},
    {"key": "software-health-fitness", "blurb": "피트니스 앱 마케터"},
    {"key": "software-lifestyle-navigation", "blurb": "지도·내비 앱 마케터"},
    {"key": "software-marketing-ads", "blurb": "디지털 광고 플랫폼 마케터"},
    {"key": "software-hr-jobs", "blurb": "채용 플랫폼 마케터"},
    {"key": "products-beauty-skincare", "blurb": "스킨케어 브랜드 마케터"},
    {"key": "products-beauty-haircare", "blurb": "헤어케어 브랜드 마케터"},
    {"key": "products-electronics-computers", "blurb": "노트북·PC 브랜드 마케터"},
    {"key": "products-home-furniture", "blurb": "가구 브랜드 마케터"},
    {"key": "services-education-english", "blurb": "영어학원 운영자"},
]

# 지역 질문이 측정되는 잎 카테고리(위 카테고리 중 지역 데이터가 있는 것)
REGIONAL_LEAVES = [
    "places-cafes",
    "places-study-cafes",
    "services-beauty-hair",
    "services-health-dental",
    "services-fitness-gyms",
]

TARGET_REGIONS = [
    "seoul-gangnam",
    "seoul-seocho",
    "seoul-mapo",
    "seoul-yangcheon",
    "busan-haeundae",
    "daegu-suseong",
    "gg-suwon",
    "jeju",
]


# ---------------------------------------------------------------------------
# HTTP 클라이언트 (한도 준수 + 재시도)
# ---------------------------------------------------------------------------


class ApiError(RuntimeError):
    pass


class NotFound(ApiError):
    pass


class GenRankClient:
    def __init__(self, key: str, min_interval: float = 0.0) -> None:
        self._key = key
        self._min_interval = min_interval
        self._last_call = 0.0
        self._per_minute = 30
        self.calls = 0
        self.quota_day_left: int | None = None
        self.quota_month_left: int | None = None

    def _pace(self) -> None:
        # 분당 한도의 90% 이하로, 그리고 최소 간격 이상으로 호출한다.
        gap = max(self._min_interval, 60.0 / max(self._per_minute, 1) * 1.05 + 0.2)
        wait = gap - (time.monotonic() - self._last_call)
        if wait > 0:
            time.sleep(wait)

    def get(self, path: str, params: dict | None = None) -> dict:
        url = API_BASE + path
        if params:
            url += "?" + urllib.parse.urlencode(params)

        for attempt in range(1, 7):
            self._pace()
            req = urllib.request.Request(
                url,
                headers={
                    "Authorization": "Bearer " + self._key,
                    "Accept": "application/json",
                    "User-Agent": "AIVulnScan-data-fetch/1.0 (https://github.com/Kalp-Alpha/aivuln-scan)",
                },
            )
            self._last_call = time.monotonic()
            self.calls += 1
            try:
                with urllib.request.urlopen(req, timeout=90) as res:
                    self._read_headers(res.headers)
                    return json.loads(res.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                status = exc.code
                body = exc.read().decode("utf-8", "replace")
                if status == 404:
                    raise NotFound(f"404 {path}") from None
                if status == 401:
                    raise ApiError("401 UNAUTHORIZED — GENRANK_API_KEY가 유효하지 않거나 중지된 키입니다.") from None
                if status == 400:
                    raise ApiError(f"400 {path}: {body[:200]}") from None
                if status in (429, 503, 502, 500):
                    retry = self._retry_after(exc.headers, body)
                    if attempt == 6:
                        raise ApiError(f"{status} {path}: {body[:200]}") from None
                    print(f"  · {status} {path} — {retry:.0f}초 기다린 뒤 재시도 ({attempt}/5)", file=sys.stderr)
                    time.sleep(retry)
                    continue
                raise ApiError(f"{status} {path}: {body[:200]}") from None
            except (urllib.error.URLError, TimeoutError) as exc:
                if attempt == 6:
                    raise ApiError(f"network error {path}: {exc}") from None
                time.sleep(3 * attempt)
        raise ApiError(f"failed {path}")

    def _read_headers(self, headers) -> None:
        try:
            self._per_minute = int(headers.get("X-RateLimit-Limit", self._per_minute))
        except (TypeError, ValueError):
            pass
        for attr, name in (("quota_day_left", "X-Quota-Remaining"), ("quota_month_left", "X-Quota-Month-Remaining")):
            raw = headers.get(name)
            if raw is not None:
                try:
                    setattr(self, attr, int(raw))
                except ValueError:
                    pass

    @staticmethod
    def _retry_after(headers, body: str) -> float:
        # 본문에 retry_after_seconds가 있으면 그 값을, 없으면 Retry-After 헤더를 쓴다.
        try:
            data = json.loads(body)
            if isinstance(data.get("retry_after_seconds"), (int, float)):
                return float(data["retry_after_seconds"]) + 1.0
        except Exception:
            pass
        raw = headers.get("Retry-After") if headers else None
        try:
            return float(raw) + 1.0 if raw else 5.0
        except ValueError:
            return 5.0


# ---------------------------------------------------------------------------
# 응답 다듬기 — 화면에 필요한 필드만 남긴다
# ---------------------------------------------------------------------------


def trim_category_tree(raw: dict) -> list[dict]:
    """전체 카테고리 목록(622개)을 가볍게 정리한다. (부모 경로 표시용으로 전체를 유지)"""
    out = []
    for c in raw.get("categories", []):
        out.append(
            {
                "key": c["key"],
                "name_ko": c["name_ko"],
                "name_en": c.get("name_en"),
                "level": c["level"],
                "parent_key": c.get("parent_key"),
                "questions": c.get("questions", 0),
                "brands": c.get("brands", 0),
                "leaders": [l["name"] for l in (c.get("leaders") or [])[:3]],
            }
        )
    return out


def trim_rankings(raw: dict, limit: int = 100) -> dict:
    rows = []
    for r in raw.get("rankings", [])[:limit]:
        rows.append(
            {
                "id": r["id"],
                "slug": r["slug"],
                "name": r["name"],
                "rank": r["rank"],
                "score": r.get("score"),
                "previous_rank": r.get("previous_rank"),
            }
        )
    cat = raw.get("category", {})
    return {
        "category": {
            "key": cat.get("key"),
            "name_ko": cat.get("name_ko"),
            "name_en": cat.get("name_en"),
            "level": cat.get("level"),
        },
        "week_start": raw.get("week_start"),
        "previous_week": raw.get("previous_week"),
        "methodology_version": raw.get("methodology_version"),
        "total": raw.get("total"),
        "rows": rows,
    }


def trim_matrix(raw: dict, limit: int = 50) -> dict:
    surfaces = [
        {
            "model_id": s["model_id"],
            "name": s["name"],
            "role": s.get("role"),
            "weight": s.get("weight"),
        }
        for s in raw.get("surfaces", [])
    ]
    rows = []
    for r in raw.get("rows", [])[:limit]:
        cells = [
            {"model_id": c["model_id"], "trials": c["trials"], "mentions": c["mentions"]}
            for c in r.get("cells", [])
        ]
        rows.append(
            {
                "id": r["id"],
                "slug": r["slug"],
                "name": r["name"],
                "rank": r.get("rank"),
                "pinned": r.get("pinned", False),
                "cells": cells,
                "total": r.get("total", {"trials": sum(c["trials"] for c in cells), "mentions": sum(c["mentions"] for c in cells)}),
            }
        )
    return {
        "window": raw.get("window", {}),
        "surfaces": surfaces,
        "rows": rows,
    }


def trim_citations(raw: dict, max_domains: int = 30) -> dict:
    answers = [
        {
            "model_id": a["model_id"],
            "asked": a.get("asked"),
            "answers": a.get("answers"),
            "cited_answers": a.get("cited_answers"),
        }
        for a in raw.get("answers", [])
    ]
    types = []
    for t in raw.get("types", []):
        types.append(
            {
                "type": t["type"],
                "by_model": [
                    {"model_id": m["model_id"], "responses": m.get("responses", 0)}
                    for m in t.get("by_model", [])
                ],
            }
        )
    domains = []
    for d in raw.get("domains", [])[:max_domains]:
        domains.append(
            {
                "domain": d["domain"],
                "type": d.get("type"),
                "responses": d.get("responses"),
                "questions": d.get("questions"),
                "models": d.get("models"),
                "by_model": [
                    {"model_id": m["model_id"], "responses": m.get("responses", 0)}
                    for m in d.get("by_model", [])
                ],
                "urls": [
                    {"url": u.get("url"), "title": u.get("title"), "responses": u.get("responses")}
                    for u in (d.get("urls") or [])[:3]
                ],
            }
        )
    return {
        "week_start": raw.get("week_start"),
        "weeks": (raw.get("weeks") or [])[:12],
        "answers": answers,
        "types": types,
        "domains": domains,
    }


def trim_history(raw: dict) -> dict:
    return {
        "weeks": raw.get("weeks", []),
        "entities": [
            {"id": e["id"], "slug": e["slug"], "name": e["name"], "current_rank": e.get("current_rank")}
            for e in raw.get("entities", [])
        ],
        "points": [
            {
                "week_start": p["week_start"],
                "entity_id": p["entity_id"],
                "rank": p.get("rank"),
                "score": p.get("score"),
            }
            for p in raw.get("points", [])
        ],
    }


def trim_models(raw: dict) -> dict:
    models = [
        {
            "model_id": m["model_id"],
            "name": m["name"],
            "provider": m.get("provider"),
            "weight": m.get("weight"),
            "web_search": m.get("web_search"),
            "collection": m.get("collection"),
            "effective_from": m.get("effective_from"),
        }
        for m in raw.get("models", [])
    ]
    return {
        "models": models,
        "retired": [
            {"model_id": r["model_id"], "name": r["name"], "retired_at": r.get("retired_at")}
            for r in raw.get("retired", [])[:8]
        ],
    }


def trim_runs(raw: dict) -> list[dict]:
    return [
        {
            "week_start": r.get("week_start"),
            "scope": r.get("scope"),
            "status": r.get("status"),
            "questions_total": r.get("questions_total"),
            "completed_at": r.get("completed_at"),
        }
        for r in raw.get("runs", [])
    ]


def trim_sources(raw: dict, model_ids: list[str]) -> dict:
    """전체 지수(/sources)의 인용 출처 유형 분포 요약."""
    answers = {
        s["model_id"]: {"asked": s.get("asked"), "answers": s.get("answers"), "cited_answers": s.get("cited_answers")}
        for s in raw.get("surfaces", [])
        if s["model_id"] in model_ids
    }
    types = []
    for t in raw.get("types", []):
        by = {m["model_id"]: m.get("responses", 0) for m in t.get("by_model", []) if m["model_id"] in model_ids}
        types.append({"type": t["type"], "by_model": by})
    return {"week_start": raw.get("week_start"), "answers": answers, "types": types}


def trim_regional(raw: dict, allowed_models: list[str], max_entities: int = 120) -> dict:
    """지역 질문 하나(/questions/{slug}/results)를 다이어트한다."""
    q = raw.get("question", {})
    entities = {e["id"]: e for e in raw.get("entities", [])}

    # cells_4w: (entity, model) → [trials, mentions, mean_rank]
    acc: dict[str, dict[str, dict]] = {}
    for c in (raw.get("cells_4w") or {}).get("cells", []):
        mid = c.get("model_id")
        if mid not in allowed_models:
            continue
        eid = c.get("entity_id")
        if eid not in entities:
            continue
        slot = acc.setdefault(eid, {}).setdefault(mid, {"trials": 0, "mentions": 0, "mean_rank": None})
        slot["trials"] += c.get("trials") or 0
        slot["mentions"] += c.get("mentions") or 0
        if c.get("mean_rank") is not None:
            slot["mean_rank"] = c.get("mean_rank")

    rows = []
    for eid, per in acc.items():
        by_model = []
        total_trials = 0
        total_mentions = 0
        for mid in allowed_models:
            v = per.get(mid, {"trials": 0, "mentions": 0, "mean_rank": None})
            by_model.append(
                {
                    "model_id": mid,
                    "trials": v["trials"],
                    "mentions": v["mentions"],
                    "mean_rank": round(v["mean_rank"], 1) if v["mean_rank"] is not None else None,
                }
            )
            total_trials += v["trials"]
            total_mentions += v["mentions"]
        e = entities[eid]
        rows.append(
            {
                "id": eid,
                "slug": e.get("slug"),
                "name": e.get("name"),
                "total": {"trials": total_trials, "mentions": total_mentions},
                "by_model": by_model,
            }
        )
    rows.sort(key=lambda r: (-r["total"]["mentions"], r["name"] or ""))

    # 응답 6건의 인용을 집계한다. (유형·도메인 모두 응답당 1회로 센다)
    answers = []
    type_counter: Counter[tuple[str, str]] = Counter()
    domain_counter: Counter[tuple[str, str]] = Counter()
    status_counter: Counter[str] = Counter()
    for resp in raw.get("responses", []):
        mid = resp.get("model_id")
        if mid not in allowed_models:
            continue
        status_counter[resp.get("status") or "ok"] += 1
        cits = resp.get("citations") or []
        seen_types, seen_domains = set(), set()
        for c in cits:
            t = c.get("type") or "other"
            if t not in seen_types:
                type_counter[(mid, t)] += 1
                seen_types.add(t)
            d = c.get("domain")
            if d and d not in seen_domains:
                domain_counter[(mid, d)] += 1
                seen_domains.add(d)
        answers.append({"model_id": mid, "status": resp.get("status"), "citations": len(cits)})

    types = []
    for t in sorted({t for _, t in type_counter}):
        by = {mid: type_counter.get((mid, t), 0) for mid in allowed_models}
        types.append({"type": t, "by_model": by})
    types.sort(key=lambda x: -sum(x["by_model"].values()))

    domains = []
    for d in sorted({d for _, d in domain_counter}):
        by = {mid: domain_counter.get((mid, d), 0) for mid in allowed_models}
        domains.append({"domain": d, "by_model": by, "responses": sum(by.values())})
    domains.sort(key=lambda x: -x["responses"])

    return {
        "question": {
            "slug": q.get("slug"),
            "text": q.get("text"),
            "category_key": (q.get("categories") or [None])[0],
            "region_id": q.get("region_id"),
        },
        "week_start": raw.get("week_start"),
        "methodology_version": raw.get("methodology_version"),
        "entity_count": len(rows),
        "entities": rows[:max_entities],
        "answers": answers,
        "status_counts": dict(status_counter),
        "types": types,
        "domains": domains[:20],
    }


# ---------------------------------------------------------------------------
# 계산 도우미
# ---------------------------------------------------------------------------


def week_label(week_start: str) -> str:
    """GenRank 주(일요일 시작) 표기: 2026-12-20 → '2026-52 주' (사이트 표기와 동일 규칙)."""
    d = date.fromisoformat(week_start)
    jan1 = date(d.year, 1, 1)
    # 1월 1일이 속한 일요일 시작 주를 1주로 센다.
    first_sunday = jan1 - timedelta(days=(jan1.weekday() + 1) % 7)
    n = (d - first_sunday).days // 7 + 1
    return f"{d.year}-{n:02d} 주"


def surface_leaders(matrix: dict) -> dict:
    """6개 AI별로 이번 4주 창에서 가장 많이 언급된 브랜드를 찾는다."""
    surfaces = matrix["surfaces"]
    rows = matrix["rows"]
    per: dict[str, dict | None] = {}
    for s in surfaces:
        mid = s["model_id"]
        best_key = None
        best_row = None
        for r in rows:
            cell = next((c for c in r["cells"] if c["model_id"] == mid), None)
            if not cell or not cell.get("trials"):
                continue
            rate = cell["mentions"] / cell["trials"]
            rank = r.get("rank") if r.get("rank") is not None else 999
            key = (rate, cell["mentions"], -rank)
            if best_key is None or key > best_key:
                best_key, best_row = key, r
        if best_row and best_key and best_key[0] > 0:
            per[mid] = {"slug": best_row["slug"], "name": best_row["name"], "rate": round(best_key[0], 4)}
        else:
            per[mid] = None
    leaders = [v["slug"] for v in per.values() if v]
    top1 = next((r["slug"] for r in rows if r.get("rank") == 1), None)
    return {
        "leaders": per,
        "distinct": len(set(leaders)),
        "agree_with_top1": sum(1 for v in per.values() if v and v["slug"] == top1),
    }


def category_path(tree: dict[str, dict], key: str) -> list[str]:
    """루트 → 부모 순서의 카테고리 이름 목록."""
    names = []
    cur = tree.get(key)
    guard = 0
    while cur and cur.get("parent_key") and guard < 10:
        parent = tree.get(cur["parent_key"])
        if not parent:
            break
        names.append(parent["name_ko"])
        cur = parent
        guard += 1
    return list(reversed(names))


def write_json(path: Path, obj) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")
    return len(text.encode("utf-8"))


# ---------------------------------------------------------------------------
# 메인
# ---------------------------------------------------------------------------


def main() -> int:
    parser = argparse.ArgumentParser(description="GenRank API v2 → AIVuln Scan 정적 데이터")
    parser.add_argument("--out", default=str(DATA_DIR), help="출력 폴더 (기본: data/)")
    parser.add_argument("--only-categories", nargs="*", metavar="KEY", help="이 카테고리들만 다시 수집")
    parser.add_argument("--skip-regional", action="store_true", help="지역 질문은 건너뜀")
    parser.add_argument("--skip-categories", action="store_true", help="카테고리는 건너뜀")
    parser.add_argument("--min-interval", type=float, default=0.0, help="요청 사이 최소 간격(초)")
    args = parser.parse_args()

    key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not key:
        print(
            "GENRANK_API_KEY 환경변수가 비어 있습니다. 금고/CI secret으로 키를 주입한 뒤 다시 실행하세요.",
            file=sys.stderr,
        )
        return 2

    out_dir = Path(args.out).resolve()
    (out_dir / "categories").mkdir(parents=True, exist_ok=True)
    (out_dir / "regions").mkdir(parents=True, exist_ok=True)

    client = GenRankClient(key, min_interval=args.min_interval)
    warnings: list[str] = []
    started = datetime.now(timezone.utc)

    # 1) 색인 기본 ----------------------------------------------------------
    print("· /categories, /models, /runs, /sources, /regions 수집")
    categories_raw = client.get("/categories", {"language": "ko", "limit": 1000})
    models_raw = client.get("/models", {"language": "ko"})
    runs_raw = client.get("/runs", {"language": "ko", "weeks": 4})
    sources_raw = client.get("/sources", {"language": "ko", "scope": "national", "limit": 10})
    regions_raw = client.get("/regions", {"language": "ko"})

    tree_list = trim_category_tree(categories_raw)
    tree_by_key = {c["key"]: c for c in tree_list}

    models = trim_models(models_raw)
    surfaces = [
        {
            "model_id": m["model_id"],
            "name": m["name"],
            "provider": m.get("provider"),
            "weight": m.get("weight"),
            "weight_pct": round((m.get("weight") or 0) * 100),
        }
        for m in models["models"]
    ]
    model_ids = [s["model_id"] for s in surfaces]

    runs = trim_runs(runs_raw)
    sources = trim_sources(sources_raw, model_ids)

    # 측정 주: 최신 국가 순위 응답의 week_start를 기준으로 한다.
    week_start = None
    previous_week = None
    methodology_version = None

    # 2) 카테고리별 데이터 --------------------------------------------------
    manifest_categories: list[dict] = []
    only = set(args.only_categories) if args.only_categories else None
    old_manifest = None
    manifest_path = out_dir / "manifest.json"
    if manifest_path.exists():
        try:
            old_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            old_manifest = None
    old_by_key = {c["key"]: c for c in (old_manifest or {}).get("categories", [])}

    if not args.skip_categories:
        print(f"· 카테고리 {len(TARGET_CATEGORIES)}개 수집 (rankings·matrix·citations·history)")
        for i, item in enumerate(TARGET_CATEGORIES, 1):
            ckey = item["key"]
            target = out_dir / "categories" / f"{ckey}.json"
            if only is not None and ckey not in only:
                # 이전에 수집한 파일과 요약은 그대로 둔다.
                continue
            if ckey not in tree_by_key:
                warnings.append(f"카테고리 트리에 없음: {ckey}")
                continue
            try:
                rankings_raw = client.get(f"/categories/{ckey}/rankings", {"language": "ko", "limit": 100})
                matrix_raw = client.get(f"/categories/{ckey}/matrix", {"language": "ko", "limit": 50})
                citations_raw = client.get(f"/categories/{ckey}/citations", {"language": "ko", "limit": 30, "urls": 3})
                history_raw = client.get(f"/categories/{ckey}/history", {"language": "ko", "weeks": 12, "top": 50})
            except NotFound as exc:
                warnings.append(f"{ckey}: {exc}")
                continue

            rankings = trim_rankings(rankings_raw)
            matrix = trim_matrix(matrix_raw)
            citations = trim_citations(citations_raw)
            history = trim_history(history_raw)

            cat_doc = {
                "key": ckey,
                "name_ko": tree_by_key[ckey]["name_ko"],
                "name_en": tree_by_key[ckey].get("name_en"),
                "level": tree_by_key[ckey]["level"],
                "parent_key": tree_by_key[ckey].get("parent_key"),
                "path": category_path(tree_by_key, ckey),
                "week_start": rankings["week_start"],
                "previous_week": rankings["previous_week"],
                "methodology_version": rankings["methodology_version"],
                "rankings": rankings,
                "matrix": matrix,
                "citations": citations,
                "history": history,
            }
            size = write_json(target, cat_doc)
            print(f"  [{i:02d}/{len(TARGET_CATEGORIES)}] {ckey} — {size/1024:.0f}KB, 순위 {len(rankings['rows'])}/{rankings['total']}, 매트릭스 {len(matrix['rows'])}행")

            if week_start is None and rankings.get("week_start"):
                week_start = rankings["week_start"]
                previous_week = rankings.get("previous_week")
                methodology_version = rankings.get("methodology_version")

            leaders = surface_leaders(matrix)
            top3 = [
                {"name": r["name"], "slug": r["slug"], "rank": r["rank"]}
                for r in rankings["rows"][:3]
            ]
            manifest_categories.append(
                {
                    "key": ckey,
                    "name_ko": tree_by_key[ckey]["name_ko"],
                    "name_en": tree_by_key[ckey].get("name_en"),
                    "level": tree_by_key[ckey]["level"],
                    "parent_key": tree_by_key[ckey].get("parent_key"),
                    "path": category_path(tree_by_key, ckey),
                    "blurb": item["blurb"],
                    "brands": tree_by_key[ckey].get("brands", 0),
                    "questions": tree_by_key[ckey].get("questions", 0),
                    "rankings_total": rankings["total"],
                    "matrix_rows": len(matrix["rows"]),
                    "window": matrix.get("window", {}),
                    "history_weeks": len(history.get("weeks", [])),
                    "top3": top3,
                    "leaders": leaders["leaders"],
                    "agreement": {
                        "distinct": leaders["distinct"],
                        "agree_with_top1": leaders["agree_with_top1"],
                    },
                    "regional": ckey in REGIONAL_LEAVES,
                    "file": f"categories/{ckey}.json",
                }
            )

    # 이어서 수집하지 않은 카테고리 요약은 이전 매니페스트에서 가져온다.
    have = {c["key"]: c for c in manifest_categories}
    if only is not None or args.skip_categories:
        for ckey, old in old_by_key.items():
            if ckey not in have and (out_dir / "categories" / f"{ckey}.json").exists():
                have[ckey] = old
    ordered_categories = [have[x["key"]] for x in TARGET_CATEGORIES if x["key"] in have]

    # 3) 지역 질문 ----------------------------------------------------------
    manifest_regions: list[dict] = []
    regional_questions = 0
    old_regions: dict[str, dict] = {}
    if (out_dir / "manifest.json").exists():
        try:
            old_regions = {r["slug"]: r for r in json.loads((out_dir / "manifest.json").read_text(encoding="utf-8")).get("regions", [])}
        except Exception:
            old_regions = {}

    region_by_slug = {r["slug"]: r for r in regions_raw.get("regions", [])}
    region_by_id = {r["id"]: r for r in regions_raw.get("regions", [])}

    if not args.skip_regional:
        print(f"· 지역 질문 수집 ({len(TARGET_REGIONS)}개 지역)")
        for rslug in TARGET_REGIONS:
            reg = region_by_slug.get(rslug)
            if not reg:
                warnings.append(f"지역 없음: {rslug}")
                continue
            leaves_available = {l["key"]: l for l in reg.get("leaves", [])}
            leaves_out = []
            region_doc = {
                "slug": reg["slug"],
                "name_ko": reg["name_ko"],
                "name_en": reg.get("name_en"),
                "level": reg.get("level"),
                "parent_name": (region_by_id.get(reg.get("parent_id")) or {}).get("name_ko"),
                "leaves": {},
            }
            for leaf in REGIONAL_LEAVES:
                if leaf not in leaves_available:
                    continue
                qslug = f"{leaf}--{reg['slug']}"
                try:
                    raw = client.get(f"/questions/{qslug}/results", {"language": "ko"})
                except NotFound:
                    warnings.append(f"지역 질문 없음: {qslug}")
                    continue
                slim = trim_regional(raw, model_ids)
                regional_questions += 1
                region_doc["leaves"][leaf] = slim
                top = slim["entities"][0] if slim["entities"] else None
                leaves_out.append(
                    {
                        "category_key": leaf,
                        "name_ko": tree_by_key.get(leaf, {}).get("name_ko", leaf),
                        "question": slim["question"]["text"],
                        "question_slug": qslug,
                        "entities": slim["entity_count"],
                        "top_entity": top["name"] if top else None,
                        "top_mentions": top["total"]["mentions"] if top else 0,
                    }
                )
            if not leaves_out:
                continue
            size = write_json(out_dir / "regions" / f"{rslug}.json", region_doc)
            print(f"  · {rslug} ({reg['name_ko']}) — {len(leaves_out)}개 업종, {size/1024:.0f}KB")
            manifest_regions.append(
                {
                    "slug": reg["slug"],
                    "name_ko": reg["name_ko"],
                    "level": reg.get("level"),
                    "parent_name": (region_by_id.get(reg.get("parent_id")) or {}).get("name_ko"),
                    "file": f"regions/{rslug}.json",
                    "leaves": leaves_out,
                }
            )
    else:
        manifest_regions = list(old_regions.values())

    # 4) 매니페스트 ---------------------------------------------------------
    if week_start is None:
        # 카테고리를 건너뛴 경우 이전 매니페스트 값 유지
        week_start = (old_manifest or {}).get("week_start")
        previous_week = (old_manifest or {}).get("previous_week")
        methodology_version = (old_manifest or {}).get("methodology_version")

    ranked_total = sum(c.get("rankings_total") or 0 for c in ordered_categories)
    window = next((c.get("window") for c in ordered_categories if c.get("window")), {}) or {}

    manifest = {
        "attribution": ATTRIBUTION,
        "source_url": SOURCE_URL,
        "api_version": "v2",
        "api_docs": "https://www.genrank.com/api/v2/docs.md",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "methodology_version": methodology_version,
        "week_start": week_start,
        "week_label": week_label(week_start) if week_start else None,
        "previous_week": previous_week,
        "window": window,
        "surfaces": surfaces,
        "retired_surfaces": models.get("retired", []),
        "runs": [r for r in runs if r.get("scope") == "national"][:2],
        "stats": {
            "categories": len(ordered_categories),
            "categories_in_index": categories_raw.get("total"),
            "rankings_total": ranked_total,
            "matrix_rows": sum(c.get("matrix_rows") or 0 for c in ordered_categories),
            "history_weeks": max([c.get("history_weeks") or 0 for c in ordered_categories] or [0]),
            "regional_questions": regional_questions or (old_manifest or {}).get("stats", {}).get("regional_questions", 0),
            "regions": len(manifest_regions),
            "api_calls_this_run": client.calls,
            "quota_day_left": client.quota_day_left,
            "quota_month_left": client.quota_month_left,
            "run_seconds": round((datetime.now(timezone.utc) - started).total_seconds(), 1),
        },
        "categories": ordered_categories,
        "regions": manifest_regions,
        "warnings": warnings[:40],
    }
    write_json(manifest_path, manifest)
    write_json(out_dir / "categories-tree.json", {"total": categories_raw.get("total"), "categories": tree_list})
    write_json(out_dir / "sources.json", sources)

    print(
        f"완료: 카테고리 {len(ordered_categories)}개 · 지역 질문 {manifest['stats']['regional_questions']}개 · "
        f"API 호출 {client.calls}회 · 남은 한도 오늘 {client.quota_day_left} / 이번 달 {client.quota_month_left}"
    )
    if warnings:
        print(f"주의 {len(warnings)}건: " + "; ".join(warnings[:8]), file=sys.stderr)

    # 5) 간단 자체 검증 ------------------------------------------------------
    problems = []
    if not manifest.get("week_start"):
        problems.append("week_start 없음")
    for c in ordered_categories:
        path = out_dir / c["file"]
        if not path.exists():
            problems.append(f"{c['key']}: 파일 없음")
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        if doc.get("week_start") != manifest.get("week_start"):
            problems.append(f"{c['key']}: 측정 주 불일치({doc.get('week_start')} != {manifest.get('week_start')})")
        if len(doc.get("matrix", {}).get("rows", [])) < 5:
            problems.append(f"{c['key']}: matrix 행이 너무 적음")
    if problems:
        print("검증 실패: " + "; ".join(problems), file=sys.stderr)
        return 1
    print("검증 통과: 모든 카테고리의 측정 주 일치, 매트릭스 행 5개 이상")
    return 0


if __name__ == "__main__":
    sys.exit(main())
