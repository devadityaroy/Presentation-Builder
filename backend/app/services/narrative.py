"""Make a distinction between measures, categories, and display choices."""

import re
import calendar
from datetime import date
from collections import defaultdict
from decimal import Decimal, ROUND_CEILING
from statistics import median
from .analysis import cell, fmt, point, refs

ADDITIVE = re.compile(
    r"\b(sales|revenue|expenses?|costs?|cogs|income|spend|orders|units|quantity|qty|amount|profit|sold|downloads|visits|applications|tickets|shipments|placements|received|closed|counts?|volume|transactions|hours|enrolments|enrollments)\b",
    re.I,
)
INTENSIVE = re.compile(
    r"\b(average|mean|median|rate|margin|percent|share|price|per|ratio|balance|index|score|cumulative|ytd|unit cost)\b|%",
    re.I,
)
TIME = re.compile(r"^(?:(?:order|sale|transaction|invoice|report|fiscal|calendar)[ _])?(month|period|quarter|day|week|year|date|fy)$", re.I)
PRIVATE = re.compile(
    r"\b(phone|email|mobile|person|name|address|passport|contact|notes|identifier|account|ssn|id|password)\b",
    re.I,
)


def plain(s):
    return re.sub(r"\s+", " ", s.replace("_", " ")).strip()


