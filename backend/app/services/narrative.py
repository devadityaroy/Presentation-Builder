"""Make a distinction between measures, categories, and display choices."""

import re
from collections import defaultdict
from decimal import Decimal
from statistics import median
from .analysis import cell, fmt, point, refs

ADDITIVE = re.compile(
    r"\b(sales|revenue|expenses?|costs?|income|spend|orders|units|quantity|qty|amount|profit|downloads|visits|applications|tickets|shipments|placements|received|closed|counts?|volume|transactions|hours|enrolments|enrollments)\b",
    re.I,
)
INTENSIVE = re.compile(
    r"\b(average|mean|median|rate|margin|percent|share|price|per|ratio|balance|index|score|cumulative|ytd|unit cost)\b|%",
    re.I,
)
TIME = re.compile(r"^(month|period|quarter|day|week|year|date|fy)$", re.I)
PRIVATE = re.compile(
    r"\b(phone|email|mobile|person|name|address|passport|contact|notes|identifier|account|ssn|id|password)\b",
    re.I,
)


def plain(s):
    return re.sub(r"\s+", " ", s.replace("_", " ")).strip()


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
        and bool(ADDITIVE.search(key))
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
        (q for q in labels if len(q["counts"]) == len(rows) or additive or use_median),
        None,
    )
    chart = None
    stat = f"{name} ranged from {fmt(min(numbers),unit)} to {fmt(max(numbers),unit)}."
    title = name
    message = stat
    emphasis = ""
    if additive:
        stat = f"{name} totaled {fmt(total,unit)}."
        if name.casefold() in {"received", "closed"}:
            stat = f"{fmt(total,unit)} {name.lower()} in total."
        message = f"The {len(numbers):,} recorded values total {fmt(total,unit)}."
        emphasis = fmt(total, unit)
        note += " The total uses numeric entries only."
    if use_median:
        emphasis = fmt(median(numbers), unit)
        stat = f"Median {name.lower()} was {emphasis}."
        message = stat
    if dim:
        groups = defaultdict(list)
        for n, _, r in triples:
            groups[cell(r, dim["i"])].append((n, r))
        ordered = bool(TIME.match(dim["name"]))
        pts = [
            point(
                k,
                median(x[0] for x in g) if use_median else sum(x[0] for x in g),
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
            axis = plain(dim["name"])
            metric = ("Median " if use_median else "") + name
            if equal:
                title = f"{metric} was the same across all {len(pts)} groups"
                message = f"Each group recorded {high['display']}."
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
            if not equal and len(pts) <= 12:
                chart = dict(name=metric, category=axis, points=pts)
                emphasis = ""
            elif not equal and additive and not ordered:
                remaining = pts[6:]
                group_rows = [r for p in remaining for _, r in groups[p["label"]]]
                rest = sum(n for p in remaining for n, r in groups[p["label"]])
                chart = dict(
                    name=metric,
                    category=axis,
                    points=pts[:6] + [point("Other groups", rest, unit, group_rows)],
                )
                emphasis = ""
    if not chart and not emphasis:
        if min(numbers) == max(numbers):
            emphasis = fmt(numbers[0], unit)
            message = f"All {len(numbers):,} recorded values are the same."
            stat = f"{name} was {emphasis} in all {len(numbers):,} entries."
        else:
            emphasis = fmt(max(numbers), unit)
            title = (
                "Highest recorded " + name.lower()
                if name.casefold() != "pending"
                else "Largest pending count"
            )
            message = f"The lowest value was {fmt(min(numbers),unit)} across {len(numbers):,} entries."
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
    return dict(
        title=title,
        message=message,
        stat=stat,
        notes=note,
        chart=chart,
        emphasis=emphasis,
        kind="comparison" if chart else "finding",
        rows=rows,
        metricName=c["name"],
    )


def general(groups, add, title):
    findings = [(t, f) for t, items in groups for f in items]
    ids = refs([r for t, _ in groups for r in t["rows"]])
    first = findings[0][1]
    subject = re.sub(r"\s+", " ", title).strip()
    if len(groups) > 1:
        subject = subject.split(" and ")[0] + " review"
    fields = [plain(f["metricName"]) for _, f in findings]
    topics = list(
        dict.fromkeys(
            "Pass rate" if x.lower().strip() == "pass %" else x.replace("%", "").strip()
            for x in fields[:3]
        )
    )
    subtitle = (
        ", ".join(topics[:-1]) + " and " + topics[-1] if len(topics) > 1 else topics[0]
    )
    if first.get("chart") and not subject.casefold().endswith(" review"):
        subtitle += " by " + first["chart"]["category"].lower()
    add(
        subject,
        subtitle if subtitle.casefold() != subject.casefold() else first["stat"],
        first["notes"],
        ids,
        "context",
        "opening",
    )

    def line(t, f):
        return (t["location"].strip() + " · " if len(groups) > 1 else "") + f["stat"]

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
            recap.update(priority=99, section="Summary")
            return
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
            "Key findings",
            line(*picks[0]),
            "\n".join(f["notes"] for t, f in picks),
            ids,
            "finding",
            "essay",
            bullets=[line(t, f) for t, f in picks[1:]],
        )
        summary.update(priority=99, section="Executive summary")
    for n, (t, f) in enumerate(findings):
        headline = f["title"]
        if len(groups) > 1:
            headline = t["location"].strip() + " · " + headline
        v = add(
            headline,
            f["message"],
            f["notes"],
            refs(f["rows"]),
            f["kind"],
            "chart" if f["chart"] else "statistic",
            f["chart"],
            f["emphasis"],
        )
        v.update(fields=[f["metricName"]], priority=92 if n == 0 else 72)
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
            add(
                "Checks before sharing",
                actions[0],
                "Repeated rows are retained. Missing entries are excluded from the relevant measure.",
                ids,
                "finding",
                "closing",
                bullets=actions[1:],
            )
    elif len(findings) == 2:
        msg = " ".join(line(t, f) for t, f in findings)
        if len(msg) <= 220:
            v = add(
                "Results at a glance",
                msg,
                "\n".join(f["notes"] for t, f in findings),
                ids,
                "finding",
                "closing",
            )
            v.update(priority=95, section="Summary")


def balance(result):
    """Choose visual forms after sizing. Keep every bound series available for edits."""
    slides = result["outline"]
    result["briefing"] = True
    charts = 0
    limit = max(1, len(slides) // 3)
    for i, v in enumerate(slides):
        chart = v.get("chart")
        if v["type"] != "chart" or not chart:
            continue
        pts = chart["points"]
        if (
            charts < limit
            and (not i or slides[i - 1]["type"] != "chart")
            and not v["bullets"]
        ):
            charts += 1
            continue
        if len(pts) <= 12 and not v["bullets"]:
            v["type"] = "table"
            v["matrix"] = [[chart["category"], chart["name"]]] + [
                [p["label"], p["display"]] for p in pts
            ]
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
        v["rationale"] = "Show the exact values for comparison."
        if v.get("baseline") is not None:
            v["baseline"].update(matrix=v["matrix"], bullets=v["bullets"])
    return result
