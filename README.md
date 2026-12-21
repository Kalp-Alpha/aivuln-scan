# AIVuln Scan — AI 노출 취약점 진단서

**브랜드 마케터·자영업자·창업자가 "우리 브랜드/가게가 왜 ChatGPT·네이버 AI 브리핑·Claude·Gemini 추천에 안 나오는지" 궁금할 때, 업종과 브랜드를 고르는 30초로 6개 AI 채널별 AI 노출 취약점과 인용 출처 기반 보완 처방전을 받는 웹 서비스입니다.**

지금은 ChatGPT·네이버 AI·Gemini에게 "○○ 추천해 줘"를 하나씩 물어보고, 마케팅 대행사에 AI 노출 점검을 의뢰하거나(수백만 원·수주 소요), 검색이론(SEO/GEO) 자료를 읽으며 추측해야 합니다. AIVuln Scan은 GenRank.com이 매주 6개 AI 서비스에 같은 질문을 묻고 답변 속 브랜드 언급을 센 실측 데이터(API v2)로 **① 어느 AI에 얼마나 노출되는지(종합점수·등급)** → **② 어느 채널이 사각지대인지(취약점 목록)** → **③ 그 AI가 실제로 인용하는 출처 유형·도메인이 어디인지(처방전)** 를 한 장의 진단서로 보여 줍니다. 브랜드 담당자가 다시 열 이유도 화면에 있습니다 — 측정 주가 바뀌면(매주 월요일 자동 갱신) 순위 변동·취약 채널의 변화를 같은 진단서로 재확인할 수 있습니다.

- **배포 주소 (GitHub Pages):** https://kalp-alpha.github.io/aivuln-scan/
- **저장소:** https://github.com/Kalp-Alpha/aivuln-scan
- **데이터 출처:** GenRank.com API v2 (`https://www.genrank.com/api/v2`) · **출처: GenRank.com**
- **측정 주:** 2026-52 주 (`week_start` 2026-12-20) — 화면 상단·진단서·모든 표에 표기

---

## 30초 사용법

1. 배포 주소를 엽니다. 첫 화면이 "업종 선택 → 브랜드 선택 → 취약점 진단 시작" 콘솔입니다.
2. 업종(30개 중)과 브랜드(각 업종 상위 50개)를 검색해 고르거나, 예시 칩(`☕ 카페 · 스타벅스`, `💇 미용실 · 차홍룸`, `💳 신용카드 · 롯데카드 디지로카 London`, `🍔 외식 프랜차이즈 · 맥도날드`)을 누릅니다.
3. 6개 AI를 순차 점검하는 스캔 화면(1.5초) 뒤 **진단서** 가 열립니다.

진단서 구성 (모두 실제 데이터에서 계산·렌더링):

| 번호 | 섹션 | 내용 |
|---|---|---|
| 01 | 종합 진단 | 원형 게이지(0~100점) · 등급(A~F) · 노출 커버리지(n/6 AI) · 카테고리 순위와 지난주 대비 · 1순위 취약 채널 · 노출 쏠림 · 한 줄 요약 |
| 02 | 취약점 상세 | `VULN-01…` 취약 항목: 심각도(심각/높음/중간/낮음) · 근거(trials 중 mentions, 언급률, 상위 3개 브랜드 최고치, 달성도) · 채널 내 순위 · 잃은 점수 · 그 채널이 실제로 인용한 출처 유형·도메인 미리보기 |
| 03 | AI 채널별 노출 지도 | 6축 레이더 차트(상위 3개 브랜드 대비 달성도) + 채널별 바·수치(언급 횟수, 언급률, 벤치마크, 채널 내 순위) |
| 04 | 인용 출처 처방전 | **처방 우선순위 TOP 4** — `잃은 점수 × 취약 채널의 출처 유형 인용 비중`으로 정렬한 액션 카드(유형별 실행 체크리스트) + AI 채널별 인용 출처 구성 막대 + 취약 채널이 실제로 인용한 도메인 표(예시 페이지 링크) |
| 05 | 주간 추이 · 경쟁 비교 | 주간 순위 추이 라인(최근 9~10개 측정 주, 방법론 버전 표기) · 경쟁 브랜드 선택 비교 히트맵(6개 AI별 언급률) · 상위 10위 순위표(누르면 그 브랜드로 바로 진단) |
| 06 | 지역 AI 노출 | 지역 질문이 있는 5개 업종(카페·스터디카페·미용실·치과·헬스장)에서 8개 지역 선택 → "강남 카페 추천해 줘" 같은 지역 질문의 6개 AI 추천 상위 가게 표 + **내 가게 이름 검색** 으로 지역 노출 확인 |
| 07 | 산출 기준·출처·한계 | 산출식, 데이터 출처(`출처: GenRank.com`), 측정 주, 표본 한계, GenRank.com 비보증 고지 |

