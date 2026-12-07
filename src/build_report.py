"""Build year-over-year and regional healthcare imbalance reports."""
from __future__ import annotations

import html
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

SOURCE = Path("data/processed/regional_healthcare_indicators_2016_2025.csv")
PROVINCES = {
    "11": "서울특별시", "26": "부산광역시", "27": "대구광역시",
    "28": "인천광역시", "29": "광주광역시", "30": "대전광역시",
    "31": "울산광역시", "36": "세종특별자치시", "41": "경기도",
    "43": "충청북도", "44": "충청남도", "46": "전라남도",
    "47": "경상북도", "48": "경상남도", "50": "제주특별자치도",
    "51": "강원특별자치도", "52": "전북특별자치도",
}
METRICS = {
    "elderly_ratio_pct": ("고령인구 비율", "%", False),
    "institutions_per_10000_elderly": ("고령인구 1만 명당 의료기관 수", "개", True),
    "beds_per_1000": ("인구 1천 명당 병상 수", "개", True),
}

def num(series):
    return pd.to_numeric(series, errors="coerce")

def fmt(value, digits=1):
    return "자료 없음" if pd.isna(value) else f"{value:,.{digits}f}"

def delta_fmt(value, suffix=""):
    if pd.isna(value):
        return "비교 불가"
    return f"{value:+,.1f}{suffix}"

def pct_rank(series, value, reverse=False):
    values = series.dropna().sort_values().reset_index(drop=True)
    if pd.isna(value) or values.empty:
        return float("nan")
    rank = int(values.searchsorted(value, side="right")) - 1
    score = 0.5 if len(values) == 1 else rank / (len(values) - 1)
    return 1 - score if reverse else score

def markdown_table(headers, rows):
    lines = ["| " + " | ".join(headers) + " |",
             "| " + " | ".join(["---"] * len(headers)) + " |"]
    lines.extend("| " + " | ".join(str(x) for x in row) + " |" for row in rows)
    return "\n".join(lines)

def html_table(headers, rows):
    head = "<tr>" + "".join(f"<th>{html.escape(str(x))}</th>" for x in headers) + "</tr>"
    body = "".join("<tr>" + "".join(f"<td>{html.escape(str(x))}</td>" for x in row) + "</tr>" for row in rows)
    return "<table>" + head + body + "</table>"

