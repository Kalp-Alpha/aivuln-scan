// engine.js — AIVuln Scan 진단 엔진 (순수 계산만 한다)
//
// 입력: GenRank API v2 응답을 다듬어 둔 data/categories/{key}.json, data/manifest.json
// 출력: 종합점수·등급·취약점(findings)·채널별 노출·인용 출처 처방
//
// 점수식
//   언급률 r(s) = mentions(s) / trials(s)            (GenRank /matrix, 최근 4주)
//   벤치마크 b(s) = 상위 3개 브랜드의 최대 r(s)      (0이면 전체 브랜드 최대)
//   달성도 cov(s) = min(1, r(s) / b(s))
//   종합점수 = Σ weight(s) × cov(s)   (가중치 합 = 100)
//   잃은 점수 lost(s) = weight(s) × (1 − cov(s))

import { gradeOf } from "./labels.js";

export function cellOf(row, modelId) {
  return (row?.cells || []).find((c) => c.model_id === modelId) || null;
}

export function mentionRate(row, modelId) {
  const cell = cellOf(row, modelId);
  if (!cell || !cell.trials) return 0;
  return cell.mentions / cell.trials;
}

export function fmtPct(ratio, digits = 1) {
  if (ratio == null || Number.isNaN(ratio)) return "–";
  const v = Math.round(ratio * 100 * 10 ** digits) / 10 ** digits;
  return `${v.toFixed(digits).replace(/\.0+$/, "")}%`;
}

export function fmtNum(n) {
  if (n == null) return "–";
  return Number(n).toLocaleString("ko-KR");
}

/** 상위 3개 브랜드 기준 벤치마크 (AI별 최대 언급률) */
export function buildBenchmark(catDoc, surfaces) {
  const list = Array.isArray(surfaces) ? surfaces : surfaces?.surfaces || [];
  const rows = catDoc.matrix.rows;
  const ranked = rows.filter((r) => r.rank != null).sort((a, b) => a.rank - b.rank);
  const top3 = ranked.slice(0, 3);
  const bench = {};
  for (const s of list) {
    let best = 0;
    for (const r of top3) best = Math.max(best, mentionRate(r, s.model_id));
    if (best === 0) {
      for (const r of rows) best = Math.max(best, mentionRate(r, s.model_id));
    }
    bench[s.model_id] = best;
  }
  return bench;
}

function severityOf(lost) {
  if (lost >= 15) return "critical";
  if (lost >= 8) return "high";
  if (lost >= 3) return "medium";
  return "low";
}

/**
 * 한 브랜드를 진단한다.
 * @returns {null | object} 브랜드가 이 카테고리 매트릭스(상위 50위)에 없으면 null
 */