그 밖에:

- **랜딩 「이번 주 AI 편향 하이라이트」**: 6개 AI가 서로 다른 1위를 꼽은 업종 TOP 3 (예: `헤어케어`는 6곳이 5갈래 1위). 카드를 누르면 그 업종 1위 브랜드로 바로 진단.
- **진단서 링크 공유**: `…/#/scan/{카테고리}/{브랜드}` 형태로 해시에 저장돼 새로고침·공유·뒤로가기가 동작합니다.
- **인쇄·PDF**: 진단서 우측 상단 `🖨 인쇄 · PDF` (인쇄용 스타일시트로 랜딩·콘솔을 숨기고 진단서만 출력).
- **다크/라이트 테마**, 모바일 반응형(720px 이하 1열, 가로 스크롤 표), 오류/빈 결과 안내(로딩 실패 시 재시도 버튼).

---

## 데이터 활용 (GenRank.com API v2)

`scripts/fetch_genrank.py`가 API 키로 **실제 API v2** 를 호출해 응답을 다듬고 `data/` 아래 정적 JSON으로 저장합니다. 브라우저는 API를 직접 호출하지 않습니다(키 노출 없음, 한도 내 캐시 사용).

| API 엔드포인트 | 쓰임 |
|---|---|
| `GET /categories?language=ko` | 전체 카테고리 트리(622개) · 진단 30개 업종 선별 · 상위 3개 리더 |
| `GET /models?language=ko` | 6개 AI 서비스와 가중치(GPT-6 Luna 25 · 네이버 AI 브리핑 23 · Claude Haiku 5.5 19 · Gemini 3.5 Flash-Lite 16 · 구글 AI 개요 9 · 네이버 AI탭 8) |
| `GET /runs?language=ko` | 이번 주 국가 측정 완료 상태 |
| `GET /sources?language=ko&scope=national` | 전체 지수 인용 출처 요약 |
| `GET /regions?language=ko` | 지역 목록·지역 질문(leaf) 측정 여부 |
| `GET /categories/{key}/rankings?language=ko&limit=100` | 카테고리 순위(상위 100위, 지난주 순위 포함) |
| `GET /categories/{key}/matrix?language=ko&limit=50` | 상위 50개 브랜드 × 6개 AI의 4주 `trials`·`mentions`, AI `weight` |
| `GET /categories/{key}/citations?language=ko&limit=30` | AI별·출처 유형별 인용 응답 수(`types`), 도메인·페이지(`domains`·`urls`) |
| `GET /categories/{key}/history?language=ko&weeks=12&top=50` | 주간 순위 추이(측정 주별 `rank`·`score`·방법론 버전) |
| `GET /questions/{leaf}--{region}/results?language=ko` | 지역 질문의 6개 AI 응답·`cells_4w`(지역 엔티티별 언급)·인용 출처 |

### 수집 범위 (2026-52 주 · 2026-12-21 수집)

- **카테고리 30개** — 외식 프랜차이즈, 카페 및 베이커리, 스터디카페·독서실, 코워킹 스페이스, 미용실, 치과, 헬스장, 음식 배달·밀키트, 여행사·예약 플랫폼, 신용카드, 은행 및 뱅킹, 보험, 이동통신, 가전 렌탈, 이커머스 플랫폼, 쇼핑 앱·오픈마켓, 웹사이트 빌더, 라이브 스트리밍, 영상 스트리밍 앱, 음악 스트리밍 앱, 웹툰·웹소설 플랫폼, 피트니스·운동 앱, 지도·내비게이션 앱, 디지털 광고 플랫폼, 채용 플랫폼, 스킨케어, 헤어케어, 컴퓨터·노트북, 가구, 영어학원
- **브랜드 1,500개** (30개 업종 × 상위 50개 브랜드 매트릭스) · 전체 순위 5,866행(상위 100위) · **AI 6곳 × 최근 4주 언급 창(2026-11-29 ~ 2026-12-20)**
- **지역 질문 38개** — 8개 지역(서울 강남·서초·마포·양천, 부산 해운대, 대구 수성, 경기 수원, 제주) × 지역 측정 5개 업종
- API 호출은 30개 카테고리 × 4 + 지역 질문 38 + 색인 5 = **163회/주** (개발 트랙 키 한도 하루 1,000회·한 달 10,000회 안). `X-RateLimit-*` 헤더로 호출 간격을 조절하고 429/503은 `Retry-After`만큼 기다렸다가 재시도합니다.

