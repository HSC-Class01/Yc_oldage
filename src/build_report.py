"""Generate an annual regional healthcare vulnerability report."""
from __future__ import annotations
import html
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd

SOURCE = Path("data/processed/regional_healthcare_indicators_2016_2025.csv")

def fmt(v, digits=1):
    return "자료 없음" if pd.isna(v) else f"{v:,.{digits}f}"

def pct_rank(series, value, reverse=False):
    values = series.dropna().sort_values().reset_index(drop=True)
    if pd.isna(value) or values.empty:
        return float("nan")
    rank = int(values.searchsorted(value, side="right")) - 1
    score = 0.5 if len(values) == 1 else rank / (len(values) - 1)
    return 1 - score if reverse else score

def main():
    if not SOURCE.exists():
        raise SystemExit(f"Missing dataset: {SOURCE}")
    df = pd.read_csv(SOURCE, dtype={"region_code": str, "region_prefix": str})
    df["year"] = pd.to_numeric(df["year"], errors="coerce")
    year = int(df["year"].max())
    current = df[df["year"] == year].copy()
    elderly = pd.to_numeric(current["elderly_population"], errors="coerce")
    population = pd.to_numeric(current["total_population"], errors="coerce")
    elderly_rate = elderly.sum() / population.sum() * 100 if population.sum() else float("nan")

    facility = pd.to_numeric(current["계"], errors="coerce")
    facility_mask = facility.notna()
    facility_denominator = elderly[facility_mask].sum()
    facility_rate = facility[facility_mask].sum() / facility_denominator * 10000 if facility_denominator else float("nan")

    beds = pd.to_numeric(current["total_beds"], errors="coerce")
    bed_population = pd.to_numeric(current["beds_source_population"], errors="coerce")
    bed_mask = beds.notna() & bed_population.notna()
    bed_rate = beds[bed_mask].sum() / bed_population[bed_mask].sum() * 1000 if bed_population[bed_mask].sum() else float("nan")

    complete = current[
        pd.to_numeric(current["elderly_ratio_pct"], errors="coerce").notna()
        & pd.to_numeric(current["institutions_per_10000_elderly"], errors="coerce").notna()
        & pd.to_numeric(current["beds_per_1000"], errors="coerce").notna()
    ].copy()
    for col in ["elderly_ratio_pct", "institutions_per_10000_elderly", "beds_per_1000"]:
        complete[col] = pd.to_numeric(complete[col], errors="coerce")
    complete["risk_score"] = complete.apply(
        lambda r: 100 * (
            .4 * pct_rank(complete["elderly_ratio_pct"], r["elderly_ratio_pct"])
            + .3 * pct_rank(complete["institutions_per_10000_elderly"], r["institutions_per_10000_elderly"], True)
            + .3 * pct_rank(complete["beds_per_1000"], r["beds_per_1000"], True)
        ), axis=1
    )
    top = complete.sort_values(["risk_score", "region_code"], ascending=[False, True]).head(10)
    facility_coverage = facility_mask.mean() * 100 if len(current) else 0
    bed_coverage = bed_mask.mean() * 100 if len(current) else 0
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    lines = [
        f"# {year}년 전국 시군구 고령화·의료 인프라 분석 보고서", "",
        f"- 생성 시각: {generated}",
        f"- 분석 지역 행: {len(current):,}개",
        f"- 분석 기간: {int(df['year'].min())}–{year}년", "",
        "## 전국 요약", "",
        "| 지표 | 결과 | 산출 기준 |",
        "|---|---:|---|",
        f"| 고령인구 비율 | {fmt(elderly_rate)}% | 고령인구 합계 ÷ 총인구 합계 |",
        f"| 고령인구 1만 명당 의료기관 | {fmt(facility_rate)}개 | 기관 자료 공표 지역의 기관·고령인구 합계 |",
        f"| 인구 1천 명당 병상 | {fmt(bed_rate)}개 | 병상 자료 공표 지역의 총병상 ÷ 기준인구 |", "",
        "## 데이터 커버리지", "",
        f"- 의료기관: {int(facility_mask.sum()):,}/{len(current):,}개 지역 ({facility_coverage:.1f}%)",
        f"- 병상: {int(bed_mask.sum()):,}/{len(current):,}개 지역 ({bed_coverage:.1f}%)",
        "- 미공표·미매칭 값은 0으로 대체하지 않았습니다. 전국 요약은 각 지표가 공표된 지역 범위에 한정됩니다.", "",
        "## 의료 인프라 취약 후보 상위 10개 지역", "",
        "세 지표가 모두 공표된 지역만 비교한 탐색 순위입니다.", "",
        "| 순위 | 지역 | 탐색 점수 | 고령화율 | 기관/1만 노인 | 병상/천 명 |",
        "|---:|---|---:|---:|---:|---:|"
    ]
    for rank, (_, r) in enumerate(top.iterrows(), 1):
        lines.append(f"| {rank} | {r['region_name']} | {fmt(r['risk_score'])} | {fmt(r['elderly_ratio_pct'])}% | {fmt(r['institutions_per_10000_elderly'])} | {fmt(r['beds_per_1000'])} |")
    lines += [
        "", "## 점수 산출 방법", "",
        "- 고령화율이 높을수록 위험 방향 점수가 높게 반영됩니다(40%).",
        "- 고령인구 1만 명당 의료기관 수가 적을수록 위험 방향 점수가 높게 반영됩니다(30%).",
        "- 인구 1천 명당 병상 수가 적을수록 위험 방향 점수가 높게 반영됩니다(30%).",
        "- 각 지표를 해당 연도 지역 내 백분위 순위(0–1)로 변환한 뒤 가중 합산해 0–100점으로 표시합니다.",
        "- 세 지표가 모두 있는 지역만 순위에 포함합니다. 점수는 추가 조사가 필요한 지역을 찾는 탐색 지표이지 의료 접근성의 확정 판정이 아닙니다.", "",
        "## 해석상 한계", "",
        "- 의료기관 수는 매년 4분기, 인구·병상은 연간 통계이므로 기준 시점이 완전히 같지 않습니다.",
        "- 병상 통계가 시 단위로만 공표된 지역은 하위 구에 임의 배분하지 않았습니다.",
        "- 기관·병상 수만으로 이동시간, 의료진 수, 진료 가능 과목, 응급의료 접근성을 모두 설명할 수 없습니다.",
        "- 정책 판단 전에는 지역별 원자료, 공표 주석, 교통 접근성과 실제 의료수요를 추가 검토해야 합니다.", "",
        "## 데이터 출처", "",
        "- 인구: KOSIS 101 / DT_1B04006",
        "- 의료기관: KOSIS 354 / DT_HIRA4B (매년 4분기)",
        "- 병상: KOSIS 101 / DT_1YL20971", ""
    ]
    markdown = "\n".join(lines)
    Path("reports").mkdir(exist_ok=True)
    Path("docs").mkdir(exist_ok=True)
    Path("reports/latest.md").write_text(markdown, encoding="utf-8")
    rows = [["순위", "지역", "탐색 점수", "고령화율", "기관/1만 노인", "병상/천 명"]]
    rows += [[i, r["region_name"], fmt(r["risk_score"]), fmt(r["elderly_ratio_pct"]) + "%", fmt(r["institutions_per_10000_elderly"]), fmt(r["beds_per_1000"])] for i, (_, r) in enumerate(top.iterrows(), 1)]
    table = "".join("<tr>" + "".join("<td>" + html.escape(str(v)) + "</td>" for v in row) + "</tr>" for row in rows)
    doc = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{year}년 의료 인프라 분석 보고서</title><style>body{{font-family:system-ui,'Noto Sans KR',sans-serif;max-width:1000px;margin:40px auto;padding:0 20px;color:#17243a;line-height:1.7}}h1,h2{{letter-spacing:-.03em}}.muted{{color:#718096}}table{{border-collapse:collapse;width:100%;font-size:14px}}td{{padding:10px;border-bottom:1px solid #e6ebf2}}tr:first-child{{font-weight:700;background:#f4f7fb}}.note{{background:#fff9ec;padding:14px;border-radius:10px}}</style></head><body><p class="muted">Regional Health Intelligence · {generated}</p><h1>{year}년 전국 시군구 고령화·의료 인프라 분석</h1><h2>전국 요약</h2><ul><li>고령인구 비율: {fmt(elderly_rate)}%</li><li>고령인구 1만 명당 의료기관: {fmt(facility_rate)}개</li><li>인구 1천 명당 병상: {fmt(bed_rate)}개</li></ul><h2>데이터 커버리지</h2><ul><li>의료기관: {int(facility_mask.sum())}/{len(current)}개 ({facility_coverage:.1f}%)</li><li>병상: {int(bed_mask.sum())}/{len(current)}개 ({bed_coverage:.1f}%)</li></ul><h2>취약 후보 상위 10개</h2><p>세 지표가 모두 공표된 지역만 비교한 탐색 순위입니다.</p><table>{table}</table><h2>점수 산출 방법</h2><p>고령화율 40%, 고령인구 1만 명당 의료기관 수 30%, 인구 1천 명당 병상 수 30%를 연도별 백분위 순위로 변환해 가중 합산했습니다. 세 지표가 모두 있는 지역만 순위에 포함합니다.</p><h2>해석상 한계</h2><p class="note">이 점수는 의료 접근성의 확정 판정이 아닙니다. 결측은 0이 아니며, 병상 통계가 시 단위로만 공표된 지역은 하위 구에 임의 배분하지 않았습니다. 의료기관·병상 수만으로 이동시간, 의료진 수, 진료 가능 과목, 응급의료 접근성을 모두 설명할 수 없습니다.</p><p>자료: KOSIS 101/DT_1B04006, 354/DT_HIRA4B, 101/DT_1YL20971</p><p><a href="./index.html">대시보드로 돌아가기</a> · <a href="../reports/latest.md">Markdown 원문</a></p></body></html>"""
    Path("docs/report.html").write_text(doc, encoding="utf-8")
    print(f"Built annual report for {year}")

if __name__ == "__main__":
    main()