export function diagnose(catDoc, manifest, brandSlug) {
  const rows = catDoc.matrix.rows;
  const brand = rows.find((r) => r.slug === brandSlug);
  if (!brand) return null;

  const surfaces = manifest.surfaces;
  const bench = buildBenchmark(catDoc, surfaces);
  const ranking = (catDoc.rankings.rows || []).find((r) => r.slug === brandSlug) || null;

  const per = surfaces.map((s) => {
    const cell = cellOf(brand, s.model_id);
    const trials = cell?.trials ?? 0;
    const mentions = cell?.mentions ?? 0;
    const rate = trials > 0 ? mentions / trials : 0;
    const benchmark = bench[s.model_id] || 0;
    let coverage;
    if (benchmark > 0) coverage = Math.min(1, rate / benchmark);
    else coverage = rate > 0 ? 1 : 0;
    const weight = Number(s.weight_pct ?? Math.round((s.weight || 0) * 100));
    const lost = weight * (1 - coverage);

    // 이 AI 채널 안에서의 순위 (동률은 같은 순위로)
    let ahead = 0;
    for (const r of rows) {
      if (mentionRate(r, s.model_id) > rate + 1e-12) ahead += 1;
    }
    const surfaceRank = ahead + 1;
    const rivalsAtOrAbove = ahead;

    return {
      model_id: s.model_id,
      name: s.name,
      koName: null, // app.js에서 surfaceKo로 채운다
      weight,
      trials,
      mentions,
      rate,
      benchmark,
      gap: Math.max(0, benchmark - rate),
      coverage,
      lost,
      surfaceRank,
      rivalsAtOrAbove,
      status: mentions === 0 ? "none" : coverage < 0.5 ? "critical" : coverage < 0.85 ? "weak" : "ok",
    };
  });

  const score = Math.max(0, Math.min(100, 100 - per.reduce((sum, x) => sum + x.lost, 0)));
  const grade = gradeOf(score);

  const findings = per
    .filter((x) => x.lost >= 0.5)
    .sort((a, b) => b.lost - a.lost)
    .map((x, i) => ({
      code: `VULN-${String(i + 1).padStart(2, "0")}`,
      ...x,
      severity: severityOf(x.lost),
    }));

  const hit = per.filter((x) => x.mentions > 0).length;
  const weighted = per.reduce((sum, x) => sum + x.weight * x.rate, 0);
  let concentration = null;
  if (weighted > 0) {
    const top = [...per].sort((a, b) => b.weight * b.rate - a.weight * a.rate)[0];
    concentration = {
      model_id: top.model_id,
      name: top.name,
      share: (top.weight * top.rate) / weighted,
    };
  }

  const blindSpot = findings[0] || null;
  const strongest = [...per].sort((a, b) => b.coverage - a.coverage)[0] || null;

  const rankDelta = ranking && ranking.previous_rank != null ? ranking.previous_rank - ranking.rank : null;

  return {
    category: {
      key: catDoc.key,
      name_ko: catDoc.name_ko,
      name_en: catDoc.name_en,
      path: catDoc.path || [],
    },
    brand: {
      id: brand.id,
      slug: brand.slug,
      name: brand.name,
      rank: ranking?.rank ?? brand.rank,
      score: ranking?.score ?? null,
      previous_rank: ranking?.previous_rank ?? null,
      rankDelta,
      totalMentions: brand.total?.mentions ?? per.reduce((s, x) => s + x.mentions, 0),
      totalTrials: brand.total?.trials ?? per.reduce((s, x) => s + x.trials, 0),
    },
    totalBrands: catDoc.rankings.total,
    totalQuestions: manifest.categories.find((c) => c.key === catDoc.key)?.questions ?? null,
    weekStart: catDoc.week_start,
    weekLabel: manifest.week_label,
    previousWeek: catDoc.previous_week,
    window: catDoc.matrix.window,
    methodologyVersion: catDoc.methodology_version,
    score: Math.round(score * 10) / 10,
    grade,
    coverage: { hit, total: per.length },
    surfaces: per,
    findings,
    blindSpot,
    strongest,
    concentration,
    reportId: `AIV-${String(catDoc.week_start || "").replaceAll("-", "").slice(2, 8)}-${String(brand.rank ?? 0).padStart(3, "0")}`,
  };
}

/** 카테고리 인용 출처(citations)를 AI 채널별로 정리한다 */
export function citationProfile(catDoc, manifest) {
  const c = catDoc.citations || {};
  const ansByModel = {};
  for (const a of c.answers || []) ansByModel[a.model_id] = a;
  const perModel = {};
  for (const s of manifest.surfaces) {
    const mid = s.model_id;
    const a = ansByModel[mid] || { asked: 0, answers: 0, cited_answers: 0 };
    const answers = a.answers || 0;
    const types = (c.types || [])
      .map((t) => {
        const responses = (t.by_model || []).find((b) => b.model_id === mid)?.responses || 0;
        return { type: t.type, responses, share: answers ? responses / answers : 0 };
      })
      .filter((x) => x.responses > 0)
      .sort((x, y) => y.responses - x.responses);
    const domains = (c.domains || [])
      .map((d) => {
        const responses = (d.by_model || []).find((b) => b.model_id === mid)?.responses || 0;
        return { domain: d.domain, type: d.type, responses, urls: d.urls || [] };
      })
      .filter((x) => x.responses > 0)
      .sort((x, y) => y.responses - x.responses);
    perModel[mid] = {
      asked: a.asked || 0,
      answers,
      cited_answers: a.cited_answers || 0,
      types,
      domains,
    };
  }
  return { week_start: c.week_start, weeks: c.weeks || [], perModel };
}

/**
 * 취약 채널의 인용 출처 편향으로 처방 우선순위를 만든다.
 * priority(type) = Σ_취약채널 (잃은 점수 × 그 채널의 해당 유형 인용 비중)
 */
