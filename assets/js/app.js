// app.js — AIVuln Scan 화면 컨트롤러
// 데이터: data/manifest.json, data/categories/{key}.json, data/regions/{slug}.json (GenRank API v2 응답을 scripts/fetch_genrank.py가 저장)

import {
  SOURCE_URL,
  REPO_URL,
  SEVERITIES,
  SOURCE_TYPES,
  SOURCE_TYPE_ORDER,
  HOW_SCORE_WORKS,
  surfaceKo,
  josa,
} from "./labels.js";
import {
  mentionRate,
  cellOf,
  fmtPct,
  fmtNum,
  buildBenchmark,
  diagnose,
  citationProfile,
  buildPrescription,
  trendSeries,
  channelHits,
  splitLeaders,
} from "./engine.js";
import { gaugeSvg, radarSvg, trendSvg, chartColor } from "./charts.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

// 화면 오류를 디버깅·안내용으로 보관한다 (사용자 데이터 아님).
window.addEventListener("error", (e) => {
  window.__aivulnLastError = (e.error && e.error.stack) || e.message || String(e);
});
window.addEventListener("unhandledrejection", (e) => {
  window.__aivulnLastError = (e.reason && e.reason.stack) || String(e.reason);
});

const state = {
  manifest: null,
  catDoc: null,
  catKey: null,
  brandSlug: null,
  rivalSlug: null,
  regionSlug: null,
  regionDoc: null,
  diag: null,
  profile: null,
  prescription: null,
  reportShown: false,
};

const catCache = new Map();
const regionCache = new Map();

// 예시 원클릭 체험 (실제 데이터에서 취약 채널이 뚜렷한 브랜드)
const EXAMPLES = [
  { cat: "places-cafes", brand: "스타벅스", emoji: "☕", label: "카페 · 스타벅스" },
  { cat: "services-beauty-hair", brand: "차홍룸", emoji: "💇", label: "미용실 · 차홍룸" },
  { cat: "services-financial-creditcards", brand: "롯데카드-디지로카-london", emoji: "💳", label: "신용카드 · 롯데카드 디지로카 London" },
  { cat: "services-restaurant-brands", brand: "맥도날드", emoji: "🍔", label: "외식 프랜차이즈 · 맥도날드" },
];

const MODEL_SHORT = {
  "openai/gpt-6-luna": "GPT",
  "serpapi/naver-ai-overview": "네이버 브리핑",
  "anthropic/claude-haiku-5.5": "Claude",
  "google/gemini-3.5-flash-lite": "Gemini",
  "serpapi/google-ai-overview": "구글 AI",
  "serpapi/naver-ai-mode": "네이버 AI탭",
};

function modelLabel(modelId, fallbackName) {
  return surfaceKo(modelId, fallbackName);
}

/** ISO 날짜(YYYY-MM-DD)에 일수를 더한다 (UTC 기준, 계산용) */
function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function nextWeekStart() {
  const ws = state.manifest?.week_start;
  return ws ? addDays(ws, 7) : null;
}

function shortModel(modelId) {
  return MODEL_SHORT[modelId] || modelId.split("/").pop();
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  return res.json();
}

function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("is-open");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("is-open"), 2400);
}

// ---------------------------------------------------------------------------
// 테마
// ---------------------------------------------------------------------------

function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  const btn = $("#theme-btn");
  if (btn) {
    btn.textContent = t === "dark" ? "☀" : "☾";
    btn.setAttribute("aria-label", t === "dark" ? "라이트 테마로 전환" : "다크 테마로 전환");
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem("aivuln-theme");
  } catch (_) {}
  if (!saved) {
    saved = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  applyTheme(saved);
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem("aivuln-theme", next);
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// 헤더 · 랜딩
// ---------------------------------------------------------------------------

function renderHeaderMeta() {
  const m = state.manifest;
  const chip = $("#week-chip");
  if (chip) chip.textContent = `측정 주 ${m.week_label}`;
  const cw = $("#console-week");
  if (cw) cw.textContent = `측정 주 ${m.week_label} (${m.week_start} 시작) · 다음 측정 ${nextWeekStart()} · 출처: GenRank.com`;
  const fw = $("#footer-week");
  if (fw) fw.textContent = `측정 주 ${m.week_label} (${m.week_start})`;
  document.title = `AIVuln Scan — AI 노출 취약점 진단서 (${m.week_label})`;
}

function renderHeroStats() {
  const m = state.manifest;
  const st = m.stats;
  const pills = [
    `<span class="pill">측정 주 <strong>${esc(m.week_label)}</strong> <span class="mono">(${esc(m.week_start)})</span></span>`,
    `<span class="pill">매주 월요일 갱신 · 다음 측정 <strong class="mono">${esc(nextWeekStart())}</strong></span>`,
    `<span class="pill">진단 업종 <strong>${st.categories}개</strong> <span class="mono">/ 전체 ${fmtNum(st.categories_in_index)}</span></span>`,
    `<span class="pill">분석 브랜드 <strong>${fmtNum(st.matrix_rows)}개</strong> (업종별 상위 50)</span>`,
    `<span class="pill">AI <strong>6곳</strong> · 최근 4주 언급 · 방법론 v${esc(m.methodology_version)}</span>`,
    `<span class="pill">지역 질문 <strong>${st.regional_questions}개</strong> · ${st.regions}개 지역</span>`,
    `<span class="pill"><strong>출처: GenRank.com</strong></span>`,
  ];
  $("#hero-stats").innerHTML = pills.join("");
}

function renderExamples() {
  $("#examples").innerHTML =
    `<span class="examples__label">예시로 바로 체험:</span>` +
    EXAMPLES.map(
      (ex) =>
        `<button type="button" class="example-chip" data-ex-cat="${esc(ex.cat)}" data-ex-brand="${esc(ex.brand)}">${ex.emoji} ${esc(ex.label)}</button>`
    ).join("");
}

function renderCategoryList() {
  const m = state.manifest;
  const q = ($("#cat-search")?.value || "").trim().toLowerCase();
  const cats = m.categories.filter((c) => {
    if (!q) return true;
    return (c.name_ko + " " + c.blurb + " " + (c.path || []).join(" ") + " " + c.key).toLowerCase().includes(q);
  });
  const count = $("#cat-count");
  if (count) count.textContent = q ? `${cats.length}개 / ${m.categories.length}개` : `${m.categories.length}개 업종`;
  const list = $("#cat-list");
  if (!list) return;
  if (!cats.length) {
    list.innerHTML = `<div class="option-empty">‘${esc(q)}’에 맞는 진단 업종이 없습니다. 다른 키워드로 검색해 보세요.</div>`;
    return;
  }
  list.innerHTML = cats
    .map(
      (c) => `<button type="button" role="option" class="option ${c.key === state.catKey ? "is-active" : ""}" data-cat="${esc(c.key)}" aria-selected="${c.key === state.catKey}">
        <span class="option__rank">${c.regional ? "📍" : "▸"}</span>
        <span class="option__body">
          <span class="option__name">${esc(c.name_ko)}</span>
          <span class="option__meta">${esc(c.blurb)} · 브랜드 ${fmtNum(c.brands)}개${c.regional ? " · 지역 질문 있음" : ""}</span>
        </span>
      </button>`
    )
    .join("");
}

function renderBrandList() {
  const list = $("#brand-list");
  const countEl = $("#brand-count");
  if (!list) return;
  if (!state.catDoc) {
    countEl.textContent = "";
    list.innerHTML = `<div class="option-empty">먼저 왼쪽에서 업종을 선택하세요. 업종을 고르면 순위 상위 50개 브랜드가 여기에 나옵니다.</div>`;
    return;
  }
  const rows = state.catDoc.matrix.rows || [];
  const q = ($("#brand-search")?.value || "").trim().toLowerCase();
  const filtered = rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q));
  countEl.textContent = `${rows.length}개 / 전체 ${fmtNum(state.catDoc.rankings.total)}개`;
  list.innerHTML =
    filtered
      .map((r) => {
        const hits = channelHits(state.catDoc, r, state.manifest.surfaces);
        return `<button type="button" role="option" class="option ${r.slug === state.brandSlug ? "is-active" : ""}" data-brand="${esc(r.slug)}" aria-selected="${r.slug === state.brandSlug}">
          <span class="option__rank">#${r.rank ?? "–"}</span>
          <span class="option__body">
            <span class="option__name">${esc(r.name)}</span>
            <span class="option__meta">총 언급 ${r.total.mentions}회 / ${r.total.trials}회</span>
          </span>
          <span class="option__hits">${hits}/6 AI</span>
        </button>`;
      })
      .join("") || `<div class="option-empty">검색 결과가 없습니다. 이 서비스는 각 업종 상위 50개 브랜드를 진단합니다.</div>`;

  const active = list.querySelector(".option.is-active");
  if (active) list.scrollTop = Math.max(0, active.offsetTop - list.clientHeight / 2 + active.offsetHeight / 2);

  const btn = $("#scan-btn");
  btn.disabled = !state.brandSlug;
  const hint = $("#scan-hint");
  if (state.brandSlug) {
    const row = rows.find((r) => r.slug === state.brandSlug);
    hint.textContent = `선택: ${state.catDoc.name_ko} · ${row ? row.name : state.brandSlug} — 진단서에 6개 AI 채널별 취약점·처방이 담깁니다.`;
  } else {
    hint.textContent = "업종과 브랜드를 고르면 6개 AI 채널별 취약점과 인용 출처 처방전을 만듭니다.";
  }
}