def main():
    if not SOURCE.exists():
        raise SystemExit(f"Missing dataset: {SOURCE}")
    df = pd.read_csv(SOURCE, dtype={"region_code": str, "region_prefix": str})
    df["year"] = num(df["year"])
    latest_year = int(df["year"].max())
    previous_year = latest_year - 1
    current = df[df["year"] == latest_year].copy()
    previous = df[df["year"] == previous_year].copy()

    for col in ["elderly_ratio_pct", "institutions_per_10000_elderly", "beds_per_1000",
                "elderly_population", "total_population", "total_beds", "beds_source_population", "계"]:
        if col in current.columns:
            current[col] = num(current[col])
        if col in previous.columns:
            previous[col] = num(previous[col])

    current["province"] = current["region_prefix"].map(PROVINCES).fillna("기타")
    previous["province"] = previous["region_prefix"].map(PROVINCES).fillna("기타")

    elderly = current["elderly_population"]
    population = current["total_population"]
    elderly_rate = elderly.sum() / population.sum() * 100 if population.sum() else float("nan")
    facilities = current["계"]
    facility_mask = facilities.notna()
    facility_denominator = elderly[facility_mask].sum()
    facility_rate = facilities[facility_mask].sum() / facility_denominator * 10000 if facility_denominator else float("nan")
    beds = current["total_beds"]
    bed_pop = current["beds_source_population"]
    bed_mask = beds.notna() & bed_pop.notna()
    bed_rate = beds[bed_mask].sum() / bed_pop[bed_mask].sum() * 1000 if bed_pop[bed_mask].sum() else float("nan")

    # Match the same administrative region across adjacent years.
    merged = current.merge(previous[["region_code", *METRICS.keys()]], on="region_code",
                           how="left", suffixes=("", "_prev"))
    for metric in METRICS:
        merged[metric + "_prev"] = num(merged[metric + "_prev"])
        merged[metric + "_change"] = merged[metric] - merged[metric + "_prev"]

    # Percentile components are descriptive risk signals, not causal effects.
    complete = current.dropna(subset=list(METRICS)).copy()
    component_cols = []
    for metric, (_, _, lower_is_risk) in METRICS.items():
        component = metric + "_risk_component"
        complete[component] = complete[metric].apply(
            lambda v: pct_rank(complete[metric], v, reverse=lower_is_risk))
        component_cols.append(component)
    weights = {"elderly_ratio_pct_risk_component": .4,
               "institutions_per_10000_elderly_risk_component": .3,
               "beds_per_1000_risk_component": .3}
    complete["risk_score"] = 100 * sum(complete[c] * w for c, w in weights.items())
    def main_factor(row):
        parts = { "고령화 부담": row[component_cols[0]] * .4,
                  "의료기관 공급 부족": row[component_cols[1]] * .3,
                  "병상 공급 부족": row[component_cols[2]] * .3 }
        return max(parts, key=parts.get)
    complete["main_factor"] = complete.apply(main_factor, axis=1)
    top_risk = complete.sort_values(["risk_score", "region_code"], ascending=[False, True]).head(10)

    facility_coverage = facility_mask.mean() * 100 if len(current) else 0
    bed_coverage = bed_mask.mean() * 100 if len(current) else 0

    # Year-over-year movers: deterioration means higher elderly ratio or lower supply.
    elderly_movers = merged.dropna(subset=["elderly_ratio_pct_change"]).sort_values(
        "elderly_ratio_pct_change", ascending=False).head(10)
    facility_movers = merged.dropna(subset=["institutions_per_10000_elderly_change"]).sort_values(
        "institutions_per_10000_elderly_change", ascending=True).head(10)
    bed_movers = merged.dropna(subset=["beds_per_1000_change"]).sort_values(
        "beds_per_1000_change", ascending=True).head(10)

    # Regional spread (P90-P10) indicates dispersion, not inequity by itself.
    spread_rows = []
    for metric, (label, unit, _) in METRICS.items():
        values = num(current[metric]).dropna()
        if not values.empty:
            spread_rows.append((label, fmt(values.quantile(.1)), fmt(values.quantile(.9)),
                                fmt(values.quantile(.9) - values.quantile(.1)), unit, len(values)))
    province_rows = []
    for province, group in current.groupby("province"):
        p = group["elderly_population"].sum() / group["total_population"].sum() * 100 if group["total_population"].sum() else float("nan")
        fm = group["계"].notna()
        f = group.loc[fm, "계"].sum() / group.loc[fm, "elderly_population"].sum() * 10000 if group.loc[fm, "elderly_population"].sum() else float("nan")
        bm = group["total_beds"].notna() & group["beds_source_population"].notna()
        b = group.loc[bm, "total_beds"].sum() / group.loc[bm, "beds_source_population"].sum() * 1000 if group.loc[bm, "beds_source_population"].sum() else float("nan")
        province_rows.append((province, fmt(p), fmt(f), fmt(b), len(group)))
    province_rows.sort(key=lambda r: float(r[1].replace(",", "")) if r[1] != "자료 없음" else -1, reverse=True)

    risk_rows = [(i, r["province"], r["region_name"], fmt(r["risk_score"]),
                  fmt(r["elderly_ratio_pct"]) + "%", fmt(r["institutions_per_10000_elderly"]),
                  fmt(r["beds_per_1000"]), r["main_factor"])
                 for i, (_, r) in enumerate(top_risk.iterrows(), 1)]
    def change_rows(frame, metric):
        return [(f"{r['province']} {r['region_name']}", delta_fmt(r[metric],
                 "%p" if metric == "elderly_ratio_pct_change" else ""))
                for _, r in frame.iterrows()]
    elderly_change_rows = change_rows(elderly_movers, "elderly_ratio_pct_change")
    facility_change_rows = change_rows(facility_movers, "institutions_per_10000_elderly_change")
    bed_change_rows = change_rows(bed_movers, "beds_per_1000_change")
    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    lines = [
        f"# {latest_year}년 전국 시군구 고령화·의료 인프라 분석 보고서", "",
        f"- 생성 시각: {generated}", f"- 비교 연도: {previous_year}년 대비 {latest_year}년",
        f"- 분석 지역 행: {len(current):,}개", "",
        "## 1. 전국 요약", "",
        markdown_table(["지표", "최신 연도", "산출 기준"], [
            ("고령인구 비율", fmt(elderly_rate) + "%", "고령인구 합계 ÷ 총인구 합계"),
            ("고령인구 1만 명당 의료기관", fmt(facility_rate) + "개", "기관 자료 공표 지역의 기관·고령인구 합계"),
            ("인구 1천 명당 병상", fmt(bed_rate) + "개", "병상 자료 공표 지역의 총병상 ÷ 기준인구")]), "",
        "## 2. 전년 대비 변화", "",
        "아래 변화량은 동일 행정구역 코드를 기준으로 비교합니다. 의료기관 지표는 고령인구 1만 명당, 병상 지표는 인구 1천 명당 기준입니다.", "",
        "### 고령화율 상승 폭 상위 10개 지역", "",
        markdown_table(["지역", "전년 대비 변화(%p)"], elderly_change_rows), "",
        "### 고령인구 대비 의료기관 공급 감소 폭 상위 10개 지역", "",
        markdown_table(["지역", "전년 대비 변화(개/노인 1만 명)"], facility_change_rows), "",
        "### 인구 대비 병상 공급 감소 폭 상위 10개 지역", "",
        markdown_table(["지역", "전년 대비 변화(개/인구 1천 명)"], bed_change_rows), "",
        "## 3. 지역 간 격차", "",
        "P90-P10은 지역 분포의 90백분위와 10백분위 차이입니다. 분포의 폭을 보여주는 기술통계이며, 그 자체가 의료 접근성 격차의 인과적 증거는 아닙니다.", "",
        markdown_table(["지표", "P10", "P90", "P90-P10", "단위", "공표 지역 수"], spread_rows), "",
        "### 시도별 요약", "",
        markdown_table(["시도", "고령화율(%)", "기관/1만 노인", "병상/천 명", "지역 수"], province_rows), "",
        "## 4. 의료 인프라 취약 후보 TOP 10", "",
        "세 지표가 모두 공표된 지역만 포함한 탐색 순위입니다. 마지막 열은 해당 지역의 가중 점수에서 가장 큰 구성요인의 이름이며, 원인·인과관계를 뜻하지 않습니다.", "",
        markdown_table(["순위", "시도", "지역", "점수", "고령화율", "기관/1만 노인", "병상/천 명", "주요 신호"], risk_rows), "",
        "## 5. 데이터 커버리지", "",
        f"- 의료기관: {int(facility_mask.sum()):,}/{len(current):,}개 지역 ({facility_coverage:.1f}%)",
        f"- 병상: {int(bed_mask.sum()):,}/{len(current):,}개 지역 ({bed_coverage:.1f}%)",
        "- 미공표·미매칭 값은 0으로 대체하지 않았습니다. 지표별 전국 요약은 해당 지표가 공표된 지역 범위에 한정됩니다.", "",
        "## 6. 점수 산출 방법과 해석", "",
        "- 고령화율 40%, 고령인구 1만 명당 의료기관 수 30%, 인구 1천 명당 병상 수 30%를 연도별 백분위로 변환해 가중 합산합니다.",
        "- 세 지표가 모두 공표된 지역만 순위에 포함합니다.",
        "- 이 점수는 취약 가능성이 있는 지역을 추가 조사하기 위한 탐색 지표이며 의료 접근성의 확정 판정이 아닙니다.",
        "- 의료기관·병상 공급과 고령화의 동시 관찰만으로 인과관계를 추론할 수 없습니다.", "",
        "## 7. 데이터 및 해석상 한계", "",
        "- 의료기관 수는 매년 4분기, 인구·병상은 연간 통계이므로 기준 시점이 완전히 같지 않습니다.",
        "- 병상 통계가 시 단위로만 공표된 지역은 하위 구에 임의 배분하지 않았습니다.",
        "- 의료기관·병상 수만으로 이동시간, 의료진 수, 진료 가능 과목, 응급의료 접근성을 모두 설명할 수 없습니다.",
        "- 지역명·행정구역 코드 변경 및 공표 범위 차이가 연도별 비교에 영향을 줄 수 있습니다.",
        "- 정책 판단 전에는 원자료 주석, 교통 접근성, 의료 인력 및 실제 의료수요를 추가 검토해야 합니다.", "",
        "## 데이터 출처", "",
        "- 인구: KOSIS 101 / DT_1B04006",
        "- 의료기관: KOSIS 354 / DT_HIRA4B (매년 4분기)",
        "- 병상: KOSIS 101 / DT_1YL20971", ""
    ]
    markdown = "\n".join(lines)
    Path("reports").mkdir(exist_ok=True)
    Path("docs").mkdir(exist_ok=True)
    Path("reports/latest.md").write_text(markdown, encoding="utf-8")

    html_risk = html_table(["순위", "시도", "지역", "점수", "고령화율", "기관/1만 노인", "병상/천 명", "주요 신호"], risk_rows)
    html_elderly_changes = html_table(["지역", "전년 대비 변화(%p)"], elderly_change_rows)
    html_facility_changes = html_table(["지역", "전년 대비 변화(개/노인 1만 명)"], facility_change_rows)
    html_bed_changes = html_table(["지역", "전년 대비 변화(개/인구 1천 명)"], bed_change_rows)
    html_spread = html_table(["지표", "P10", "P90", "P90-P10", "단위", "공표 지역 수"], spread_rows)
    html_province = html_table(["시도", "고령화율(%)", "기관/1만 노인", "병상/천 명", "지역 수"], province_rows)
    doc = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{latest_year}년 의료 인프라 분석 보고서</title><style>body{{font-family:system-ui,'Noto Sans KR',sans-serif;max-width:1100px;margin:40px auto;padding:0 20px;color:#17243a;line-height:1.7}}h1,h2{{letter-spacing:-.03em}}.muted{{color:#718096}}table{{border-collapse:collapse;width:100%;font-size:13px;margin:12px 0 24px}}th,td{{padding:9px;border-bottom:1px solid #e6ebf2;text-align:left}}th{{background:#f4f7fb}}.note{{background:#fff9ec;padding:14px;border-radius:10px}}a{{color:#315efb}}</style></head><body><p class="muted">Regional Health Intelligence · {generated}</p><h1>{latest_year}년 전국 시군구 고령화·의료 인프라 분석</h1><p>비교 연도: {previous_year}년 대비 {latest_year}년 · 분석 지역 행: {len(current)}</p><h2>1. 전국 요약</h2><ul><li>고령인구 비율: {fmt(elderly_rate)}%</li><li>고령인구 1만 명당 의료기관: {fmt(facility_rate)}개</li><li>인구 1천 명당 병상: {fmt(bed_rate)}개</li></ul><h2>2. 전년 대비 변화</h2><p>동일 행정구역 코드 기준이며, 서로 단위가 다른 지표의 변화량을 합산하지 않고 별도로 순위를 표시합니다.</p><h3>고령화율 상승 폭 상위 10개</h3>{html_elderly_changes}<h3>의료기관 공급 감소 폭 상위 10개</h3>{html_facility_changes}<h3>병상 공급 감소 폭 상위 10개</h3>{html_bed_changes}<h2>3. 지역 간 격차</h2><p>P90-P10은 지역 분포의 폭을 나타내며 인과적 격차의 증거는 아닙니다.</p>{html_spread}<h3>시도별 요약</h3>{html_province}<h2>4. 취약 후보 TOP 10</h2><p>세 지표가 모두 공표된 지역만 포함합니다. 주요 신호는 점수 구성요인 중 기여가 큰 항목이지 인과관계가 아닙니다.</p>{html_risk}<h2>5. 데이터 커버리지</h2><ul><li>의료기관: {int(facility_mask.sum())}/{len(current)}개 ({facility_coverage:.1f}%)</li><li>병상: {int(bed_mask.sum())}/{len(current)}개 ({bed_coverage:.1f}%)</li></ul><h2>6. 해석상 한계</h2><div class="note"><p>미공표 값은 0이 아닙니다. 병상 통계가 시 단위로만 공표된 지역은 하위 구에 임의 배분하지 않았습니다. 의료기관·병상 수만으로 이동시간, 의료진 수, 진료 가능 과목, 응급의료 접근성을 모두 설명할 수 없습니다. 지표 간 상관이나 점수 기여는 인과관계를 뜻하지 않습니다.</p><p>의료기관 수는 매년 4분기, 인구·병상은 연간 통계이므로 기준 시점이 완전히 같지 않습니다. 지역명·행정구역 코드 변경과 공표 범위 차이가 비교에 영향을 줄 수 있습니다.</p></div><h2>데이터 출처</h2><p>KOSIS 101/DT_1B04006 · 354/DT_HIRA4B · 101/DT_1YL20971</p><p><a href="./index.html">대시보드로 돌아가기</a> · <a href="../reports/latest.md">Markdown 원문</a></p></body></html>"""
    Path("docs/report.html").write_text(doc, encoding="utf-8")
    print(f"Built year-over-year regional report for {latest_year} vs {previous_year}")

if __name__ == "__main__":
    main()