export function buildPrescription(diag, profile) {
  const perFinding = {};
  const agg = new Map();
  for (const f of diag.findings) {
    const p = profile.perModel[f.model_id];
    if (!p) {
      perFinding[f.model_id] = null;
      continue;
    }
    perFinding[f.model_id] = p;
    for (const t of p.types) {
      const cur = agg.get(t.type) || { type: t.type, priority: 0, models: [] };
      cur.priority += f.lost * t.share;
      cur.models.push({
        model_id: f.model_id,
        name: f.koName || f.name,
        share: t.share,
        responses: t.responses,
        answers: p.answers,
        lost: f.lost,
        weight: f.weight,
      });
      agg.set(t.type, cur);
    }
  }
  const priorities = [...agg.values()]
    .map((x) => ({ ...x, models: x.models.sort((a, b) => b.lost * b.share - a.lost * a.share) }))
    .sort((a, b) => b.priority - a.priority);

  // 처방에 함께 보여 줄, 취약 채널들이 실제로 인용한 도메인 (가중 합)
  const domainAgg = new Map();
  for (const f of diag.findings) {
    const p = perFinding[f.model_id];
    if (!p) continue;
    for (const d of p.domains) {
      const cur = domainAgg.get(d.domain) || { domain: d.domain, type: d.type, weight: 0, models: [], urls: d.urls || [] };
      cur.weight += f.lost * (p.answers ? d.responses / p.answers : 0);
      cur.models.push({ model_id: f.model_id, name: f.name, responses: d.responses });
      domainAgg.set(d.domain, cur);
    }
  }
  const domains = [...domainAgg.values()].sort((a, b) => b.weight - a.weight);

  return { perFinding, priorities, domains };
}

/** history 응답에서 추이 차트용 시리즈(브랜드 + 상위 3개 + 경쟁 브랜드)를 만든다 */
export function trendSeries(catDoc, diag, rivalSlug) {
  const hist = catDoc.history || { weeks: [], entities: [], points: [] };
  const weeks = (hist.weeks || []).map((w) => w.week_start);
  const entityBySlug = new Map((hist.entities || []).map((e) => [e.slug, e]));
  const entityBySlugId = new Map((hist.entities || []).map((e) => [e.id, e]));
  const wanted = [];
  const add = (slug, role) => {
    const e = entityBySlug.get(slug);
    if (!e || wanted.some((w) => w.slug === slug)) return;
    wanted.push({ slug, role, entity: e });
  };
  add(diag.brand.slug, "brand");
  const top3 = [...(catDoc.matrix.rows || [])]
    .filter((r) => r.rank != null && r.slug !== diag.brand.slug)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3);
  for (const r of top3) add(r.slug, "leader");
  if (rivalSlug) add(rivalSlug, "rival");

  const pointsByEntity = new Map();
  for (const p of hist.points || []) {
    const e = entityBySlugId.get(p.entity_id);
    if (!e) continue;
    if (!pointsByEntity.has(e.id)) pointsByEntity.set(e.id, new Map());
    pointsByEntity.get(e.id).set(p.week_start, p.rank);
  }

  const series = wanted.map(({ slug, role, entity }, i) => ({
    slug,
    name: entity.name,
    role,
    colorIndex: i,
    points: weeks.map((w) => ({ week: w, rank: pointsByEntity.get(entity.id)?.get(w) ?? null })),
  }));

  return {
    weeks,
    weekMeta: hist.weeks || [],
    series,
    hasBrandHistory: series.some((s) => s.role === "brand"),
  };
}

/** 브랜드 선택 목록용: 브랜드별 노출 채널 수(0~6) */
export function channelHits(catDoc, row, surfaces) {
  let hit = 0;
  for (const s of surfaces) {
    if ((cellOf(row, s.model_id)?.mentions || 0) > 0) hit += 1;
  }
  return hit;
}

/** 카테고리 카드용: 6개 AI가 각각 어느 브랜드를 1위로 꼽았는지 (manifest에 이미 계산돼 있음) */
export function splitLeaders(manifestCat, surfaces) {
  const out = [];
  for (const s of surfaces) {
    const l = manifestCat.leaders?.[s.model_id];
    out.push({ model_id: s.model_id, name: l?.name || null, slug: l?.slug || null, rate: l?.rate ?? null });
  }
  return out;
}