function renderCategoryGrid() {
  const el = $("#cat-grid");
  if (!el) return;
  el.innerHTML = state.manifest.categories
    .map(
      (c) => `<button type="button" class="cat-card" data-grid-cat="${esc(c.key)}">
        <span class="cat-card__name">${c.regional ? "📍 " : ""}${esc(c.name_ko)}</span>
        <span class="cat-card__meta">${esc(c.blurb)} · 브랜드 ${fmtNum(c.brands)}개</span>
      </button>`
    )
    .join("");
}

function renderHighlights() {
  const m = state.manifest;
  const ranked = [...m.categories]
    .filter((c) => c.agreement && c.agreement.distinct >= 2)
    .sort((a, b) => b.agreement.distinct - a.agreement.distinct || a.agreement.agree_with_top1 - b.agreement.agree_with_top1 || b.brands - a.brands)
    .slice(0, 3);
  const grid = $("#highlight-grid");
  if (!grid) return;
  grid.innerHTML = ranked
    .map((c) => {
      const leaders = splitLeaders(c, m.surfaces).filter((x) => x.name);
      const top1 = c.top3?.[0];
      const chips = leaders
        .map(
          (l, i) =>
            `<span class="leader-chip"><i style="background:${chartColor(i)}"></i>${esc(shortModel(l.model_id))} <b>${esc(l.name)}</b></span>`
        )
        .join("");
      return `<button type="button" class="highlight" data-hl-cat="${esc(c.key)}" data-hl-brand="${esc(top1?.slug || "")}">
        <span class="highlight__kicker">AI 합의도 ${c.agreement.agree_with_top1}/6 · 1위가 ${c.agreement.distinct}갈래</span>
        <h3 class="highlight__title">${esc(c.name_ko)} — 6개 AI가 서로 다른 1위를 꼽았습니다</h3>
        <p class="highlight__split">전체 1위 ‘${esc(top1?.name || "–")}’${josa(top1?.name, "을/를")} 1위로 꼽은 AI는 6곳 중 ${c.agreement.agree_with_top1}곳. 채널마다 추천이 갈립니다.</p>
        <span class="highlight__leaders">${chips}</span>
        <span class="note">▶ ‘${esc(top1?.name || "1위")}’ 바로 진단하기</span>
      </button>`;
    })
    .join("");
}

function renderHow() {
  const steps = $("#how-steps");
  if (steps) {
    steps.innerHTML = HOW_SCORE_WORKS.map(
      (s) => `<article class="step-card"><div class="step-card__no">STEP ${s.step}</div><h4>${esc(s.title)}</h4><p>${esc(s.body)}</p></article>`
    ).join("");
  }
  const types = $("#source-types");
  if (types) {
    types.innerHTML = SOURCE_TYPE_ORDER.map((key) => {
      const t = SOURCE_TYPES[key];
      return `<article class="step-card" style="border-left:4px solid ${t.color}">
        <h4><span class="type-pill" style="--tc:${t.color}"><i></i>${esc(t.label)}</span></h4>
        <p>${esc(t.summary)}</p>
      </article>`;
    }).join("");
  }
}

function renderDataSection() {
  const m = state.manifest;
  const el = $("#data-body");
  if (!el) return;
  el.innerHTML = `
    <div class="card">
      <div class="steps">
        <div class="step-card">
          <div class="step-card__no">DATA SOURCE</div>
          <h4>GenRank.com API v2</h4>
          <p>AI 6곳에 매주 같은 질문을 던지고 답변에 나온 브랜드를 센 순위를 제공합니다. 이 화면의 모든 숫자는 API 응답에서 그대로 계산했습니다.</p>
          <p style="margin-top:8px"><a href="${SOURCE_URL}/data/api" target="_blank" rel="noopener">API 문서 보기 ↗</a></p>
        </div>
        <div class="step-card">
          <div class="step-card__no">ENDPOINTS</div>
          <h4>사용한 엔드포인트</h4>
          <p class="mono" style="font-size:11.5px; line-height:1.7">/categories · /models · /regions · /runs<br>/categories/{key}/rankings · /matrix<br>/categories/{key}/citations · /history<br>/questions/{slug}/results (지역)</p>
        </div>
        <div class="step-card">
          <div class="step-card__no">UPDATE</div>
          <h4>매주 자동 갱신</h4>
          <p>일요일에 측정이 끝나면 월요일 새벽 GitHub Actions가 새 측정 주 데이터를 받아 정적 JSON으로 저장하고 GitHub Pages에 다시 배포합니다. 화면의 측정 주(${esc(m.week_label)})가 바뀌면 데이터가 갱신된 것입니다.</p>
        </div>
        <div class="step-card">
          <div class="step-card__no">FILES</div>
          <h4>정적 데이터</h4>
          <p>수집 스크립트는 <span class="mono">scripts/fetch_genrank.py</span>, 화면 데이터는 <span class="mono">data/</span> 아래에 있습니다. API 키는 저장소·화면 어디에도 없고 CI secret으로만 주입됩니다.</p>
          <p style="margin-top:8px"><a href="${REPO_URL}" target="_blank" rel="noopener">GitHub 저장소 ↗</a></p>
        </div>
      </div>
      <p class="note" style="margin-top:14px">측정 주 ${esc(m.week_label)} · week_start ${esc(m.week_start)} · 4주 언급 창 ${esc(m.window.from_week || "")} ~ ${esc(m.window.to_week || "")} · 방법론 v${esc(m.methodology_version)} · 데이터 기준 시각 ${esc(m.generated_at)} (UTC) · <b>출처: GenRank.com</b>. GenRank.com은 이 서비스나 특정 브랜드를 보증하지 않습니다.</p>
    </div>`;
}

// ---------------------------------------------------------------------------
// 콘솔 동작
// ---------------------------------------------------------------------------

async function ensureCategory(key) {
  if (catCache.has(key)) return catCache.get(key);
  const meta = state.manifest.categories.find((c) => c.key === key);
  if (!meta) throw new Error(`진단 가능한 업종이 아닙니다: ${key}`);
  const doc = await fetchJson("data/" + meta.file);
  catCache.set(key, doc);
  return doc;
}

async function setCategory(key, opts = {}) {
  if (!key) return;
  state.catKey = key;
  if (!opts.keepBrand) {
    state.brandSlug = null;
    $("#brand-search").value = "";
  }
  renderCategoryList();
  const list = $("#brand-list");
  list.innerHTML = `<div class="option-empty">브랜드 목록을 불러오는 중…</div>`;
  try {
    state.catDoc = await ensureCategory(key);
    if (opts.brandSlug) state.brandSlug = opts.brandSlug;
    renderBrandList();
  } catch (e) {
    list.innerHTML = `<div class="option-empty">데이터를 불러오지 못했습니다: ${esc(e.message)}</div>`;
  }
}

