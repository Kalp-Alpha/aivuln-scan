// charts.js — 의존성 없는 SVG 차트 (게이지 · 레이더 · 추이 라인)
// 모든 차트는 GenRank API에서 계산한 값만 그린다.

const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const PALETTE = ["#38bdf8", "#94a3b8", "#a78bfa", "#2dd4bf", "#f59e0b", "#f472b6"];

export function chartColor(i) {
  return PALETTE[i % PALETTE.length];
}

/** 원형 게이지: 종합 취약점 점수 (0~100) */
export function gaugeSvg({ score, grade, label = "종합 취약점 점수" }) {
  const value = Math.max(0, Math.min(100, score));
  return `
  <svg class="gauge" viewBox="0 0 240 240" role="img" aria-label="${esc(label)} ${value}점, 등급 ${esc(grade.id)} ${esc(grade.label)}">
    <circle cx="120" cy="120" r="96" class="gauge-track" fill="none" stroke-width="16" />
    <circle cx="120" cy="120" r="96" class="gauge-value" fill="none" stroke-width="16"
      pathLength="100" stroke-dasharray="${value} 100" stroke-linecap="round"
      stroke="${grade.color}" transform="rotate(-90 120 120)" />
    <text x="120" y="120" text-anchor="middle" class="gauge-score" fill="currentColor">${value % 1 === 0 ? value : value.toFixed(1)}</text>
    <text x="120" y="142" text-anchor="middle" class="gauge-of" fill="currentColor">/ 100점</text>
    <g transform="translate(120 170)">
      <rect x="-38" y="-15" width="76" height="30" rx="15" fill="${grade.color}" opacity="0.18" />
      <text x="0" y="5" text-anchor="middle" class="gauge-grade" fill="${grade.color}">등급 ${esc(grade.id)} · ${esc(grade.label)}</text>
    </g>
  </svg>`;
}

/**
 * 레이더 차트: AI 채널별 '상위 3개 브랜드 대비 달성도'(0~100%)
 * axes: [{ label, sub, value (0..1), valueText }]
 */
export function radarSvg(axes) {
  const cx = 200;
  const cy = 190;
  const R = 112;
  const n = axes.length;
  const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i, r) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
  const poly = (rs) =>
    rs
      .map((r, i) => {
        const [x, y] = pt(i, r);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon points="${poly(Array(n).fill(R * k))}" class="radar-ring" />`).join("");
  const spokes = axes
    .map((_, i) => {
      const [x, y] = pt(i, R);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="radar-spoke" />`;
    })
    .join("");

  const values = axes.map((a) => Math.max(0, Math.min(1, a.value ?? 0)));
  const brandPoints = poly(values.map((v) => Math.max(v * R, v > 0 ? 3 : 0)));
  void brandPoints;
  const brandPoly = poly(values.map((v) => R * v));

  const dots = axes
    .map((a, i) => {
      const v = values[i];
      const [x, y] = pt(i, R * v);
      const color = v === 0 ? "#ef4444" : v < 0.5 ? "#fb923c" : v < 0.85 ? "#f59e0b" : "#22c55e";
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${v === 0 ? 4.5 : 3.6}" fill="${color}" stroke="var(--surface,#0f172a)" stroke-width="1.5"><title>${esc(a.label)} · 달성도 ${esc(a.valueText)}</title></circle>`;
    })
    .join("");

  const labels = axes
    .map((a, i) => {
      const ang = angle(i);
      const lx = cx + Math.cos(ang) * (R + 22);
      const ly = cy + Math.sin(ang) * (R + 22);
      const cos = Math.cos(ang);
      const anchor = cos > 0.25 ? "start" : cos < -0.25 ? "end" : "middle";
      const dyMain = Math.sin(ang) > 0.6 ? 16 : Math.sin(ang) < -0.6 ? -8 : 0;
      return `
        <text x="${lx.toFixed(1)}" y="${(ly + dyMain).toFixed(1)}" text-anchor="${anchor}" class="radar-label">${esc(a.label)}</text>
        <text x="${lx.toFixed(1)}" y="${(ly + dyMain + 14).toFixed(1)}" text-anchor="${anchor}" class="radar-sublabel">${esc(a.sub)}</text>`;
    })
    .join("");

  return `
  <svg class="radar" viewBox="-34 -26 468 430" role="img" aria-label="AI 채널별 노출 달성도 레이더 차트" style="overflow:visible">
    ${rings}${spokes}
    <polygon points="${brandPoly}" class="radar-area" />
    ${dots}${labels}
    <text x="${cx}" y="${cy + 4}" text-anchor="middle" class="radar-center">상위 3개</text>
    <text x="${cx}" y="${cy + 18}" text-anchor="middle" class="radar-center">브랜드 대비</text>
  </svg>`;
}