### 진단 점수 산출식 (화면에서 그대로 보여 줌)

```
언급률   r(s)   = mentions(s) / trials(s)                    ← /matrix (최근 4주)
벤치마크 b(s)   = 상위 3개 브랜드의 최대 r(s) (0이면 전체 최대)
달성도   cov(s) = min(1, r(s) / b(s))
종합점수        = Σ weight(s) × cov(s)                       (weight 합 = 100 → 0~100점)
잃은 점수 lost  = weight(s) × (1 − cov(s))
등급            A≥90 · B≥70 · C≥45 · D≥20 · F<20
심각도          lost≥15 심각 · ≥8 높음 · ≥3 중간 · 그 미만 낮음
처방 우선순위   type 점수 = Σ_취약채널 ( lost(s) × 취약 채널 s의 해당 출처유형 인용 비중 )
```

- 예: **카페 및 베이커리 · 스타벅스(7위)** — 종합 43점(등급 D). GPT-6 Luna에서 4주 32회 답변 중 0회 언급(달성도 0%)으로 잃은 점수 −23.2점, 1순위 취약점. GPT-6 Luna가 이 카테고리에서 인용한 도메인(공식 사이트·공공·기타)을 확인해 처방을 맞춤 제공.
- 화면의 모든 수치는 API 필드 이름과 함께 표기·툴팁에 노출합니다 (e.g. `3/32회 · 18.8% · 상위 3개 최고 25%`). 출처 유형·도메인 비중은 `/citations`의 응답 수 ÷ 그 채널의 답변 수(`answers`)이고, 막대는 응답이 인용한 유형의 구성비입니다.

---

## 저장소 구조

```
index.html                     # 랜딩 · 콘솔 · 진단서 · 진단 기준 (정적 1페이지)
assets/
  css/styles.css               # 다크/라이트 테마, 반응형, 인쇄용 스타일
  js/app.js                    # 화면 컨트롤러 (라우팅·렌더·이벤트)
  js/engine.js                 # 진단 엔진: 벤치마크·점수·취약점·처방 (순수 함수)
  js/charts.js                 # 의존성 없는 SVG 차트 (게이지·레이더·추이)
  js/labels.js                 # 등급·출처 유형 9가지·처방 플레이북·산출식 문구
  favicon.svg
data/
  manifest.json                # 측정 주·가중치·30개 업종 요약·지역 요약·통계
  categories-tree.json         # 전체 카테고리 622개 (부모 경로 표시용)
  sources.json                 # 전체 지수 인용 출처 유형 분포
  categories/{key}.json        # 카테고리별 rankings·matrix·citations·history
  regions/{slug}.json          # 지역별 질문 결과 (엔티티·6개 AI 언급·인용 출처)
scripts/
  fetch_genrank.py             # GenRank API v2 수집 → data/ 저장 (stdlib만 사용)
  check_data.py                # 데이터 정합성 + API 키 노출 검사
tests/test_helpers.py          # 수집 도우미 단위 테스트 (unittest)
.github/workflows/update-and-deploy.yml   # 매주 월요일 데이터 갱신 + GitHub Pages 배포
```

---

## 로컬에서 실행

빌드 과정이 없는 순수 정적 사이트입니다. 저장소를 내려받아 정적 서버로 열면 됩니다.

```bash
git clone https://github.com/Kalp-Alpha/aivuln-scan.git
cd aivuln-scan

# 1) 화면 실행 (이미 data/가 들어 있어 그대로 동작)
python3 -m http.server 8000
# → 브라우저에서 http://localhost:8000

# 2) (선택) GenRank 데이터를 새로 받아 갱신 — API 키는 환경변수로만
GENRANK_API_KEY="grk_..." python3 scripts/fetch_genrank.py
#   부분 갱신: python3 scripts/fetch_genrank.py --only-categories places-cafes
#   지역 건너뛰기: python3 scripts/fetch_genrank.py --skip-regional

# 3) 검사 · 테스트
python3 scripts/check_data.py
python3 -m unittest discover -s tests -v
```