function selectBrand(slug) {
  state.brandSlug = slug;
  renderBrandList();
}

async function selectExample(cat, brand) {
  await setCategory(cat, { keepBrand: false });
  state.brandSlug = brand;
  renderBrandList();
  await runDiagnosis(cat, brand, { animate: true, push: true });
}

// ---------------------------------------------------------------------------
// 스캔 연출
// ---------------------------------------------------------------------------

function playScanAnimation(diag) {
  return new Promise((resolve) => {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return resolve();
    const overlay = $("#scan-overlay");
    const body = $("#scan-body");
    const bar = $("#scan-progress");
    if (!overlay || !body) return resolve();

    const lines = [
      `<div class="scan-line scan-line--title">$ aivuln-scan --brand "${esc(diag.brand.name)}" --category ${esc(diag.category.key)} --week ${esc(diag.weekStart)}</div>`,
      `<div class="scan-line">GenRank API v2 응답 로드 · 6개 AI · 최근 4주 ${esc(diag.window?.from_week || "")} ~ ${esc(diag.window?.to_week || "")}</div>`,
      ...diag.surfaces.map((s) => {
        const cls = s.mentions === 0 ? "bad" : s.coverage < 0.5 ? "warn" : "ok";
        return `<div class="scan-line">probe <b>${esc(s.koName)}</b> … <span class="${cls}">${s.mentions}/${s.trials}회 언급</span> · 달성도 ${fmtPct(s.coverage)}</div>`;
      }),
      `<div class="scan-line">score <b>${diag.score}</b>/100 → 등급 ${diag.grade.id} ${esc(diag.grade.label)} · 취약점 <span class="${diag.findings.length ? "warn" : "ok"}">${diag.findings.length}건</span> · 처방 준비 완료</div>`,
    ];
    const step = 150;
    body.innerHTML = lines
      .map((html, i) => html.replace('class="scan-line', `style="animation-delay:${120 + i * step}ms" class="scan-line`))
      .join("");
    overlay.hidden = false;
    bar.style.width = "0%";
    requestAnimationFrame(() => {
      bar.style.transition = `width ${lines.length * step + 200}ms linear`;
      bar.style.width = "100%";
    });

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      overlay.hidden = true;
      overlay.removeEventListener("click", finish);
      resolve();
    };
    overlay.addEventListener("click", finish);
    setTimeout(finish, lines.length * step + 620);
  });
}

// ---------------------------------------------------------------------------
// 진단 실행 · 라우팅
// ---------------------------------------------------------------------------

function setView(view) {
  const landing = $("#landing");
  const report = $("#report");
  if (view === "report") {
    landing.hidden = true;
    report.hidden = false;
    state.reportShown = true;
  } else {
    landing.hidden = false;
    report.hidden = true;
    state.reportShown = false;
  }
}