/**
 * 주간 순위 추이 라인 차트 (1위가 위)
 * series: [{ name, color, width?, dash?, points:[{week, rank|null}] }]
 */
export function trendSvg({ weeks, series }) {
  const W = 660;
  const H = 280;
  const m = { left: 46, right: 18, top: 16, bottom: 34 };
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const n = weeks.length;
  if (!n) return "";

  const allRanks = series.flatMap((s) => s.points.map((p) => p.rank)).filter((r) => r != null);
  const maxRank = Math.max(10, ...allRanks, 1);
  const minRank = 1;
  const x = (i) => (n === 1 ? m.left + plotW / 2 : m.left + (i * plotW) / (n - 1));
  const y = (rank) => m.top + ((rank - minRank) / Math.max(1, maxRank - minRank)) * plotH;

  const step = Math.max(1, Math.ceil((maxRank - minRank) / 4));
  const ticks = [];
  for (let t = 1; t <= maxRank; t += step) ticks.push(t);
  if (ticks[ticks.length - 1] !== maxRank) ticks.push(maxRank);

  const grid = ticks
    .map((t) => `<line x1="${m.left}" y1="${y(t).toFixed(1)}" x2="${W - m.right}" y2="${y(t).toFixed(1)}" class="trend-grid" /><text x="${m.left - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" class="trend-tick">${t}위</text>`)
    .join("");

  const xLabels = weeks
    .map((w, i) => {
      if (n > 8 && i % 2 === 1 && i !== n - 1) return "";
      const [, mm, dd] = w.split("-");
      return `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="trend-tick">${Number(mm)}/${Number(dd)}</text>`;
    })
    .join("");

  const lines = series
    .map((s) => {
      let d = "";
      let open = false;
      s.points.forEach((p, i) => {
        if (p.rank == null) {
          open = false;
          return;
        }
        d += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(p.rank).toFixed(1)} `;
        open = true;
      });
      const dots = s.points
        .map((p, i) => {
          if (p.rank == null) return "";
          return `<circle cx="${x(i).toFixed(1)}" cy="${y(p.rank).toFixed(1)}" r="${s.width > 2.4 ? 4 : 3}" fill="${s.color}" stroke="var(--surface,#0f172a)" stroke-width="1.3"><title>${esc(s.name)} · ${esc(p.week)} 주 · ${p.rank}위</title></circle>`;
        })
        .join("");
      const last = [...s.points].reverse().find((p) => p.rank != null);
      const lastIdx = last ? s.points.lastIndexOf(last) : -1;
      const endLabel =
        s.endLabel !== false && last && lastIdx >= 0
          ? `<text x="${(x(lastIdx) + (lastIdx === n - 1 ? 8 : 0)).toFixed(1)}" y="${(y(last.rank) - 8).toFixed(1)}" text-anchor="${lastIdx === n - 1 ? "end" : "middle"}" class="trend-endlabel" fill="${s.color}">${esc(s.name)} ${last.rank}위</text>`
          : "";
      return `<path d="${d.trim()}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? 'stroke-dasharray="5 5"' : ""} stroke-linejoin="round" stroke-linecap="round" />${dots}${endLabel}`;
    })
    .join("");

  return `
  <svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="주간 순위 추이 라인 차트">
    ${grid}${xLabels}${lines}
  </svg>`;
}
