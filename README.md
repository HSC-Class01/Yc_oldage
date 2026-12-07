# 전국 시군구 고령화·의료 인프라 분석 Agent

## 🚀 대시보드 바로가기

[**지역별 고령화·의료 인프라 분석 대시보드 열기**](https://hsc-class01.github.io/Yc_oldage/)

[최신 자동 분석 보고서 보기](https://hsc-class01.github.io/Yc_oldage/report.html)


KOSIS OpenAPI 자료를 수집해 전국 시군구의 고령인구, 의료기관, 병상 공급 현황을 연도별로 비교하는 프로젝트입니다.

## 수집 범위

- 기간: 2016~2025년
- 지역: 시군구 단위
- 자동 갱신: 매월 1일 09:15 (한국시간)
- 인증키: GitHub Actions Repository Secret `KOSIS_API_KEY` 사용
- API 키는 코드, 로그, CSV에 저장하지 않습니다.

## 검증된 원천 통계표

| 지표 | 기관·통계표 ID | 항목·주기 |
|---|---|---|
| 주민등록인구·연령별 인구 | KOSIS 101 / `DT_1B04006` | `T2`, 연간 |
| 요양기관 종별 기관 수 | KOSIS 354 / `DT_HIRA4B` | 요양기관 종별, 분기 |
| 총병상 수·인구 천명당 병상 수 | KOSIS 101 / `DT_1YL20971` | `T001`, `T10`, 연간 |

### 지표 정의

- 고령인구: 주민등록인구 통계에서 65세 이상 연령별 인구 합계
- 고령인구 비율: 65세 이상 인구 ÷ 전체 인구 × 100
- 고령인구 1만 명당 의료기관 수: 의료기관 수 ÷ 고령인구 × 10,000
- 인구 천 명당 병상 수: KOSIS 원 통계표 `T10` 값
- 고령인구 1만 명당 병상 수: 총병상 수 ÷ 고령인구 × 10,000

의료기관 수는 매년 4분기 기준으로 연도별 비교를 수행합니다. 병상 수는 원 통계표의 총병상 수(`T001`)와 인구 천 명당 병상 수(`T10`)를 각각 보존합니다.

## 저장 파일

### 원자료

- `data/raw/population_by_sigungu_2016_2025.csv`
- `data/raw/hira_facility_counts_q4_2016_2025.csv`
- `data/raw/beds_by_sigungu_2016_2025.csv`

### 수집 감사 로그

- `data/raw/population_collection_audit.json`
- `data/raw/hira_facility_counts_audit.json`
- `data/raw/beds_collection_audit.json`

### 분석 결과

- `data/processed/regional_healthcare_indicators_2016_2025.csv`
- `data/processed/merge_audit.json`

## GitHub Actions

- **Monthly KOSIS data refresh**: 매월 1일 자동 실행 및 수동 실행 지원. 인구·의료기관·병상 자료를 다시 수집하고 분석 결과를 저장소에 반영합니다.
- **Collect KOSIS bed data**: 병상 자료만 별도로 수동 수집할 수 있습니다.
- **Rebuild regional analysis**: 원자료를 다시 다운로드하지 않고 저장된 CSV를 이용해 결합·분석을 다시 수행합니다.
- **KOSIS API connection test**: 실제 KOSIS 데이터 조회를 시험합니다.

## 데이터 품질 원칙

- 통계표 코드와 분류·항목 코드를 확인한 자료만 사용합니다.
- 서로 다른 통계표의 행정구역 코드는 지역명과 광역단위 코드 기준으로 연결합니다.
- 시군구 통계에 포함된 상위 시 합계 행은 하위 구 행과 중복되지 않도록 제외합니다.
- 미공표·미매칭 값은 0으로 대체하지 않고 결측으로 유지합니다.
- 통계표마다 공표 지역 수와 수록 기간이 다를 수 있으므로 각 감사 로그를 함께 확인합니다.

## 주의사항

병상 지표는 KOSIS 원 통계표의 공표 범위에 따라 일부 시군구 값이 비어 있을 수 있습니다. 결측은 병상이 0개라는 뜻이 아닙니다. 의료기관 수, 병상 수, 인구 자료의 기준 시점과 정의가 다를 수 있으므로 비교할 때 원자료의 주석과 기준을 함께 확인해야 합니다.

## 자동 분석 보고서

- `src/build_report.py`가 최신 연도 전국 요약, 전년 대비 변화, 시도별 요약, 지역 간 P90-P10 분포, 의료 인프라 취약 후보 상위 10개와 주요 점수 구성요인을 생성합니다.
- 전년 대비 변화는 동일 행정구역 코드 기준으로 계산합니다. 주요 점수 구성요인은 통계적 기여 신호이며 인과관계를 의미하지 않습니다.
- Markdown 원문: `reports/latest.md`
- GitHub Pages 보고서: `docs/report.html`
- 월간 데이터 갱신과 수동 분석 재실행 시 보고서도 함께 갱신됩니다.
- 취약 점수는 고령화율 40%, 고령인구 1만 명당 의료기관 수 30%, 인구 1천 명당 병상 수 30%의 연도별 백분위 가중합입니다. 세 지표가 모두 공표된 지역만 순위에 포함합니다.

## Dashboard

- Dashboard source: `docs/index.html`
- Dashboard data: `docs/data/regional_healthcare_indicators_2016_2025.csv`
- Interactive map: Leaflet choropleth by si/gun/gu for elderly ratio, facilities per 10,000 elderly residents, and beds per 1,000 population.
- Map boundary source: 2023 si/gun/gu GeoJSON from [KnellBalm/kr-admin-geojson](https://github.com/KnellBalm/kr-admin-geojson), based on National Spatial Data Infrastructure Portal boundaries. Legacy Jeollabuk-do boundary codes are normalized to the current KOSIS prefix for display.
- The analysis workflow mirrors the processed CSV into `docs/data/`, so the static dashboard can load its data without a backend.
- To publish the page, open repository **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, select branch **main** and folder **/docs**, then save.
- Expected project-site address after Pages is enabled: `https://hsc-class01.github.io/Yc_oldage/`


## 브라우저 내장형 AI 대화 도우미

- 대시보드의 AI 도우미는 WebLLM을 이용해 Qwen2.5 1.5B Instruct 모델을 사용자 브라우저 안에서 실행합니다.
- 별도 OpenAI/Gemini API 키, 유료 토큰 과금, 백엔드 AI 서버가 필요하지 않습니다.
- 첫 사용 시 모델 파일을 내려받고 브라우저 캐시에 저장합니다. 실행 중에는 기기의 GPU와 메모리를 사용합니다.
- WebGPU를 지원하는 최신 Chrome 또는 Edge가 필요합니다. GPU 성능과 브라우저 지원 여부에 따라 모델 실행이 불가능하거나 느릴 수 있습니다.
- 대화 기록은 해당 브라우저의 로컬 저장소에 저장되며 대화 초기화 버튼으로 지울 수 있습니다.
- 모델은 대화 문장을 생성하고, 통계 수치·순위는 저장된 CSV에서 조회한 근거를 바탕으로 답하도록 구성했습니다. 미공표값은 0으로 취급하지 않습니다.
- 구현 파일: `docs/js/ai-assistant.js`
- 기술 문서: [WebLLM 시작하기](https://webllm.mlc.ai/docs/user/get_started.html), [기본 사용법](https://webllm.mlc.ai/docs/user/basic_usage.html)