요구 사항: Python 3.10+ (수집·검사 스크립트만). 화면은 최신 브라우저의 ES 모듈만 필요합니다. 외부 JS/CSS/폰트 의존성 없음.

### 자동 갱신 · 배포

`.github/workflows/update-and-deploy.yml`

- `push`(main): 테스트 → 데이터 검사 → GitHub Pages 배포 (API 호출 없음)
- `schedule` 매주 월요일 03:00 KST(일요일 18:00 UTC): `scripts/fetch_genrank.py`로 새 측정 주 데이터 수집 → `data/` 변경 커밋 → Pages 재배포
- `workflow_dispatch`: 수동 실행(데이터 갱신 여부 선택)
- API 키는 저장소에 없고 **Actions secret `GENRANK_API_KEY`** 로만 주입합니다. `scripts/check_data.py`가 `grk_…` 형태의 문자열이 저장소 어디에도 없는지 매번 검사합니다.
- 자동 갱신을 실제로 켜려면 저장소 관리자가 **Settings → Secrets and variables → Actions → New repository secret** 에서 이름 `GENRANK_API_KEY`, 값으로 GenRank.com API 키를 한 번 등록하면 됩니다. secret이 아직 없으면 워크플로는 경고(`::warning::`)를 남기고 데이터 갱신만 건너뛰어 기존 데이터로 배포를 계속합니다.

---

## 보안 · 개인정보

- **API 키는 저장소·화면·데이터 어디에도 없습니다.** 키는 수집 스크립트가 환경변수 `GENRANK_API_KEY`로만 읽고, 출력·로그·파일에 쓰지 않습니다. 브라우저는 정적 JSON만 읽습니다(API는 브라우저 CORS를 허용하지 않아 직접 호출도 불가).
- 사용자 입력·로그인·쿠키·분석 도구 없음. 진단 대상 선택은 URL 해시에만 남고 외부로 전송되지 않습니다.
- 외부 링크(도메인 예시 페이지)는 `rel="noopener nofollow"`로 엽니다.

## 데이터 이용 조건 · 고지

- **출처: GenRank.com** — GenRank.com Data는 조회·연구·보도·교육·사업 분석 및 자체 제품·서비스·고객 보고서에 사용할 수 있습니다(GenRank.com 이용약관 §3, https://www.genrank.com/terms#data-license). 이 서비스는 화면 곳곳에 `출처: GenRank.com`과 측정 주를 표기하며, 원본 응답을 바꾸거나 재가중하지 않고 계산 결과와 산출식을 함께 보여 줍니다.
- GenRank.com은 이 서비스나 특정 브랜드를 보증하지 않습니다. AI 순위는 품질·매출 순위가 아니라 **AI 답변에서 브랜드가 언급된 횟수** 입니다. 원인 추정과 처방은 GenRank.com의 발표가 아니라 이 서비스가 위 산출식대로 계산한 결과입니다.
- 진단 범위는 각 카테고리 **상위 50개 브랜드**(`/matrix` 제공 범위)이며, 인용 출처 표본은 주간 카테고리 답변 수(예: 5~8건)로 작습니다. 취약점 순위·처방은 참고 지표로 활용하세요.
- 이 저장소는 「GenRank 개발·영상 공모전 2027」 개발 트랙 출품작입니다. GenRank.com 운영사와 별개이며, 2026-12-21 이후 새로 만든 코드와 GenRank.com API v2의 실제 응답만으로 구현했습니다. 기존 코드 재사용 없음.

## AI 도구 사용 고지 (공모전 규칙에 따른 공개)

- 구현(코드 작성·문구·디자인)에 **AI 코딩 도우미(Pickle / AI 어시스턴트)** 를 사용했습니다. 사람인 공모 참가자(황재경)가 기획 방향·구현 범위를 정하고 검토했습니다.
- 외부 코드·이미지·음악·폰트를 가져오지 않았습니다. 차트는 자체 작성 SVG, 아이콘은 유니코드·자체 SVG, 글꼴은 시스템 글꼴 스택입니다.
- 데이터는 GenRank.com API v2 응답이며, 수집 스크립트·저장 데이터·화면 계산식 모두 이 저장소에서 확인할 수 있습니다.
