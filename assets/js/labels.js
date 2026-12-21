// labels.js — 화면에 쓰는 한국어 문구와 표기 사전

export const ATTRIBUTION = "출처: GenRank.com";
export const SOURCE_URL = "https://www.genrank.com";
export const REPO_URL = "https://github.com/Kalp-Alpha/aivuln-scan";

/** 6개 AI 서비스의 한국어 표시 이름 (API의 name 필드는 그대로 툴팁에 함께 보여 준다) */
export const SURFACE_NAMES = {
  "openai/gpt-6-luna": { ko: "GPT-6 Luna", tag: "OpenAI · 챗GPT 계열" },
  "serpapi/naver-ai-overview": { ko: "네이버 AI 브리핑", tag: "네이버 검색 AI 요약" },
  "anthropic/claude-haiku-5.5": { ko: "Claude Haiku 5.5", tag: "Anthropic" },
  "google/gemini-3.5-flash-lite": { ko: "Gemini 3.5 Flash-Lite", tag: "Google 제미나이" },
  "serpapi/google-ai-overview": { ko: "구글 AI 개요", tag: "Google AI Overviews" },
  "serpapi/naver-ai-mode": { ko: "네이버 AI탭", tag: "네이버 대화형 검색" },
};

export function surfaceKo(modelId, fallback) {
  return SURFACE_NAMES[modelId]?.ko || fallback || modelId;
}

/** 한국어 조사 선택: josa("네이버 AI 브리핑", "은/는") → "은", josa("스타벅스", "을/를") → "를" */
export function josa(word, pair) {
  const [withBatchim, withoutBatchim] = String(pair).split("/");
  const s = String(word ?? "").trim();
  if (!s) return withoutBatchim || withBatchim || "";
  const code = s.charCodeAt(s.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 === 0 ? withoutBatchim : withBatchim;
  }
  return withoutBatchim || withBatchim || ""; // 영문·숫자 등은 받침 없는 쪽으로
}

export function surfaceTag(modelId) {
  return SURFACE_NAMES[modelId]?.tag || "";
}

/** 등급: AI 노출 취약점 종합점수(0~100) 구간 */
export const GRADES = [
  { min: 90, id: "A", label: "우수", title: "AI 방어 양호", color: "#22c55e", desc: "6개 AI 채널 전반에 고르게 노출되고 있습니다." },
  { min: 70, id: "B", label: "양호", title: "경미한 취약점", color: "#84cc16", desc: "대체로 노출되지만 일부 채널에 갭이 있습니다." },
  { min: 45, id: "C", label: "주의", title: "채널 편중·사각지대", color: "#f59e0b", desc: "강한 채널과 비어 있는 채널의 격차가 큽니다." },
  { min: 20, id: "D", label: "취약", title: "대부분의 AI에서 미약", color: "#fb923c", desc: "6개 AI 중 대부분이 브랜드를 거의 언급하지 않습니다." },
  { min: -1, id: "F", label: "심각", title: "AI 검색에서 실종", color: "#ef4444", desc: "AI 검색에서 브랜드를 찾기가 거의 불가능한 상태입니다." },
];

export function gradeOf(score) {
  return GRADES.find((g) => score >= g.min) || GRADES[GRADES.length - 1];
}

export const SEVERITIES = {
  critical: { label: "심각", color: "#ef4444" },
  high: { label: "높음", color: "#fb923c" },
  medium: { label: "중간", color: "#f59e0b" },
  low: { label: "낮음", color: "#94a3b8" },
};