function parseHash() {
  const m = location.hash.match(/^#\/scan\/([^/]+)\/(.+)$/);
  if (!m) return null;
  try {
    return { cat: decodeURIComponent(m[1]), brand: decodeURIComponent(m[2]) };
  } catch (_) {
    return null;
  }
}

function showScanError(message) {
  const box = $("#scan-error");
  if (!box) return;
  if (!message) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `<div class="error-box">
    <h4>진단을 완료하지 못했습니다</h4>
    <p>${esc(message)}</p>
    <button type="button" class="btn" id="scan-retry">다시 시도</button>
  </div>`;
  const btn = $("#scan-retry");
  if (btn) btn.addEventListener("click", () => retryLast());
}

let lastRequest = null;
function retryLast() {
  if (lastRequest) runDiagnosis(lastRequest.cat, lastRequest.brand, { animate: false, push: true });
}

async function runDiagnosis(catKey, brandSlug, opts = {}) {
  showScanError(null);
  lastRequest = { cat: catKey, brand: brandSlug };
  const btn = $("#scan-btn");
  if (btn) btn.disabled = true;

  let doc;
  try {
    doc = await ensureCategory(catKey);
  } catch (e) {
    showScanError(`업종 데이터를 불러오지 못했습니다: ${e.message}`);
    if (btn) btn.disabled = !state.brandSlug;
    return;
  }
  state.catKey = catKey;
  state.catDoc = doc;
  state.brandSlug = brandSlug;
  state.rivalSlug = null;
  state.regionDoc = null;
  state.regionSlug = null;
  renderCategoryList();
  if ($("#brand-search")) $("#brand-search").value = "";
  renderBrandList();

  const diag = diagnose(doc, state.manifest, brandSlug);
  if (!diag) {
    showScanError(`‘${brandSlug}’ 브랜드는 이 업종의 진단 대상(상위 50개 브랜드)에 없습니다. 목록에서 브랜드를 다시 골라 주세요.`);
    if (btn) btn.disabled = false;
    return;
  }
  for (const s of diag.surfaces) s.koName = modelLabel(s.model_id, s.name);
  for (const f of diag.findings) f.koName = modelLabel(f.model_id, f.name);

  state.diag = diag;
  state.profile = citationProfile(doc, state.manifest);
  state.prescription = buildPrescription(diag, state.profile);

  if (opts.animate) await playScanAnimation(diag);
  try {
    renderReport(diag);
  } catch (err) {
    console.error(err);
    window.__aivulnLastError = (err && err.stack) || String(err);
    showScanError(`진단서를 그리는 중 오류가 발생했습니다: ${err && err.message ? err.message : String(err)}`);
    if (btn) btn.disabled = false;
    return;
  }

  if (opts.push !== false) {
    const hash = `#/scan/${encodeURIComponent(catKey)}/${encodeURIComponent(brandSlug)}`;
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  setView("report");
  if (btn) btn.disabled = !state.brandSlug;

  if (opts.scroll !== false) {
    const target = $("#report");
    const top = target.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo({ top, behavior: opts.animate ? "smooth" : "auto" });
  }
}

window.addEventListener("hashchange", async () => {
  const route = parseHash();
  if (!route) {
    setView("landing");
    return;
  }
  if (state.reportShown && route.cat === state.catKey && route.brand === state.brandSlug) return;
  await setCategory(route.cat, { keepBrand: true });
  await runDiagnosis(route.cat, route.brand, { animate: false, push: false, scroll: false });
});

// ---------------------------------------------------------------------------
// 진단서 렌더링
// ---------------------------------------------------------------------------

function rankDeltaHtml(current, previous) {
  if (previous == null) return `<span class="delta-flat">신규 진입</span>`;
  const d = previous - current;
  if (d > 0) return `<span class="delta-up">▲ ${d}계단 상승</span> <span class="note">(지난주 ${previous}위)</span>`;
  if (d < 0) return `<span class="delta-down">▼ ${-d}계단 하락</span> <span class="note">(지난주 ${previous}위)</span>`;
  return `<span class="delta-flat">변동 없음</span> <span class="note">(지난주 ${previous}위)</span>`;
}

function headlineHtml(diag) {
  const b = diag.brand;
  const bs = diag.blindSpot;
  const lines = [];
  if (bs) {
    const title = bs.mentions === 0
      ? `<b>${esc(bs.koName)}</b>에서는 최근 4주 ${bs.trials}번의 답변 중 단 한 번도 언급되지 않았습니다`
      : `<b>${esc(bs.koName)}</b>에서 언급률 ${fmtPct(bs.rate)}로 상위 3개 브랜드 최고치(${fmtPct(bs.benchmark)})의 ${fmtPct(bs.coverage)}에 그칩니다`;
    lines.push(`‘${esc(b.name)}’의 AI 노출 종합점수는 <b>${diag.score}점</b>(등급 ${diag.grade.id} · ${esc(diag.grade.label)}). 6개 AI 중 <b>${diag.coverage.hit}곳</b>에서만 언급되며, ${title}.`);
  } else {
    lines.push(`‘${esc(b.name)}’의 AI 노출 종합점수는 <b>${diag.score}점</b>(등급 ${diag.grade.id} · ${esc(diag.grade.label)}). 6개 AI 모두 상위 3개 브랜드 수준의 노출을 보입니다.`);
  }
  const second = [];
  if (diag.concentration && diag.concentration.share > 0.35) {
    second.push(`노출의 <b>${fmtPct(diag.concentration.share)}</b>가 ${esc(diag.concentration.name)}에 몰려 있습니다.`);
  }
  if (diag.prescription?.priorities?.length) {
    const top = diag.prescription.priorities.slice(0, 2).map((p) => SOURCE_TYPES[p.type]?.label || p.type);
    second.push(`가장 먼저 보강할 인용 출처는 <b>${esc(top.join(", "))}</b>입니다. 아래 처방전을 참고하세요.`);
  }
  if (second.length) lines.push(second.join(" "));
  return lines.map((l) => `<p>${l}</p>`).join("");
}

function findingRxHtml(f, profile, prescription) {
  const p = profile.perModel[f.model_id];
  if (!p || !p.answers) {
    return `<div class="finding__rx">이 채널의 이번 주 인용 출처 데이터가 아직 없습니다. 아래 <b>인용 출처 처방전</b>에서 카테고리 전체의 출처 구성을 확인하세요.</div>`;
  }
  const types = p.types.slice(0, 3);
  const pills = types
    .map((t) => {
      const info = SOURCE_TYPES[t.type] || { label: t.type, color: "#94a3b8" };
      return `<span class="type-pill" style="--tc:${info.color}"><i></i>${esc(info.label)} ${t.responses}건</span>`;
    })
    .join("");
  const doms = p.domains.slice(0, 3);
  const domHtml = doms.length
    ? `<div class="domain-pills">${doms.map((d) => `<span class="domain-pill">${esc(d.domain)} <span>· ${d.responses}건</span></span>`).join("")}</div>`
    : "";
  const topTypes = p.types.slice(0, 2).map((t) => SOURCE_TYPES[t.type]?.label || t.type);
  return `<div class="finding__rx">
    <b>${esc(f.koName)}</b>${josa(f.koName, "은/는")} 이번 주 이 카테고리 답변 ${p.answers}건 중에서 ${pills}를 인용했습니다.
    처방: <b>${esc(topTypes.join(" · "))}</b> 유형의 콘텐츠를 보강하세요.
    ${domHtml}
  </div>`;
}

function findingTitle(f) {
  if (f.mentions === 0) return `${f.koName}: 4주간 단 한 번도 언급되지 않음`;
  return `${f.koName}: 상위 3개 브랜드 최고치의 ${fmtPct(f.coverage)}만 노출`;
}

function renderFindings(diag, profile, prescription) {
  if (!diag.findings.length) {
    return `<div class="callout">이 카테고리에서 발견된 취약 채널이 없습니다. 6개 AI 모두 상위 3개 브랜드 수준으로 브랜드를 언급하고 있습니다.</div>`;
  }
  return `<div class="finding-list">${diag.findings
    .map((f) => {
      const sev = SEVERITIES[f.severity];
      return `<article class="finding" style="--sev:${sev.color}">
        <div class="finding__head">
          <span class="finding__code">${f.code}</span>
          <span class="sev-chip">${esc(sev.label)}</span>
          <span class="finding__code">가중치 ${f.weight}% · 잃은 점수 −${f.lost.toFixed(1)}점</span>
        </div>
        <h3 class="finding__title">${esc(findingTitle(f))}</h3>
        <p class="finding__evidence">최근 4주 <b>${f.trials}회</b> 답변 중 <b>${f.mentions}회</b> 언급 · 언급률 <b>${fmtPct(f.rate)}</b> · 상위 3개 브랜드 최고 <b>${fmtPct(f.benchmark)}</b> · 달성도 <b>${fmtPct(f.coverage)}</b></p>
        <div class="finding__grid">
          <div class="mini"><p class="mini__label">이 채널 안 순위</p><p class="mini__value">${f.surfaceRank}위 <small>/ ${diag.surfaces.length ? state.catDoc.matrix.rows.length : ""}개 중</small></p></div>
          <div class="mini"><p class="mini__label">점수 영향</p><p class="mini__value">−${f.lost.toFixed(1)}점</p></div>
          <div class="mini"><p class="mini__label">AI 가중치</p><p class="mini__value">${f.weight}%</p></div>
        </div>
        ${findingRxHtml(f, profile, prescription)}
      </article>`;
    })
    .join("")}</div>`;
}

function renderLedger(diag) {
  const statusLabel = (s) => ({ none: "완전 미노출", critical: "심각 취약", weak: "약함", ok: "양호" }[s] || s);
  return `<div class="ledger">${diag.surfaces
    .map((s) => {
      const cov = Math.max(0, Math.min(1, s.coverage));
      const width = s.mentions === 0 ? 1.5 : Math.max(2, cov * 100);
      return `<div class="ledger__row">
        <div class="ledger__top">
          <span class="ledger__name">${esc(s.koName)}</span>
          <span class="ledger__weight">가중치 ${s.weight}%</span>
          <span class="status-chip ${s.status}">${statusLabel(s.status)}</span>
        </div>
        <div class="ledger__track" title="상위 3개 브랜드 최고 언급률 대비 달성도 ${fmtPct(s.coverage)}">
          <div class="ledger__fill ${s.mentions === 0 ? "none" : ""}" style="width:${width}%"></div>
          <div class="ledger__bench" style="left:100%"></div>
        </div>
        <div class="ledger__nums">
          <span>언급 <b>${s.mentions}/${s.trials}회</b></span>
          <span>언급률 <b>${fmtPct(s.rate)}</b></span>
          <span>상위 3개 최고 <b>${fmtPct(s.benchmark)}</b></span>
          <span>달성도 <b>${fmtPct(s.coverage)}</b></span>
          <span>채널 내 <b>${s.surfaceRank}위</b></span>
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

function renderRadar(diag) {
  const axes = diag.surfaces.map((s) => ({
    label: s.koName,
    sub: `${s.weight}% · ${fmtPct(s.coverage)}`,
    value: s.coverage,
    valueText: fmtPct(s.coverage),
  }));
  return `<div class="radar-panel">
    ${radarSvg(axes)}
    <div class="radar-legend">
      <span><i class="legend-dot" style="background:var(--accent)"></i>내 브랜드 달성도 (0~100%)</span>
      <span>100% = 상위 3개 브랜드 최고 언급률 · 꼭짓점이 0%면 완전 미노출(빨간 점)</span>
    </div>
  </div>`;
}

function renderPrescription(diag, profile, prescription) {
  const prio = prescription.priorities.slice(0, 4);
  const cards = prio.length
    ? prio
        .map((p, i) => {
          const info = SOURCE_TYPES[p.type] || { label: p.type, color: "#94a3b8", summary: "", actions: [] };
          const why = p.models
            .slice(0, 3)
            .map((m) => `${esc(m.name)} 답변 ${m.answers}건 중 ${m.responses}건 인용(가중치 ${m.weight}%)`)
            .join(" · ");
          return `<article class="action-card" style="--tc:${info.color}">
            <div class="action-card__head">
              <span class="action-card__rank">처방 ${i + 1}</span>
              <h4 class="action-card__title"><span class="type-pill" style="--tc:${info.color}"><i></i>${esc(info.label)}</span> 콘텐츠를 보강하세요</h4>
            </div>
            <p class="action-card__sum">${esc(info.summary)}</p>
            <ul>${(info.actions || []).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
            <div class="action-card__why">근거: ${why}</div>
          </article>`;
        })
        .join("")
    : `<div class="callout">취약 채널이 없어 추가 처방이 필요하지 않습니다. 아래 채널별 인용 출처 구성을 유지 관리용으로 활용하세요.</div>`;

  // 채널별 인용 출처 구성 (막대는 응답이 인용한 유형의 구성비)
  const mix = state.manifest.surfaces
    .map((s) => {
      const p = profile.perModel[s.model_id];
      if (!p || !p.types.length) {
        return `<div class="mix-row"><div class="mix-row__name">${esc(modelLabel(s.model_id, s.name))}<small>가중치 ${s.weight_pct}%</small></div><div class="mix-none">이번 주 인용 출처 데이터 없음</div></div>`;
      }
      const total = p.types.reduce((a, t) => a + t.responses, 0);
      const segs = p.types
        .map((t) => {
          const info = SOURCE_TYPES[t.type] || { label: t.type, color: "#94a3b8" };
          const w = total ? (t.responses / total) * 100 : 0;
          return `<div class="mix-seg" style="width:${w}%;background:${info.color}" title="${esc(info.label)} — 답변 ${p.answers}건 중 ${t.responses}건 인용">${w > 11 ? esc(info.label) : ""}</div>`;
        })
        .join("");
      return `<div class="mix-row">
        <div class="mix-row__name">${esc(modelLabel(s.model_id, s.name))}<small>가중치 ${s.weight_pct}% · 답변 ${p.answers}건</small></div>
        <div><div class="mix-bar" role="img" aria-label="${esc(modelLabel(s.model_id, s.name))} 인용 출처 구성">${segs}</div></div>
      </div>`;
    })
    .join("");

  const legend = SOURCE_TYPE_ORDER.map(
    (k) => `<span class="type-pill" style="--tc:${SOURCE_TYPES[k].color}; margin:0"><i></i>${esc(SOURCE_TYPES[k].label)}</span>`
  ).join("");

  const doms = prescription.domains.slice(0, 8);
  const domTable = doms.length
    ? `<div class="domains-block">
        <h5>취약 채널들이 이번 주 실제로 인용한 도메인 (가중 상위)</h5>
        <table class="domain-table">
          ${doms
            .map((d) => {
              const info = SOURCE_TYPES[d.type] || { label: d.type, color: "#94a3b8" };
              const url = d.urls?.[0];
              const link = url?.url ? `<a href="${esc(url.url)}" target="_blank" rel="noopener nofollow">${esc(url.title || url.url)}</a>` : "";
              return `<tr>
                <td><span class="dom">${esc(d.domain)}</span> <span class="type-pill" style="--tc:${info.color}">${esc(info.label)}</span>${link ? `<span class="pg">${link}</span>` : ""}</td>
                <td class="num">${d.models.map((mm) => `${esc(shortModel(mm.model_id))} ${mm.responses}`).join(" · ")}</td>
              </tr>`;
            })
            .join("")}
        </table>
        <p class="note" style="margin-top:6px">출처: GenRank.com /categories/${esc(state.catDoc.key)}/citations (측정 주 ${esc(state.catDoc.citations.week_start || state.catDoc.week_start)}). 도메인 목록은 응답 상위 30개 도메인 기준입니다.</p>
      </div>`
    : "";

  return `
    <div class="callout">왜 이 처방인가 — AI마다 많이 인용하는 출처가 다릅니다. <b>취약 채널의 ‘잃은 점수 × 그 채널이 해당 출처 유형을 인용한 비중’</b>을 합산해 우선순위를 매겼습니다. 처방은 취약 채널이 실제로 읽는 곳에 내 브랜드의 자료를 심는 것입니다.</div>
    <div class="cite-layout" style="margin-top:14px">
      <div class="priority-list">${cards}</div>
      <div>
        <div class="cite-card">
          <h4>AI 채널별 인용 출처 구성</h4>
          <p class="note">이번 주(측정 주 ${esc(state.manifest.week_label)}) 카테고리 답변이 인용한 출처 유형의 비중. 한 답변이 여러 유형을 인용하면 중복으로 셉니다.</p>
          ${mix}
          <div class="mix-legend">${legend}</div>
        </div>
        ${domTable}
      </div>
    </div>`;
}

function heatClass(rate, benchRate) {
  if (!rate) return "hm-0";
  const r = benchRate > 0 ? rate / benchRate : 1;
  if (r < 0.35) return "hm-1";
  if (r < 0.7) return "hm-2";
  if (r < 1) return "hm-3";
  return "hm-4";
}

function trendCompareHtml(diag, rivalSlug) {
  const doc = state.catDoc;
  const rows = doc.matrix.rows;
  const surfaces = state.manifest.surfaces;
  const bench = buildBenchmark(doc, surfaces);
  const brandRow = rows.find((r) => r.slug === diag.brand.slug);
  const leaderRow = [...rows].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
  const rivalOptions = [...rows]
    .filter((r) => r.rank != null && r.slug !== diag.brand.slug && r.slug !== leaderRow?.slug)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 12);
  if (!rivalSlug || rivalSlug === diag.brand.slug) rivalSlug = rivalOptions[0]?.slug || null;
  const rivalRow = rows.find((r) => r.slug === rivalSlug) || null;

  const trend = trendSeries(doc, diag, rivalSlug);
  const leaderNames = trend.series.map((s, i) => ({ ...s, color: chartColor(i) }));
  const svg = trendSvg({
    weeks: trend.weeks,
    series: leaderNames.map((s) => ({
      name: s.name,
      color: s.color,
      width: s.role === "brand" ? 3.2 : 1.8,
      dash: s.role === "rival",
      endLabel: s.role === "brand",
      points: s.points,
    })),
  });
  const legend = leaderNames
    .map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}${s.role === "brand" ? " (진단 대상)" : s.role === "rival" ? " (경쟁 브랜드)" : ""}</span>`)
    .join("");

  const historyNote = trend.hasBrandHistory
    ? `주간 순위 추이 — 최근 ${trend.weeks.length}개 측정 주(에디션). 방법론 버전: ${trend.weekMeta.map((w) => w.methodology_version).filter((v, i, a) => v && a.indexOf(v) === i).join(" → ")}.`
    : `이 브랜드는 GenRank 주간 추이(상위권)에 아직 없어 차트에 표시되지 않습니다. 현재 ${diag.brand.rank}위.`;

  const isBrandLeader = !!leaderRow && leaderRow.slug === diag.brand.slug;
  const cols = [
    { row: brandRow, label: diag.brand.name, sub: isBrandLeader ? "진단 대상 · 카테고리 1위" : "진단 대상" },
  ];
  if (leaderRow && !isBrandLeader) cols.push({ row: leaderRow, label: leaderRow.name, sub: "카테고리 1위" });
  if (rivalRow && rivalRow.slug !== leaderRow?.slug && rivalRow.slug !== diag.brand.slug) {
    cols.push({ row: rivalRow, label: rivalRow.name, sub: "경쟁 브랜드" });
  }

  const header = cols.map((c) => `<th>${esc(c.label)}<br><span class="note">${esc(c.sub)}</span></th>`).join("");
  const totalRow = `<tr><th>총 언급 (4주)</th>${cols
    .map((c) => `<td class="rate">${c.row.total.mentions}/${c.row.total.trials}회</td>`)
    .join("")}</tr>`;
  const rankRow = `<tr><th>카테고리 순위</th>${cols
    .map((c) => {
      const r = c.row.rank;
      const rr = (doc.rankings.rows || []).find((x) => x.slug === c.row.slug);
      const prev = rr?.previous_rank;
      const d = prev != null ? prev - r : null;
      const delta = d == null ? "" : d > 0 ? ` <span class="delta-up">▲${d}</span>` : d < 0 ? ` <span class="delta-down">▼${-d}</span>` : " <span class='delta-flat'>–</span>";
      return `<td class="rate">${r}위${delta}</td>`;
    })
    .join("")}</tr>`;
  const surfRows = surfaces
    .map(
      (s) => `<tr><th>${esc(modelLabel(s.model_id, s.name))} <span class="note">(가중치 ${s.weight_pct}%)</span></th>${cols
        .map((c) => {
          const rate = mentionRate(c.row, s.model_id);
          const cell = cellOf(c.row, s.model_id) || { mentions: 0, trials: 0 };
          return `<td class="rate ${heatClass(rate, bench[s.model_id])}" title="언급 ${cell.mentions}회 / 답변 ${cell.trials}회">${fmtPct(rate)}<br><span class="note">${cell.mentions}/${cell.trials}회</span></td>`;
        })
        .join("")}</tr>`
    )
    .join("");

  const rivalSelect = `<label class="note" for="rival-select">비교할 경쟁 브랜드</label>
    <select class="select" id="rival-select">
      ${rivalOptions.map((r) => `<option value="${esc(r.slug)}" ${r.slug === rivalSlug ? "selected" : ""}>${r.rank}위 · ${esc(r.name)}</option>`).join("")}
    </select>`;

  // 상위 10 순위표
  const top10 = (doc.rankings.rows || []).slice(0, 10);
  const leaderboard = top10
    .map((r) => {
      const row = rows.find((x) => x.slug === r.slug);
      const hits = row ? channelHits(doc, row, surfaces) : 0;
      const d = r.previous_rank != null ? r.previous_rank - r.rank : null;
      const deltaHtml = d == null ? `<span class="delta-flat">–</span>` : d > 0 ? `<span class="delta-up">▲${d}</span>` : d < 0 ? `<span class="delta-down">▼${-d}</span>` : `<span class="delta-flat">0</span>`;
      const dots = row ? `<span class="mini-dots">${surfaces.map((s) => `<i class="${(cellOf(row, s.model_id)?.mentions || 0) > 0 ? "on" : ""}"></i>`).join("")}</span>` : `<span class="note">매트릭스 밖</span>`;
      return `<tr class="${r.slug === diag.brand.slug ? "is-brand" : ""}">
        <td class="num">${r.rank}</td>
        <td><button type="button" class="rank-btn" data-rank-brand="${esc(r.slug)}">${esc(r.name)}</button></td>
        <td class="num">${deltaHtml}</td>
        <td>${row ? `${row.total.mentions}/${row.total.trials}회` : "–"}</td>
        <td>${dots} <span class="note">${hits}/6</span></td>
      </tr>`;
    })
    .join("");

  return `
    <div class="split-2">
      <div class="trend-panel">
        ${svg}
        <div class="legend">${legend}</div>
        <p class="note" style="margin:4px 8px 6px">${esc(historyNote)}</p>
      </div>
      <div>
        <div class="region-controls">${rivalSelect}</div>
        <div class="table-scroll">
          <table class="heat">
            <thead><tr><th>6개 AI 채널 (언급률)</th>${header}</tr></thead>
            <tbody>${rankRow}${totalRow}${surfRows}</tbody>
          </table>
        </div>
        <p class="note" style="margin-top:8px">셀 색: 상위 3개 브랜드 최고치 대비 달성도 (빨강 0% · 노랑 낮음 · 초록 높음). 언급률 = mentions ÷ trials (최근 4주).</p>
      </div>
    </div>
    <div class="table-scroll" style="margin-top:16px">
      <table class="rank-table">
        <thead><tr><th class="num">순위</th><th>브랜드 (누르면 바로 진단)</th><th class="num">지난주 대비</th><th>총 언급</th><th>노출 AI 채널</th></tr></thead>
        <tbody>${leaderboard}</tbody>
      </table>
    </div>`;
}

// ---------------------------------------------------------------------------
// 지역 AI 노출
// ---------------------------------------------------------------------------

async function loadRegionSection(catKey) {
  const mcat = state.manifest.categories.find((c) => c.key === catKey);
  const block = $("#region-block");
  if (!mcat?.regional || !block) return;
  const usable = state.manifest.regions.filter((r) => r.leaves.some((l) => l.category_key === catKey));
  if (!usable.length) {
    block.innerHTML = `<div class="callout">이 업종의 지역 질문 데이터가 없습니다.</div>`;
    return;
  }
  if (!state.regionSlug || !usable.some((r) => r.slug === state.regionSlug)) {
    const preferred = usable.find((r) => r.slug === "seoul-gangnam") || usable[0];
    state.regionSlug = preferred.slug;
  }
  block.innerHTML = `<div class="region-panel"><div class="option-empty">지역 질문 데이터를 불러오는 중…</div></div>`;
  try {
    await ensureRegion(state.regionSlug);
  } catch (e) {
    block.innerHTML = `<div class="error-box"><h4>지역 데이터를 불러오지 못했습니다</h4><p>${esc(e.message)}</p></div>`;
    return;
  }
  renderRegionBlock(usable, catKey);
}

async function ensureRegion(slug) {
  if (regionCache.has(slug)) {
    state.regionDoc = regionCache.get(slug);
    return;
  }
  const meta = state.manifest.regions.find((r) => r.slug === slug);
  if (!meta) throw new Error("지역 정보를 찾을 수 없습니다: " + slug);
  const doc = await fetchJson("data/" + meta.file);
  regionCache.set(slug, doc);
  state.regionDoc = doc;
}

function regionLabel(r) {
  return r.parent_name ? `${r.parent_name} ${r.name_ko}` : r.name_ko;
}

function localEntityHtml(ent, leaf, surfaces) {
  const total = ent.total;
  const hits = ent.by_model.filter((c) => c.mentions > 0).length;
  const trialsPer = ent.by_model[0]?.trials || 0;
  const bars = ent.by_model
    .map((c) => {
      const s = surfaces.find((x) => x.model_id === c.model_id) || { name: c.model_id, weight_pct: 0 };
      const rate = c.trials ? c.mentions / c.trials : 0;
      return `<div class="local-bar">
        <span>${esc(modelLabel(c.model_id, s.name))}</span>
        <span class="local-bar__track"><span class="local-bar__fill ${c.mentions === 0 ? "zero" : ""}" style="display:block;width:${Math.max(rate * 100, c.mentions === 0 ? 0 : 3)}%"></span></span>
        <span class="local-bar__val">${c.mentions}/${c.trials}회 ${fmtPct(rate)}</span>
      </div>`;
    })
    .join("");
  const top = leaf.entities[0];
  const gap = top && top.id !== ent.id ? `지역 1위 ‘${esc(top.name)}’${josa(top.name, "은/는")} ${top.total.mentions}회 언급 — 격차 ${top.total.mentions - total.mentions}회.` : `이 지역 질문의 1위 브랜드입니다 (${total.mentions}회 언급).`;
  return `<div class="local-card">
    <h5>${esc(ent.name)}</h5>
    <p class="note" style="margin:0 0 4px">‘${esc(leaf.question.text)}’ 답변 ${total.trials}회 중 <b>${total.mentions}회</b> 언급 (${fmtPct(total.trials ? total.mentions / total.trials : 0)}) · 6개 AI 중 <b>${hits}곳</b></p>
    <p class="note" style="margin:0 0 6px">${gap}</p>
    <div class="local-bars">${bars}</div>
  </div>`;
}

function renderRegionBlock(usable, catKey) {
  const block = $("#region-block");
  const doc = state.regionDoc;
  if (!block || !doc) return;
  const leaf = doc.leaves?.[catKey];
  if (!leaf) {
    block.innerHTML = `<div class="region-panel"><div class="callout">${esc(doc.name_ko)}의 ‘${esc(catKey)}’ 지역 질문은 아직 측정되지 않았습니다.</div></div>`;
    return;
  }
  const surfaces = state.manifest.surfaces;
  const top = leaf.entities.slice(0, 8).filter((e) => e.total.mentions > 0);
  const rows = top
    .map(
      (e, i) => `<tr>
        <td><span class="note mono">${i + 1}.</span> ${esc(e.name)}</td>
        ${e.by_model.map((c) => `<td class="rate" style="text-align:center">${c.mentions}</td>`).join("")}
        <td class="num">${e.total.mentions}회</td>
      </tr>`
    )
    .join("");
  const headModels = surfaces.map((s) => `<th>${esc(shortModel(s.model_id))}</th>`).join("");

  const defaultEntity = leaf.entities.find((e) => e.id) || null;
  const answerNote = Object.entries(leaf.status_counts || {})
    .map(([k, v]) => `${k === "ok" ? "정상 답변" : k} ${v}`)
    .join(" · ");

  block.innerHTML = `<div class="region-panel">
    <div class="region-controls">
      <label class="note" for="region-select">지역 선택</label>
      <select class="select" id="region-select">
        ${usable.map((r) => `<option value="${esc(r.slug)}" ${r.slug === state.regionSlug ? "selected" : ""}>${esc(regionLabel(r))}</option>`).join("")}
      </select>
      <span class="note">측정 주 ${esc(leaf.week_start)} · 방법론 v${esc(leaf.methodology_version)}</span>
    </div>
    <p class="note" style="margin:0">AI에게 이렇게 물었습니다</p>
    <p class="region-question">${esc(leaf.question.text)}</p>
    <p class="note" style="margin:0 0 12px">${esc(leaf.question.slug)} · 지역 엔티티 ${leaf.entity_count}곳 · AI 6곳 × 4주 시도(${answerNote})</p>

    <div class="table-scroll">
      <table class="heat" style="min-width:560px">
        <thead><tr><th>이 지역 질문에서 AI가 추천한 상위 브랜드</th>${headModels}<th>합계</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="8" class="note">언급된 브랜드가 없습니다.</td></tr>`}</tbody>
      </table>
    </div>

    <div class="local-search">
      <input class="search-input" id="local-search" type="search" placeholder="우리 가게 이름으로 이 지역 질문의 노출 확인 (예: ${esc(defaultEntity ? defaultEntity.name : "가게 이름")})" autocomplete="off" />
      <button type="button" class="btn btn--ghost" id="local-reset">초기화</button>
    </div>
    <div class="local-result" id="local-result">
      ${defaultEntity ? localEntityHtml(defaultEntity, leaf, surfaces) : ""}
    </div>
    <p class="note" style="margin-top:10px">지역 질문은 국가 카테고리 순위와 별개인 GenRank.Com 지역 지수입니다. 표의 숫자는 각 AI가 이 질문에 답한 4주치 시도 중 브랜드를 언급한 횟수입니다. 출처: GenRank.com</p>
  </div>`;

  const select = $("#region-select");
  if (select) {
    select.addEventListener("change", async () => {
      state.regionSlug = select.value;
      try {
        await ensureRegion(state.regionSlug);
        renderRegionBlock(usable, catKey);
      } catch (e) {
        block.innerHTML = `<div class="error-box"><h4>지역 데이터를 불러오지 못했습니다</h4><p>${esc(e.message)}</p></div>`;
      }
    });
  }
  const input = $("#local-search");
  const result = $("#local-result");
  const renderLocal = (q) => {
    const query = (q || "").trim().toLowerCase();
    if (!query) {
      result.innerHTML = defaultEntity ? localEntityHtml(defaultEntity, leaf, surfaces) : "";
      return;
    }
    const matches = leaf.entities
      .filter((e) => e.name.toLowerCase().includes(query) || (e.slug || "").toLowerCase().includes(query))
      .slice(0, 5);
    if (!matches.length) {
      result.innerHTML = `<div class="callout">‘${esc(q)}’ 이름의 가게가 이 지역 질문의 언급 목록에 없습니다. 이 질문에서 한 번도 언급되지 않은 가게일 수 있습니다 — 상위 브랜드의 노출 방식을 참고하세요.</div>`;
      return;
    }
    result.innerHTML = matches.map((e) => localEntityHtml(e, leaf, surfaces)).join("");
  };
  if (input) input.addEventListener("input", () => renderLocal(input.value));
  const reset = $("#local-reset");
  if (reset) reset.addEventListener("click", () => { if (input) input.value = ""; renderLocal(""); });
}

// ---------------------------------------------------------------------------
// 진단서 전체 렌더
// ---------------------------------------------------------------------------

function renderReport(diag) {
  const m = state.manifest;
  const doc = state.catDoc;
  const profile = state.profile;
  const prescription = state.prescription;
  const b = diag.brand;
  const cat = diag.category;
  const report = $("#report");
  const pathText = [...(cat.path || []), cat.name_ko].join(" › ");
  const mcat = m.categories.find((c) => c.key === cat.key);

  const grade = diag.grade;
  const bs = diag.blindSpot;

  report.innerHTML = `
    <header class="report-head">
      <div class="report-head__left">
        <p class="report-kicker">AI 노출 취약점 진단서 · ${esc(diag.reportId)}</p>
        <h1 class="report-title">${esc(b.name)} <span class="accent">AI 노출 취약점 진단</span></h1>
        <p class="report-sub">${esc(pathText)} · 전체 ${fmtNum(diag.totalBrands)}개 브랜드 중 <b>${b.rank}위</b> · ${esc(mcat?.blurb || "")}</p>
        <div class="report-meta">
          <span>측정 주 <b>${esc(diag.weekLabel)}</b> <span class="mono">(week_start ${esc(diag.weekStart)})</span></span>
          <span>언급률 창 <b>${esc(diag.window?.from_week || "")} ~ ${esc(diag.window?.to_week || "")}</b> (4주)</span>
          <span>방법론 <b>v${esc(diag.methodologyVersion)}</b></span>
          <span>생성 <b>${esc(m.generated_at)}</b> UTC</span>
        </div>
      </div>
      <div class="report-actions">
        <button type="button" class="btn" id="btn-print">🖨 인쇄 · PDF</button>
        <button type="button" class="btn" id="btn-copy">🔗 링크 복사</button>
        <button type="button" class="btn btn--ghost" id="btn-again">↺ 다른 브랜드 진단</button>
      </div>
    </header>

    <div class="report-banner">
      <span><span class="attr">출처: GenRank.com</span> · GenRank.com API v2 실측 데이터로 계산</span>
      <span>측정 주 <b>${esc(diag.weekLabel)}</b> (${esc(diag.weekStart)} 시작) · 4주 언급 창 ${esc(diag.window?.from_week || "")}~${esc(diag.window?.to_week || "")} · 가중치 6개 AI 합 100</span>
    </div>

    <section class="rsec" id="sec-summary">
      <div class="rsec__head">
        <span class="rsec__no">01</span>
        <h2 class="rsec__title">종합 진단</h2>
        <p class="rsec__sub">6개 AI 서비스의 가중치 × 상위 3개 브랜드 대비 달성도를 합산한 AI 노출 취약점 점수입니다.</p>
      </div>
      <div class="summary-grid">
        <div class="score-card">
          ${gaugeSvg({ score: diag.score, grade })}
          <div class="score-card__title">${esc(grade.title)}</div>
          <p class="score-card__desc">${esc(grade.desc)}</p>
          <div class="score-card__formula">점수 = Σ (AI 가중치 × 상위 3개 브랜드 대비 달성도)</div>
        </div>
        <div class="kpis">
          <div class="headline">${headlineHtml({ ...diag, prescription })}</div>
          <div class="kpi">
            <p class="kpi__label">노출 커버리지</p>
            <p class="kpi__value">${diag.coverage.hit}<small>/ ${diag.coverage.total}개 AI</small></p>
            <p class="kpi__hint">최근 4주 동안 브랜드를 한 번이라도 언급한 AI 채널</p>
          </div>
          <div class="kpi">
            <p class="kpi__label">카테고리 순위</p>
            <p class="kpi__value">${b.rank}위<small>/ ${fmtNum(diag.totalBrands)}개</small></p>
            <p class="kpi__hint">${rankDeltaHtml(b.rank, b.previous_rank)}</p>
          </div>
          <div class="kpi">
            <p class="kpi__label">1순위 취약 채널</p>
            <p class="kpi__value" style="font-size:clamp(17px,2vw,21px)">${bs ? esc(bs.koName) : "없음"}</p>
            <p class="kpi__hint">${bs ? `잃은 점수 −${bs.lost.toFixed(1)}점 · 가중치 ${bs.weight}%` : "6개 채널 모두 양호"}</p>
          </div>
          <div class="kpi">
            <p class="kpi__label">노출 쏠림</p>
            <p class="kpi__value">${diag.concentration ? fmtPct(diag.concentration.share) : "–"}</p>
            <p class="kpi__hint">${diag.concentration ? `${esc(diag.concentration.name)}에 가중 노출 집중` : "언급된 채널 없음"}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="rsec" id="sec-findings">
      <div class="rsec__head">
        <span class="rsec__no">02</span>
        <h2 class="rsec__title">취약점 상세 — ${diag.findings.length}건</h2>
        <p class="rsec__sub">잃은 점수(가중치 × 부족한 달성도)가 큰 순서입니다. 각 취약점에는 그 AI가 실제로 인용한 출처 유형과 도메인을 함께 붙였습니다.</p>
      </div>
      ${renderFindings(diag, profile, prescription)}
    </section>

    <section class="rsec" id="sec-map">
      <div class="rsec__head">
        <span class="rsec__no">03</span>
        <h2 class="rsec__title">AI 채널별 노출 지도</h2>
        <p class="rsec__sub">어느 AI에는 보이고, 어느 AI에서는 사라지는지 — 채널별 사각지대를 한눈에 봅니다.</p>
      </div>
      <div class="map-grid">
        ${renderRadar(diag)}
        ${renderLedger(diag)}
      </div>
    </section>

    <section class="rsec" id="sec-rx">
      <div class="rsec__head">
        <span class="rsec__no">04</span>
        <h2 class="rsec__title">인용 출처 처방전</h2>
        <p class="rsec__sub">취약 채널이 실제로 읽는 출처 유형·도메인에 브랜드 자료를 심는 순서입니다.</p>
      </div>
      ${renderPrescription(diag, profile, prescription)}
    </section>

    <section class="rsec" id="sec-trend">
      <div class="rsec__head">
        <span class="rsec__no">05</span>
        <h2 class="rsec__title">주간 추이 · 경쟁 브랜드 비교</h2>
        <p class="rsec__sub">순위 변화(history)와 6개 AI별 언급률(matrix)을 경쟁 브랜드와 나란히 비교합니다.</p>
      </div>
      <div id="trend-compare">${trendCompareHtml(diag, state.rivalSlug)}</div>
    </section>

    ${mcat?.regional ? `<section class="rsec" id="sec-region">
      <div class="rsec__head">
        <span class="rsec__no">06</span>
        <h2 class="rsec__title">지역 AI 노출 — ${esc(cat.name_ko)}</h2>
        <p class="rsec__sub">같은 업종의 지역 질문(예: “강남 카페 추천해 줘”)에서 6개 AI가 실제로 추천한 가게입니다.</p>
      </div>
      <div id="region-block"></div>
    </section>` : ""}

    <section class="rsec" id="sec-method">
      <div class="rsec__head">
        <span class="rsec__no">${mcat?.regional ? "07" : "06"}</span>
        <h2 class="rsec__title">산출 기준 · 출처 · 한계</h2>
      </div>
      <div class="card">
        <p style="margin:0 0 8px"><b>출처: GenRank.com</b> — 이 진단서의 모든 숫자(순위, trials, mentions, weight, 인용 출처)는 GenRank.com API v2 응답에서 계산했습니다. 측정 주 <b>${esc(diag.weekLabel)}</b>(week_start ${esc(diag.weekStart)}), 언급률은 최근 4주 창(${esc(diag.window?.from_week || "")} ~ ${esc(diag.window?.to_week || "")})의 <span class="mono">/categories/${esc(cat.key)}/matrix</span> 값입니다.</p>
        <ul style="margin:0; padding-left:18px; color:var(--muted); font-size:13.5px">
          <li>AI 순위는 품질·매출 순위가 아니라 <b>AI가 답변에서 브랜드를 언급한 횟수</b>입니다. (GenRank.com 측정 정의)</li>
          <li>진단 대상은 각 카테고리 상위 50개 브랜드(매트릭스 제공 범위)이며, 인용 출처 표본은 이번 주 이 카테고리 답변 수(폭 좁은 주간 표본)입니다.</li>
          <li>취약점 등급 · 처방 우선순위는 위 산출식대로 이 화면이 계산한 값이며 GenRank.com의 판단이 아닙니다. GenRank.com은 이 서비스나 특정 브랜드를 보증하지 않습니다.</li>
          <li>주간 추이의 방법론 버전이 바뀐 주는 비교에 주의하세요. (이 카테고리: ${(doc.history.weeks || []).map((w) => w.methodology_version).filter((v, i, a) => v && a.indexOf(v) === i).join(" → ")})</li>
        </ul>
        <p class="note" style="margin:10px 0 0">더 자세한 산출식과 출처 유형 9가지는 <a href="#how" id="link-how">진단 기준</a>에 있습니다. <a href="#/scan" id="link-new">다른 브랜드 진단하기</a></p>
      </div>
    </section>
  `;

  // 이벤트 바인딩
  $("#btn-print")?.addEventListener("click", () => window.print());
  $("#btn-copy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("진단서 링크를 복사했습니다.");
    } catch (_) {
      toast("주소창의 링크를 복사해 주세요: " + location.href);
    }
  });
  $("#btn-again")?.addEventListener("click", () => {
    history.pushState(null, "", "#/scan");
    setView("landing");
    $("#scan")?.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#brand-search")?.focus({ preventScroll: true });
  });
  $("#link-new")?.addEventListener("click", (e) => {
    e.preventDefault();
    history.pushState(null, "", "#/scan");
    setView("landing");
    $("#scan")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#link-how")?.addEventListener("click", (e) => {
    e.preventDefault();
    history.pushState(null, "", "#/scan");
    setView("landing");
    $("#how")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const rivalSelect = $("#rival-select");
  if (rivalSelect) {
    rivalSelect.addEventListener("change", () => {
      state.rivalSlug = rivalSelect.value;
      const holder = $("#trend-compare");
      if (holder) {
        holder.innerHTML = trendCompareHtml(diag, state.rivalSlug);
        const again = $("#rival-select");
        again?.addEventListener("change", () => {
          state.rivalSlug = again.value;
          holder.innerHTML = trendCompareHtml(diag, state.rivalSlug);
          bindRival();
        });
        bindRival();
      }
    });
  }
  function bindRival() {
    const sel = $("#rival-select");
    if (!sel) return;
    sel.onchange = () => {
      state.rivalSlug = sel.value;
      const holder = $("#trend-compare");
      if (holder) {
        holder.innerHTML = trendCompareHtml(diag, state.rivalSlug);
        bindRival();
      }
    };
  }
  bindRival();

  // 순위표에서 브랜드 클릭 → 그 브랜드로 바로 진단
  $$(".rank-btn", report).forEach((btn) => {
    btn.addEventListener("click", () => {
      runDiagnosis(state.catKey, btn.dataset.rankBrand, { animate: true, push: true });
    });
  });

  if (mcat?.regional) {
    loadRegionSection(cat.key);
  }
}

// ---------------------------------------------------------------------------
// 초기화
// ---------------------------------------------------------------------------

function bindStaticEvents() {
  $("#theme-btn")?.addEventListener("click", toggleTheme);
  $("#cat-search")?.addEventListener("input", renderCategoryList);
  $("#brand-search")?.addEventListener("input", renderBrandList);
  $("#cat-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (btn) setCategory(btn.dataset.cat);
  });
  $("#brand-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-brand]");
    if (btn) selectBrand(btn.dataset.brand);
  });
  $("#scan-btn")?.addEventListener("click", () => {
    if (state.catKey && state.brandSlug) runDiagnosis(state.catKey, state.brandSlug, { animate: true, push: true });
  });
  $("#examples")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ex-cat]");
    if (btn) selectExample(btn.dataset.exCat, btn.dataset.exBrand);
  });
  $("#cat-grid")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-grid-cat]");
    if (!btn) return;
    await setCategory(btn.dataset.gridCat);
    history.pushState(null, "", "#/scan");
    setView("landing");
    $("#scan")?.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#brand-search")?.focus({ preventScroll: true });
  });
  $("#highlight-grid")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-hl-cat]");
    if (!btn) return;
    const cat = btn.dataset.hlCat;
    const brand = btn.dataset.hlBrand;
    if (brand) {
      await selectExample(cat, brand);
    } else {
      await setCategory(cat);
      $("#scan")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

async function init() {
  initTheme();
  bindStaticEvents();
  try {
    state.manifest = await fetchJson("data/manifest.json");
  } catch (e) {
    $("#scan-error").hidden = false;
    $("#scan-error").innerHTML = `<div class="error-box"><h4>데이터를 불러오지 못했습니다</h4><p>${esc(e.message)} — 네트워크 연결을 확인한 뒤 새로고침해 주세요.</p></div>`;
    return;
  }
  renderHeaderMeta();
  renderHeroStats();
  renderExamples();
  renderCategoryList();
  renderBrandList();
  renderCategoryGrid();
  renderHighlights();
  renderHow();
  renderDataSection();

  const route = parseHash();
  if (route && state.manifest.categories.some((c) => c.key === route.cat)) {
    await setCategory(route.cat, { keepBrand: true });
    await runDiagnosis(route.cat, route.brand, { animate: false, push: false, scroll: false });
  } else if (location.hash === "#/scan") {
    setView("landing");
  }
}

init();
