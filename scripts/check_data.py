#!/usr/bin/env python3
"""check_data.py — 정적 데이터와 저장소 상태를 검사한다.

CI(GitHub Actions)와 로컬에서 실행: python3 scripts/check_data.py
- data/manifest.json 과 data/categories/*.json 의 측정 주·구조 일치
- 지역 질문 파일 존재·형태
- 저장소 어디에도 GenRank API 키(grk_…)가 들어 있지 않은지
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
KEY_PATTERN = re.compile(r"grk_[A-Za-z0-9]{16,}")


def check_manifest(errors: list[str]) -> dict:
    path = DATA / "manifest.json"
    if not path.exists():
        errors.append("data/manifest.json 없음")
        return {}
    m = json.loads(path.read_text(encoding="utf-8"))
    for k in ("week_start", "week_label", "window", "surfaces", "categories", "attribution"):
        if k not in m:
            errors.append(f"manifest: '{k}' 없음")
    if m.get("attribution") != "출처: GenRank.com":
        errors.append("manifest: attribution이 '출처: GenRank.com'이 아님")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(m.get("week_start", ""))):
        errors.append(f"manifest: week_start 형식 오류 ({m.get('week_start')})")
    surfaces = m.get("surfaces", [])
    if len(surfaces) != 6:
        errors.append(f"manifest: AI 서비스가 6개가 아님 ({len(surfaces)})")
    wsum = sum(int(s.get("weight_pct") or 0) for s in surfaces)
    if wsum != 100:
        errors.append(f"manifest: 가중치 합이 100이 아님 ({wsum})")
    if not m.get("categories"):
        errors.append("manifest: categories 비어 있음")
    return m


def check_category(meta: dict, manifest: dict, errors: list[str]) -> None:
    path = DATA / meta["file"]
    if not path.exists():
        errors.append(f"{meta['key']}: {meta['file']} 없음")
        return
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("week_start") != manifest.get("week_start"):
        errors.append(f"{meta['key']}: 측정 주 불일치 ({doc.get('week_start')} != {manifest.get('week_start')})")
    if not doc.get("rankings", {}).get("rows"):
        errors.append(f"{meta['key']}: rankings 비어 있음")
    rows = doc.get("matrix", {}).get("rows", [])
    if len(rows) < 5:
        errors.append(f"{meta['key']}: matrix 행이 5개 미만 ({len(rows)})")
    surfaces = [s["model_id"] for s in doc.get("matrix", {}).get("surfaces", [])]
    if len(surfaces) != 6:
        errors.append(f"{meta['key']}: matrix surface가 6개가 아님 ({len(surfaces)})")
    mw = sum(int(s.get("weight") or 0) for s in doc.get("matrix", {}).get("surfaces", []))
    if mw != 100:
        errors.append(f"{meta['key']}: matrix 가중치 합이 100이 아님 ({mw})")
    for r in rows:
        mids = {c["model_id"] for c in r.get("cells", [])}
        if not set(surfaces) <= mids:
            errors.append(f"{meta['key']}: '{r.get('name')}' 행에 셀이 빠진 AI가 있음")
            break
        for c in r.get("cells", []):
            if c["mentions"] > c["trials"]:
                errors.append(f"{meta['key']}: '{r.get('name')}' mentions > trials")
                break
    cit = doc.get("citations", {})
    if cit.get("week_start"):
        if not cit.get("types"):
            errors.append(f"{meta['key']}: citations.types 없음")
        if not cit.get("domains"):
            errors.append(f"{meta['key']}: citations.domains 없음")
    if not doc.get("history", {}).get("weeks"):
        errors.append(f"{meta['key']}: history.weeks 없음")
    if not doc.get("history", {}).get("entities"):
        errors.append(f"{meta['key']}: history.entities 없음")


def check_regions(manifest: dict, errors: list[str]) -> None:
    for reg in manifest.get("regions", []):
        path = DATA / reg["file"]
        if not path.exists():
            errors.append(f"region {reg['slug']}: {reg['file']} 없음")
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        for leaf in reg.get("leaves", []):
            q = doc.get("leaves", {}).get(leaf["category_key"])
            if not q:
                errors.append(f"region {reg['slug']}: leaf {leaf['category_key']} 없음")
                continue
            if not q.get("question", {}).get("text"):
                errors.append(f"region {reg['slug']}/{leaf['category_key']}: 질문 텍스트 없음")
            if not q.get("entities"):
                errors.append(f"region {reg['slug']}/{leaf['category_key']}: entities 없음")
            if not q.get("answers"):
                errors.append(f"region {reg['slug']}/{leaf['category_key']}: answers 없음")


def check_no_secrets(errors: list[str]) -> int:
    scanned = 0
    skip_dirs = {".git", "node_modules", "__pycache__"}
    for path in ROOT.rglob("*"):
        if any(part in skip_dirs for part in path.parts):
            continue
        if not path.is_file():
            continue
        if path.stat().st_size > 8 * 1024 * 1024:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        scanned += 1
        if KEY_PATTERN.search(text):
            errors.append(f"API 키로 보이는 문자열(grk_…)이 파일에 들어 있음: {path.relative_to(ROOT)}")
    return scanned


def main() -> int:
    errors: list[str] = []
    manifest = check_manifest(errors)
    if manifest:
        for meta in manifest.get("categories", []):
            check_category(meta, manifest, errors)
        check_regions(manifest, errors)
    scanned = check_no_secrets(errors)
    if errors:
        print("검증 실패:")
        for e in errors[:30]:
            print("  -", e)
        return 1
    st = manifest.get("stats", {})
    print(
        f"검증 통과: 카테고리 {len(manifest.get('categories', []))}개 · 지역 질문 {st.get('regional_questions', 0)}개 · "
        f"측정 주 {manifest.get('week_start')} ({manifest.get('week_label')}) · 파일 {scanned}개 스캔, 키 노출 없음"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