def histogram_bins(numbers, triples, unit):
    """Group numeric entries into readable bands for a distribution chart."""
    distinct = sorted(set(numbers))
    if len(distinct) <= 8:
        return [
            (
                fmt(value, unit),
                Decimal(sum(1 for n, _, _ in triples if n == value)),
                [r for n, _, r in triples if n == value],
            )
            for value in distinct
        ]
    low, high = min(numbers), max(numbers)
    span = high - low
    if span <= 0:
        return []
    raw = span / Decimal(8)
    base = Decimal(1).scaleb(raw.adjusted())
    step = base
    for multiple in (1, 2, 5, 10):
        step = base * multiple
        if step >= raw:
            break
    count = int((span / step).to_integral_value(rounding=ROUND_CEILING)) or 1
    if count > 12:
        step *= 2
        count = int((span / step).to_integral_value(rounding=ROUND_CEILING)) or 1
    count = max(1, min(count, 12))
    buckets = [[] for _ in range(count)]
    for n, _, r in triples:
        index = int((n - low) // step)
        buckets[max(0, min(index, count - 1))].append((n, r))
    bins = []
    for index, bucket in enumerate(buckets):
        lower = low + step * index
        upper = min(high, lower + step)
        if bucket:
            value = Decimal(len(bucket))
            label = f"{fmt(lower)} to {fmt(upper)}"
            bins.append((label, value, [r for _, r in bucket]))
        elif bins:
            # Keep gaps visible without leading or trailing empty bands.
            bins.append((f"{fmt(lower)} to {fmt(upper)}", Decimal(0), []))
    return bins


def chronological(groups):
    """Sort only when every label belongs to the same unambiguous calendar."""
    months = {name.casefold(): i for names in (calendar.month_name, calendar.month_abbr)
              for i, name in enumerate(names) if i}
    keys = {}
    for label in groups:
        key = label.lower().strip()
        if key in months:
            value = ("month", months[key])
        elif key.isdigit() and len(key) <= 6:
            value = ("number", int(key))
        elif m := re.fullmatch(r"q(\d{1,2})(?:[ -]+(\d{4}))?", key):
            value = ("quarter" if m[2] else "q", int(m[2] or 0), int(m[1]))
        else:
            try:
                value = ("date", date.fromisoformat(key + "-01" if len(key) == 7 else key))
            except ValueError:
                return groups
        keys[label] = value
    if len({v[0] for v in keys.values()}) != 1:
        return groups
    return dict(sorted(groups.items(), key=lambda pair: keys[pair[0]]))


def headline_kpi(f):
    """Never label a chart point as the aggregate of a whole column."""
    summary = f.get("summary")
    if not summary:
        return None
    name = plain(f["metricName"]).replace("%", "").strip()
    if "total" in summary:
        return dict(label=name, value=summary["total"])
    return dict(label="Median " + name if f["stat"].startswith("Median ") else "Avg. " + name,
                value=summary["median" if f["stat"].startswith("Median ") else "average"])


def finding(c, columns, rows, focus):
    key = plain(c["name"])
    triples = c["parsed"]
    numbers = [n for n, _, _ in triples]
    unit = triples[0][1] or ("%" if "%" in key else "")
    name = key.replace("%", "").strip() or key
    if name.casefold() == "pass" and unit == "%":
        name = "Pass rate"
    total = sum(numbers, Decimal(0))
    missing = len(rows) - len(numbers)
    note = f"{name} ranges from {fmt(min(numbers),unit)} to {fmt(max(numbers),unit)} across {len(numbers):,} numeric entries."
    if missing:
        note += f" Excludes {missing:,} blank or nonnumeric entries."
    use_median = bool(re.search(r"\bmedian\b", focus, re.I))
    additive = (
        not use_median
        and unit != "%"
        and (
            bool(ADDITIVE.search(key))
            or (bool(re.search(r"\bdiscounts?\b", key, re.I)) and bool(unit))
        )
        and not INTENSIVE.search(key)
    )
    labels = [
        q
        for q in columns
        if not q["numeric"]
        and not q["mixed"]
        and q["counts"]
        and not q["missing"]
        and not PRIVATE.search(plain(q["name"]))
        and (not q["identifier"] or TIME.match(q["name"]))
        and 2 <= len(q["counts"])
        and max(map(len, q["counts"])) <= 35
    ]
    labels.sort(
        key=lambda q: (not TIME.match(q["name"]), len(q["counts"]) > 12, q["i"])
    )
    dim = next(
        (
            q
            for q in labels
            if len(q["counts"]) == len(rows)
            or additive
            or use_median
            or (2 <= len(q["counts"]) <= 12 and len(numbers) >= 4)
            or (len(numbers) >= 8 and not q["identifier"])
        ),
        None,
    )
    chart = None
    avg_all = total / Decimal(len(numbers))
    med_all = median(numbers)
    stat = f"{name} ranged from {fmt(min(numbers),unit)} to {fmt(max(numbers),unit)}."
    title = name
    message = stat
    emphasis = ""
    bullets = []
    if additive:
        stat = f"{name} totaled {fmt(total,unit)}."
        if name.casefold() in {"received", "closed"}:
            stat = f"{fmt(total,unit)} {name.lower()} in total."
        message = (
            f"The {len(numbers):,} recorded values total {fmt(total,unit)} "
            f"(average {fmt(avg_all.quantize(Decimal('0.01')), unit)}, range {fmt(min(numbers), unit)} to {fmt(max(numbers), unit)})."
        )
        emphasis = fmt(total, unit)
        note += " The total uses numeric entries only."
    if use_median:
        emphasis = fmt(med_all, unit)
        stat = f"Median {name.lower()} was {emphasis}."
        message = stat
    if dim:
        groups = defaultdict(list)
        for n, _, r in triples:
            groups[cell(r, dim["i"])].append((n, r))
        ordered = bool(TIME.match(dim["name"]))
        year_agg = False
        if ordered:
            groups = chronological(groups)
        if ordered and len(groups) > 24:
            by_year = defaultdict(list)
            for k, g in groups.items():
                match = re.search(r"(?:19|20)\d{2}", str(k))
                if match:
                    by_year[match.group(0)].extend(g)
            if len(by_year) == 1 and all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", k) for k in groups):
                by_month = defaultdict(list)
                for k, values in groups.items():
                    by_month[k[:7]].extend(values)
                if len(by_month) >= 2:
                    groups = dict(by_month)
            if 2 <= len(by_year) < len(groups) and sum(map(len, by_year.values())) == len(triples):
                groups = dict(sorted(by_year.items()))
                year_agg = True
        use_avg = (
            not use_median
            and not additive
            and any(len(group) > 1 for group in groups.values())
        )
        pts = [
            point(
                k,
                (
                    median(x[0] for x in g)
                    if use_median
                    else (
                        (sum((x[0] for x in g), Decimal(0)) / Decimal(len(g))).quantize(
                            Decimal("0.01")
                        )
                        if use_avg
                        else sum(x[0] for x in g)
                    )
                ),
                unit,
                [x[1] for x in g],
            )
            for k, g in groups.items()
        ]
        if len(pts) >= 2:
            high = max(pts, key=lambda p: p["value"])
            low = min(pts, key=lambda p: p["value"])
            equal = high["value"] == low["value"]
            if not ordered:
                pts.sort(key=lambda p: -p["value"])
            axis = "Year" if year_agg else "Month" if ordered and all(re.fullmatch(r"\d{4}-\d{2}", k) for k in groups) else plain(dim["name"])
            metric = (
                ("Median " if use_median else "Average " if use_avg else "") + name
            )
            if equal:
                title = f"{metric} was the same across all {len(pts)} groups"
                message = f"Each group recorded {high['display']}."
                if additive and len(pts) <= 8:
                    chart = dict(name=metric, category=axis, points=pts)
                    emphasis = ""
                    subjects = f"{pts[0]['label']} and {pts[1]['label']}" if len(pts) == 2 else f"All {len(pts)} {axis.lower()} groups"
                    message = f"{subjects} each recorded {high['display']} in {name.lower()}."
                    bullets = [stat, f"Each group accounted for {1/len(pts):.1%} of the total."] if total > 0 and min(numbers) >= 0 else [stat]
            elif ordered:
                first, last = pts[0], pts[-1]
                title = f"{metric} by {axis.lower()}"
                message = f"{metric} stood at {first['display']} in {first['label']} and {last['display']} in {last['label']}."
                if unit == "%" and not use_median and first["value"] != last["value"]:
                    delta = Decimal(str(last["value"])) - Decimal(str(first["value"]))
                    gap = fmt(abs(delta), "")
                    word = "point" if abs(delta) == 1 else "points"
                    message = f"{metric} was {gap} percentage {word} {'higher' if delta>0 else 'lower'} in {last['label']} ({last['display']}) than in {first['label']} ({first['display']})."
                if len(pts) > 2 and high not in [first, last]:
                    message += (
                        f" {high['label']} had the highest value at {high['display']}."
                    )
                if not additive:
                    stat = f"{metric} was {first['display']} in {first['label']} and {last['display']} in {last['label']}."
            else:
                title = f"{metric} by {axis.lower()}"
                if sum(p["value"] == high["value"] for p in pts) == 1:
                    title = (
                        f"{high['label']} led in {metric.lower()}"
                        if metric.casefold()
                        not in {"received", "closed", "pending", "units"}
                        else f"{metric} by {axis.lower()}"
                    )
                message = f"{high['label']} recorded {high['display']}, compared with {low['display']} for {low['label']}."
                if additive and total > 0 and min(numbers) >= 0:
                    share = Decimal(str(high["value"])) / total
                    message = f"{high['label']} accounted for {high['display']} of {fmt(total,unit)} in {name.lower()} ({share:.1%})."
                    if name.lower() in {
                        "received",
                        "closed",
                        "units",
                        "placements",
                        "orders",
                        "applications",
                        "visits",
                        "shipments",
                    }:
                        message = f"{high['label']} accounted for {share:.1%} of the total ({high['display']} of {fmt(total,unit)})."
                    if len(pts) > 2:
                        message += f" {pts[1]['label']} recorded {pts[1]['display']}."
            if not equal:
                if ordered and len(pts) <= 24:
                    chart = dict(name=metric, category=axis, points=pts)
                    emphasis = ""
                elif not ordered and len(pts) <= 12:
                    chart = dict(name=metric, category=axis, points=pts)
                    emphasis = ""
                elif not ordered and len(pts) > 12:
                    remaining = pts[6:]
                    group_rows = [
                        r for p in remaining for _, r in groups[p["label"]]
                    ]
                    rest = [
                        n for p in remaining for n, _ in groups[p["label"]]
                    ]
                    if use_median:
                        other = median(rest)
                    elif additive:
                        other = sum(rest, Decimal(0))
                    else:
                        other = (
                            sum(rest, Decimal(0)) / Decimal(len(rest))
                        ).quantize(Decimal("0.01"))
                    chart = dict(
                        name=metric,
                        category=axis,
                        points=pts[:6]
                        + [point("Other groups", other, unit, group_rows)],
                    )
                    emphasis = ""
            if chart and not equal:
                bullets = [
                    f"Leader: {high['label']} ({high['display']}).",
                    f"Lowest: {low['label']} ({low['display']}).",
                    f"Overall spread: {fmt(min(numbers), unit)} to {fmt(max(numbers), unit)} across {len(numbers):,} entries.",
                ]
                if any(p["label"] == "Other groups" for p in chart["points"]):
                    bullets[2] = (
                        f"Other groups combine the remaining {len(pts) - 6:,} groups; "
                        f"{fmt(min(numbers), unit)} to {fmt(max(numbers), unit)} overall."
                    )
                if ordered:
                    change = Decimal(str(pts[-1]["value"])) - Decimal(str(pts[0]["value"]))
                    bullets = [
                        f"Peak in {high['label']} at {high['display']}.",
                        f"Low in {low['label']} at {low['display']}.",
                    ]
                    if additive and not missing:
                        bullets.append(stat)
                    elif unit != "%" and change:
                        bullets.append(f"Net change from {pts[0]['label']} to {pts[-1]['label']}: {fmt(change, unit)}.")
                elif len(pts) <= 12:
                    gap = Decimal(str(high["value"])) - Decimal(str(low["value"]))
                    spread = f"{fmt(gap)} percentage points" if unit == "%" else fmt(gap, unit)
                    bullets = [
                        f"The gap between {high['label']} and {low['label']} was {spread}.",
                        f"{low['label']} recorded {low['display']}." if additive else f"Average across {len(numbers):,} entries: {fmt(avg_all, unit)}.",
                    ]
                    if additive and len(pts) > 2 and min(numbers) >= 0 and total > 0:
                        share = sum(Decimal(str(p["value"])) for p in pts[:2]) / total
                        bullets.insert(0, f"{high['label']} and {pts[1]['label']} together contributed {share:.1%} of {name.lower()}.")
                bullets = bullets[:3]
    if not chart and dim is None and len(numbers) >= 8 and min(numbers) != max(numbers):
        bins = histogram_bins(numbers, triples, unit)
        if len(bins) >= 2:
            chart = dict(
                name="Records",
                category=name,
                points=[
                    point(label, count, "", bin_rows)
                    for label, count, bin_rows in bins
                ],
            )
            common = max(bins, key=lambda item: item[1])
            title = f"Distribution of {name.lower()}"
            message = (
                f"{name} ranged from {fmt(min(numbers), unit)} to {fmt(max(numbers), unit)} "
                f"across {len(numbers):,} entries; the most common band was "
                f"{common[0]} with {int(common[1]):,} entries."
            )
            bullets = [
                f"Most common band: {common[0]} · {int(common[1]):,} entries.",
                f"Central tendency: average {fmt(avg_all.quantize(Decimal('0.01')), unit)}, median {fmt(med_all, unit)}.",
                f"Coverage: {len(numbers):,} of {len(rows):,} entries populated.",
            ]
    if not chart and not emphasis:
        if min(numbers) == max(numbers):
            emphasis = fmt(numbers[0], unit)
            message = f"All {len(numbers):,} recorded values are the same ({emphasis})."
            stat = f"{name} was {emphasis} in all {len(numbers):,} entries."
        else:
            emphasis = fmt(max(numbers), unit)
            title = (
                "Highest recorded " + name.lower()
                if name.casefold() != "pending"
                else "Largest pending count"
            )
            message = (
                f"{name} ranged from {fmt(min(numbers),unit)} to {emphasis} across {len(numbers):,} entries "
                f"(average {fmt(avg_all.quantize(Decimal('0.01')), unit)}, median {fmt(med_all, unit)})."
            )
            bullets = [
                f"Maximum: {emphasis} · Minimum: {fmt(min(numbers), unit)}.",
                f"Central tendency: average {fmt(avg_all.quantize(Decimal('0.01')), unit)}, median {fmt(med_all, unit)}.",
                f"Coverage: {len(numbers):,} of {len(rows):,} entries populated.",
            ]
    if missing:
        warning = (
            "One entry has no numeric value."
            if missing == 1
            else f"{missing:,} entries have no numeric value."
        )
        if missing == 1 and dim:
            empty = next((cell(r, dim["i"]) for r in rows if not cell(r, c["i"])), None)
            if empty:
                warning = f"{empty} has a blank entry for {name}."
        message += " " + warning
        stat += " " + warning
    summary = dict(
        count=len(numbers),
        minimum=fmt(min(numbers), unit),
        average=fmt(avg_all.quantize(Decimal("0.01")), unit),
        median=fmt(med_all, unit),
        maximum=fmt(max(numbers), unit),
    )
    if additive:
        summary["total"] = fmt(total, unit)
    return dict(
        title=title,
        message=message,
        stat=stat,
        notes=note,
        chart=chart,
        emphasis=emphasis,
        bullets=bullets,
        kind="comparison" if chart else "finding",
        rows=rows,
        metricName=c["name"],
        summary=summary,
    )


def paired_measures(first, second):
    """Join comparable measures from one table by group, independent of rank."""
    a, b = first.get("chart"), second.get("chart")
    if not (a and b and first.get("summary") and second.get("summary")):
        return None
    if a["category"] != b["category"] or a["name"] == b["name"]:
        return None
    if not 2 <= len(b["points"]) <= 7 or len(a["points"]) != len(b["points"]):
        return None
    index = {p["label"]: p for p in a["points"]}
    if ("Other groups" in index or len(index) != len(a["points"])
            or set(index) != {p["label"] for p in b["points"]}):
        return None
    rows = [[p["label"], index[p["label"]]["display"], p["display"]] for p in b["points"]]
    matrix = [[a["category"], a["name"], b["name"]], *rows]
    if any(len(str(cell)) > 22 for row in matrix for cell in row):
        return None
    return matrix


def general(groups, add, title):
    findings = [(t, f) for t, items in groups for f in items]
    ids = refs([r for t, _ in groups for r in t["rows"]])
    first = findings[0][1]
    subject = re.sub(r"\s+", " ", title).strip()
    if len(groups) > 1:
        subject = subject.split(" and ")[0] + " review"
    fields = [plain(f["metricName"]) for _, f in findings]
    metric_fields = [plain(f["metricName"]) for _, f in findings if f.get("summary")]
    topics = list(
        dict.fromkeys(
            "Pass rate" if x.lower().strip() == "pass %" else x.replace("%", "").strip()
            for x in (metric_fields or fields)[:3]
        )
    )
    subtitle = (
        ", ".join(topics[:-1]) + " and " + topics[-1] if len(topics) > 1 else topics[0]
    )
    if first.get("chart") and not subject.casefold().endswith(" review"):
        subtitle += " by " + first["chart"]["category"].lower()
    def line(t, f):
        return (t["location"].strip() + " · " if len(groups) > 1 else "") + f["stat"]

    kpis = [k for _, f in findings if (k := headline_kpi(f)) and len(k["value"]) <= 18 and len(k["label"]) <= 24][:3]
    opening_bullets = [] if kpis and len(groups) == 1 else [line(t, f) for t, f in findings[:2] if len(line(t, f)) < 115]
    opening = add(
        subject,
        subtitle if subtitle.casefold() != subject.casefold() else first["stat"],
        first["notes"],
        ids,
        "context",
        "opening",
        bullets=opening_bullets,
    )

    if len(groups) == 1 and kpis:
        opening["kpis"] = kpis
    # Give related measures a common scale of comparison without mixing their units.
    if (
        len(groups) == 1
        and 2 <= len(findings) <= 4
        and all(f.get("chart") for _, f in findings)
    ):
        data = [f["chart"] for _, f in findings]
        axis = data[0]["category"]
        labels = [p["label"] for p in data[0]["points"]]
        lookups = [{p["label"]: p["display"] for p in d["points"]} for d in data]
        if (
            2 <= len(labels) <= 7
            and "Other groups" not in labels
            and all(d["category"] == axis for d in data)
            and all(set(g) == set(labels) for g in lookups)
            and len({d["name"] for d in data}) == len(data)
        ):
            names = [d["name"] for d in data]
            notes = "\n".join(f["notes"] for _, f in findings)
            v = add(
                first["title"],
                first["message"],
                first["notes"],
                ids,
                "comparison",
                "chart",
                data[0],
                bullets=first.get("bullets", [])[:2],
            )
            v.update(priority=97, fields=fields[:1])
            last = findings[-1][1]
            detail = (
                last["stat"]
                if TIME.match(axis)
                else last["chart"]["name"] + " · " + last["message"]
            )
            if len(data) == 2 and not TIME.match(axis):
                # Compare the paired results directly instead of reciting another ranking.
                detail = f"{labels[0]} recorded {lookups[0][labels[0]]} in {names[0].lower()} and {lookups[1][labels[0]]} in {names[1].lower()}."
                if names[1].lower() in {
                    "units",
                    "orders",
                    "tickets",
                    "visits",
                    "placements",
                }:
                    detail = f"{labels[0]} recorded {lookups[0][labels[0]]} in {names[0].lower()} across {lookups[1][labels[0]]} {names[1].lower()}."
            if len(data) > 2 and len(detail) + len(findings[1][1]["stat"]) < 165:
                detail = findings[1][1]["stat"] + " " + detail
            table = add(
                "Results by " + axis.lower(), detail, notes, ids, "comparison", "table"
            )
            table.update(
                priority=94,
                fields=fields,
                matrix=[
                    [axis, *names],
                    *[[k, *[g[k] for g in lookups]] for k in labels],
                ],
            )
            # Use the original values and units, ordered by the table rows.
            # Never parse formatted table cells back into approximate numbers.
            series = data[-1]
            by_label = {p["label"]: p for p in series["points"]}
            table["companion"] = dict(
                name=series["name"], category=axis,
                points=[
                    {k: by_label[label][k] for k in ("label", "value", "display", "unit")}
                    for label in labels
                ],
            )
            leaders = [max(d["points"], key=lambda p: p["value"]) for d in data]
            summary_title = "Key findings"
            if len({lead["label"] for lead in leaders}) == 1 and all(
                sum(p["value"] == lead["value"] for p in d["points"]) == 1
                for d, lead in zip(data, leaders)
            ):
                leader = leaders[0]["label"]
                summary_title = (
                    f"All measures peaked in {leader}"
                    if TIME.match(axis)
                    else (
                        f"{leader} led on both measures"
                        if len(data) == 2
                        else f"{leader} led on all {len(data)} measures"
                    )
                )
            recap = add(
                summary_title,
                first["stat"],
                notes,
                ids,
                "finding",
                "closing",
                bullets=[f["stat"] for _, f in findings[1:]],
            )
            recap.update(priority=99, section="Summary", keepHeadline=True)
            return
    pair = paired_measures(first, findings[1][1]) if len(groups) == 1 and len(findings) >= 3 else None
    takeaway = ""
    if pair:
        a, b = first["chart"], findings[1][1]["chart"]
        peaks = [max(series["points"], key=lambda p: p["value"]) for series in (a, b)]
        if all(sum(pt["value"] == peak["value"] for pt in series["points"]) == 1
               for series, peak in zip((a, b), peaks)):
            if peaks[0]["label"] == peaks[1]["label"]:
                takeaway = f"{peaks[0]['label']} had the highest {a['name'].lower()} and {b['name'].lower()}"
            else:
                takeaway = f"{a['name']} peaked in {peaks[0]['label']} and {b['name'].lower()} in {peaks[1]['label']}"
    if len(findings) >= 3:
        picks = []
        for item in findings:
            if not any(item[0] is other[0] for other in picks):
                picks.append(item)
        for item in findings:
            if item not in picks:
                picks.append(item)
        picks = picks[:4]
        summary = add(
            takeaway if takeaway and len(takeaway) <= 64 else "Key findings",
            line(*picks[0]),
            "\n".join(f["notes"] for t, f in picks),
            ids,
            "finding",
            "essay",
            bullets=[line(t, f) for t, f in picks[1:] if line(t, f) != picks[0][1]["message"]],
        )
        summary.update(priority=99, section="Executive summary")
    for n, (t, f) in enumerate(findings):
        headline = f["title"]
        if len(groups) > 1:
            headline = t["location"].strip() + " · " + headline
        if n == 1 and pair:
            axis, one, two = pair[0]
            label, left, right = pair[1]
            message = f"{label} recorded {left} in {one.lower()} and {right} in {two.lower()}."
            if two.lower() in {"units", "orders", "tickets", "visits", "placements"}:
                message = f"{label} recorded {left} in {one.lower()} across {right} {two.lower()}."
            table = add(
                f"{one} and {two.lower()} by {axis.lower()}", message,
                first["notes"] + "\n" + f["notes"], refs(f["rows"] + first["rows"]),
                "comparison", "table", f["chart"], bullets=f.get("bullets", [])[:2],
            )
            table.update(matrix=pair, companion=f["chart"], priority=93, fields=fields[:2])
            continue
        v = add(
            headline,
            f["message"],
            f["notes"],
            refs(f["rows"]),
            f["kind"],
            "chart" if f["chart"] else "statistic",
            f["chart"],
            f["emphasis"],
            bullets=f.get("bullets"),
        )
        v.update(fields=[f["metricName"]], priority=92 if n == 0 else 72)
    if len(findings) == 1:
        f = findings[0][1]
        summary = f.get("summary")
        metric_name = plain(f["metricName"])
        if summary:
            stats = [
                ("Records", f"{summary['count']:,}"),
                ("Minimum", summary["minimum"]),
                ("Average", summary["average"]),
                ("Median", summary["median"]),
                ("Maximum", summary["maximum"]),
            ]
            if summary.get("total") is not None:
                stats.insert(1, ("Total", summary["total"]))
            table = add(
                "Summary statistics · " + metric_name,
                f"{metric_name} summarized across {summary['count']:,} populated entries in the source table.",
                f["notes"],
                ids,
                "finding",
                "table",
                bullets=[
                    f"Minimum: {summary['minimum']}.",
                    f"Average: {summary['average']} · Median: {summary['median']}.",
                    f"Maximum: {summary['maximum']}.",
                ],
            )
            table.update(
                priority=90,
                fields=[f["metricName"]],
                matrix=[["Statistic", "Value"], *[[key, value] for key, value in stats]],
            )
        close = add(
            "Summary & key takeaways",
            f["stat"],
            f["notes"],
            refs(f["rows"]),
            "finding",
            "closing",
            bullets=list(f.get("bullets", []))[:2] or [f["stat"]],
        )
        close.update(priority=100, section="Summary", keepHeadline=True)
    elif len(findings) == 2 and all(f.get("summary") for _, f in findings):
        matrix = [["Metric", "Minimum", "Average", "Median", "Maximum"]]
        for _, f in findings:
            s = f["summary"]
            matrix.append(
                [
                    plain(f["metricName"]),
                    s["minimum"],
                    s["average"],
                    s["median"],
                    s["maximum"],
                ]
            )
        stats_table = add(
            "Summary statistics",
            "Summary statistics for "
            + plain(findings[0][1]["metricName"])
            + " and "
            + plain(findings[1][1]["metricName"])
            + " across the source entries.",
            "\n".join(f["notes"] for _, f in findings),
            ids,
            "finding",
            "table",
            bullets=[
                f"Minimum: {findings[0][1]['summary']['minimum']} to {findings[1][1]['summary']['minimum']}.",
                f"Maximum: {findings[0][1]['summary']['maximum']} to {findings[1][1]['summary']['maximum']}.",
            ],
        )
        stats_table.update(
            priority=88,
            fields=[f["metricName"] for _, f in findings],
            matrix=matrix,
        )
    if len(findings) >= 3:
        missing = [
            (t, f)
            for t, f in findings
            if "no numeric value." in f["stat"] or "a blank entry for" in f["stat"]
        ]
        duplicates = sum(
            len(t["rows"]) - len({tuple(row["values"]) for row in t["rows"]})
            for t, _ in groups
        )
        if missing or duplicates:
            actions = [
                f"Check missing values in {plain(f['metricName'])}."
                for t, f in missing[:3]
            ]
            if duplicates:
                actions.insert(
                    0,
                    (
                        "One row repeats exactly."
                        if duplicates == 1
                        else f"{duplicates:,} rows repeat exactly."
                    )
                    + " Confirm that each entry belongs in the totals.",
                )
        else:
            actions = []
        key_points = [line(t, f) for t, f in findings[:3]]
        message = key_points[0]
        details = actions + [x for x in key_points[1:] if x != message]
        if len(groups) == 1 and first.get("chart") and not actions:
            message = first["bullets"][0] if first.get("bullets") else first["message"]
            details = [first["message"], *[f["message"] for _, f in findings[1:3] if f["message"] != first["message"]]]
        if takeaway and not actions:
            # The combined statement belongs to the two measures. Keep a separate
            # dimension in the recap instead of repeating the same ranking twice.
            details = [takeaway + ".", *(f["message"] for _, f in findings[2:4])]
        close = add(
            "Data checks" if actions else "What the results show",
            message,
            "\n".join(f["notes"] for _, f in findings[:4]),
            ids,
            "finding",
            "closing",
            bullets=list(dict.fromkeys(x for x in details if x != message))[:3],
        )
        close.update(priority=100, section="Conclusion", keepHeadline=True)
    elif len(findings) == 2:
        msg = " ".join(line(t, f) for t, f in findings)
        if len(msg) <= 220:
            v = add(
                "Conclusion & key takeaways",
                "In conclusion, " + msg,
                "\n".join(f["notes"] for t, f in findings),
                ids,
                "finding",
                "closing",
            )
            v.update(priority=95, section="Conclusion", keepHeadline=True)


def balance(result):
    """Choose visual forms after sizing. Keep every bound series available for edits."""
    slides = result["outline"]
    result["briefing"] = True
    charts = 0
    cycle_idx = 0
    limit = max(3, (len(slides) * 2) // 3)
    for i, v in enumerate(slides):
        chart = v.get("chart")
        if v["type"] != "chart" or not chart:
            continue
        pts = chart["points"]
        if TIME.match(chart.get("category", "")) or (charts < limit and (not i or slides[i - 1]["type"] != "chart")):
            charts += 1
            if not v.get("plotOverride") and v.get("plot") != "flow":
                all_pos = all(p["value"] > 0 for p in pts)
                is_time = bool(TIME.match(chart.get("category", "")))
                is_comp = "composition" in v.get("title", "").lower() or chart.get("name") == "Records"
                if is_time:
                    v.update(plot="line" if len(pts) >= 4 else "flow", plotOverride=True)
                elif is_comp and all_pos and 2 <= len(pts) <= 6:
                    chosen = "donut" if cycle_idx % 2 else "pie"
                    cycle_idx += 1
                    v.update(plot=chosen, plotOverride=True)
                elif 2 <= len(pts) <= 8:
                    chosen = "dot" if len(pts) == 2 or chart["name"].startswith(("Average ", "Median ")) else "bar"
                    v.update(plot=chosen, plotOverride=True)
            continue
        if len(pts) <= 12 and (
            not v["bullets"]
            or not (
                len(pts) <= 4
                and len(pts) == len(v["bullets"])
                and all(b.startswith(p["label"] + " · ") for b, p in zip(v["bullets"], pts))
            )
        ):
            v["type"] = "table"
            v["matrix"] = [[chart["category"], chart["name"]]] + [
                [p["label"], p["display"]] for p in pts
            ]
            if (
                len(pts) <= 7
                and isinstance(chart.get("name"), str)
                and len(chart["name"]) <= 30
                and isinstance(chart.get("category"), str)
                and len(chart["category"]) <= 30
                and all(
                    len(str(p.get("label", ""))) <= 24
                    and len(str(p.get("display", ""))) <= 14
                    for p in pts
                )
            ):
                v["companion"] = chart
        elif (
            len(pts) <= 4
            and len(pts) == len(v["bullets"])
            and all(b.startswith(p["label"] + " · ") for b, p in zip(v["bullets"], pts))
        ):
            v["matrix"] = [
                [chart["category"], "Description and reference value", chart["name"]]
            ] + [
                [p["label"], b.split(" · ", 1)[1], p["display"]]
                for p, b in zip(pts, v["bullets"])
            ]
            v.update(type="table", bullets=[])
        else:
            continue
        v["rationale"] = "Show the exact values alongside a visual comparison."
        if v.get("baseline") is not None:
            v["baseline"].update(matrix=v["matrix"], bullets=v["bullets"])
    return result