/** GenRank.com 인용 출처 유형 9가지와 처방 플레이북 */
export const SOURCE_TYPES = {
  portal: {
    label: "포털",
    color: "#4f8cff",
    summary: "네이버·다음 같은 포털의 블로그·지식iN·뉴스 채널",
    actions: [
      "네이버 블로그·지식iN에 '업종 + 브랜드' 질문에 답하는 정보성 콘텐츠를 발행하세요.",
      "포털 프로필·스마트플레이스 정보를 최신 상태로 정비하세요.",
      "다음·네이트 뉴스 등 포털 뉴스 채널에 브랜드 소식이 실리도록 보도자료를 보내세요.",
    ],
  },
  social: {
    label: "소셜",
    color: "#ec4899",
    summary: "인스타그램·유튜브·틱톡 등 소셜 채널",
    actions: [
      "유튜브·인스타그램에 브랜드가 직접 등장하는 공개 영상·릴스를 꾸준히 올리세요.",
      "제품명·업종 키워드를 영상 제목과 설명에 자연스럽게 담으세요.",
      "인플루언서 협업 콘텐츠가 공개 상태로 남도록 하세요.",
    ],
  },
  community: {
    label: "커뮤니티",
    color: "#a855f7",
    summary: "네이버 카페·다음 카페·디시인사이드·레딧 등",
    actions: [
      "실제 사용 경험이 담긴 후기·추천 글이 커뮤니티에 쌓이도록 체험단·입소문을 설계하세요.",
      "업종별 카페의 '추천 디렉토리' 글에 브랜드가 소개될 근거 자료를 제공하세요.",
      "부정적 질문(가격·환불·부작용)에 답하는 공식 안내를 커뮤니티에 게시하세요.",
    ],
  },
  directory: {
    label: "디렉토리",
    color: "#14b8a6",
    summary: "네이버 플레이스·카카오맵·화해·다이닝코드 등 목록·리뷰 서비스",
    actions: [
      "네이버 플레이스·카카오맵·구글 비즈니스 프로필의 정보와 사진을 최신으로 유지하세요.",
      "월별 리뷰 수와 답글 응답률을 관리해 목록 안에서의 순위를 높이세요.",
      "업종 전문 플랫폼(화해·다이닝코드·굿닥 등)에도 매장·제품 정보를 등록하세요.",
    ],
  },
  shopping: {
    label: "쇼핑",
    color: "#f97316",
    summary: "스마트스토어·쿠팡·네이버 쇼핑·올리브영 온라인몰 등",
    actions: [
      "스마트스토어·쿠팡·네이버 쇼핑 상품 페이지의 제목·속성·카테고리를 정확히 채우세요.",
      "상품 리뷰 수와 평점을 늘리고, 상세 페이지에 비교표·FAQ를 넣으세요.",
      "주요 커머스의 기획전·브랜드관에 입점해 노출을 확보하세요.",
    ],
  },
  media: {
    label: "언론·미디어",
    color: "#eab308",
    summary: "뉴스 기사·인터뷰·매거진",
    actions: [
      "수치와 스토리가 담긴 보도자료를 매체에 배포하세요.",
      "업종 전문 매거진(뷰티·식음료·테크)에 인터뷰·칼럼을 제안하세요.",
      "수상·인증·투자 소식을 기사화해 신뢰할 수 있는 출처를 쌓으세요.",
    ],
  },
  reference: {
    label: "백과·참조",
    color: "#38bdf8",
    summary: "위키백과·나무위키 등 참조 문서",
    actions: [
      "브랜드·제품의 기본 정보(창립·주요 제품·연혁)가 정리된 백과 항목을 보강하세요.",
      "위키 문서는 출처 있는 중립 서술로만 작성하세요.",
    ],
  },
  public: {
    label: "공공·기관",
    color: "#10b981",
    summary: "정부·지자체·공공기관·협회 문서",
    actions: [
      "인증·수상·정부 지원사업·협회 등록 사실을 공공기관 페이지에서 확인하세요.",
      "지자체·산하기관의 소개 자료에 브랜드가 등재되도록 신청하세요.",
    ],
  },
  other: {
    label: "브랜드 공식 사이트·기타",
    color: "#94a3b8",
    summary: "공식 홈페이지, 브랜드 블로그, 뉴스레터 등 기타 웹 문서",
    actions: [
      "공식 홈페이지에 '누가·무엇을·어디서'를 답하는 제품 페이지·FAQ·가격표를 만들고 구조화 데이터(schema.org)를 넣으세요.",
      "브랜드 자체 웹사이트의 페이지 제목·설명에 업종과 제품명을 분명히 적으세요.",
      "랜딩 페이지를 검색엔진이 읽을 수 있게 SSR·정적 HTML로 제공하세요.",
    ],
  },
};

export const SOURCE_TYPE_ORDER = ["portal", "social", "community", "directory", "shopping", "media", "reference", "public", "other"];

export const HOW_SCORE_WORKS = [
  {
    step: "1",
    title: "6개 AI의 가중치를 읽습니다",
    body: "GenRank.com은 6개 AI 서비스마다 가중치(weight)를 정합니다. GPT-6 Luna 25%, 네이버 AI 브리핑 23%, Claude Haiku 5.5 19%, Gemini 3.5 Flash-Lite 16%, 구글 AI 개요 9%, 네이버 AI탭 8% — 합이 100점입니다.",
  },
  {
    step: "2",
    title: "AI별 언급률을 계산합니다",
    body: "각 AI가 최근 4주 동안 이 카테고리 질문에 답한 횟수(trials) 중 내 브랜드를 언급한 횟수(mentions)로 언급률(mentions ÷ trials)을 냅니다. GenRank API의 /matrix 값 그대로입니다.",
  },
  {
    step: "3",
    title: "상위 3개 브랜드와 격차를 봅니다",
    body: "AI별로 상위 3개 브랜드의 최고 언급률을 '벤치마크'로 잡고, 내 브랜드 언급률이 그중 몇 %인지 달성도(coverage)를 계산합니다. 벤치마크가 0이면 전체 브랜드 최고치를 씁니다.",
  },
  {
    step: "4",
    title: "가중 합산 → 종합점수와 취약점",
    body: "종합점수 = Σ (가중치 × 달성도). 잃은 점수 = 가중치 × (1 − 달성도)가 가장 큰 AI 채널이 1순위 취약점이 됩니다. 잃은 점수가 15점 이상이면 '심각', 8점 이상 '높음', 3점 이상 '중간', 그 미만 '낮음'입니다.",
  },
  {
    step: "5",
    title: "인용 출처로 처방을 만듭니다",
    body: "취약한 AI가 이 카테고리에서 실제로 인용한 출처 유형(/citations의 types·domains)을 가중치와 곱해 우선순위를 매기고, 그 AI가 내주는 출처 유형과 도메인을 그대로 보여 줍니다. 지금 그 채널이 읽고 있는 곳에 내 브랜드의 자료가 있는가를 보는 것입니다.",
  },
];
