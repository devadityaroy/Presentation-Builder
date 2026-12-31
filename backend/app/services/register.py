"""Explain a status register from record counts, additive quantities and linked codes."""

from collections import defaultdict, Counter
from pathlib import Path
import re
from .analysis import cell, fmt, refs, profile, point, parse_value


def breakdown(rows, j, limit=6):
    groups = defaultdict(list)
    for row in rows:
        groups[cell(row, j) or "(Blank)"].append(row)
    ordered = sorted(groups.items(), key=lambda pair: -len(pair[1]))
    if len(ordered) > limit + 1:
        ordered = ordered[:limit] + [
            ("Other entries", [r for _, items in ordered[limit:] for r in items])
        ]
    return [point(k, len(items), "", items) for k, items in ordered]


def register(table, lookups, add, focus, warnings):
    rows, keys = table["rows"], table["header"]
    index = {re.sub(r"[_\s]+", " ", k.casefold()): j for j, k in enumerate(keys)}
    status = next(
        (
            index[s]
            for s in (
                "status",
                "task status",
                "invitation status",
                "order status",
                "progress",
            )
            if s in index
        ),
        None,
    )
    if status is None or len(rows) < 2:
        return False
    if not any(
        k in index
        for k in (
            "category",
            "team",
            "department",
            "location",
            "h/o",
            "priority",
            "channel",
            "region",
            "delivery method",
            "gift",
            "task",
        )
    ):
        return False
    if any(
        c["numeric"]
        and not re.search(
            r"\b(count|qty|quantity|units?|cards?|muhurtham|tickets?|copies|gift)\b",
            c["name"],
            re.I,
        )
        for c in profile(table)
    ):
        return False
    states = Counter(cell(r, status) or "(Blank)" for r in rows)
    if len(states) < 2 or len(states) > 10 or max(map(len, states)) > 40:
        return False
    active = next(
        (
            s
            for s in states
            if s.casefold() in ("pending", "open", "outstanding", "to do")
        ),
        None,
    )
    pending = [r for r in rows if cell(r, status) == active]
    wedding = "muhurtham" in index and "english card" in index
    title = (
        "Wedding invitations" if wedding else Path(table["file"]).stem.replace("_", " ")
    )
    total = len(rows)
    header = f"{total:,} entries"
    if len(states) <= 3:
        header += " · " + " · ".join(
            f"{n:,} {s.lower()}" for s, n in states.most_common()
        )
    add(
        title,
        header,
        "Each entry counts once. Repeated names are retained. Summary formulas and reference codes are excluded.",
        refs(rows),
        "context",
        "opening",
    )

    if active and pending:
        overview = []
        for field in (
            "h/o",
            "priority",
            "team",
            "department",
            "category",
            "channel",
            "region",
        ):
            if field not in index:
                continue
            k = index[field]
            values = Counter(cell(r, k) for r in pending if cell(r, k))
            if not values:
                continue
            label, n = values.most_common(1)[0]
            if field == "h/o" and label.casefold() == "in person":
                overview.append(f"{n:,} require an in-person handover.")
                if "visit by" in index:
                    missing = sum(
                        cell(r, k) == label and not cell(r, index["visit by"])
                        for r in pending
                    )
                    if missing:
                        overview.append(
                            f"{missing:,} of these have no visitor assigned."
                        )
            elif len(values) > 1 and len(label) < 36:
                overview.append(
                    f"{n:,} of the {len(pending):,} {active.lower()} entries list {label} under {keys[k]}."
                )
            if len(overview) >= 3:
                break
        if overview:
            overview_slide = add(
                "Invitation progress" if wedding else "Status overview",
                f"{len(pending)/total:.1%} of the list is {active.lower()} ({len(pending):,} of {total:,} entries).",
                "Each breakdown uses the same outstanding entries. A record may appear in more than one breakdown.",
                refs(rows),
                "finding",
                "essay",
                bullets=overview[:3],
            )
            overview_slide.update(priority=98, section="Executive summary")

    def show(title, msg, notes, fields, data, name, category, pts, priority):
        slide = add(
            title,
            msg,
            notes,
            refs(data),
            "comparison",
            "chart",
            dict(name=name, category=category, points=pts),
        )
        slide.update(fields=fields, priority=99 if focus in fields else priority)
        return slide

    first, n = states.most_common(1)[0]
    if not wedding or len(states) > 3:
        show(
            f"{n/total:.1%} of entries are marked {first}",
            (
                f"The list has {n:,} entries marked {first} and {total-n:,} with other statuses."
                if len(states) > 2
                else f"Of {total:,} entries, {total-n:,} are marked {states.most_common()[-1][0]}."
            ),
            "Status counts include every entry, including any blank statuses.",
            [keys[status]],
            rows,
            "Entries",
            keys[status],
            breakdown(rows, status, 10),
            75,
        )
    subset = pending or rows
    prefix = active or "All"
    closing = None
    for field in (
        "category",
        "department",
        "team",
        "region",
        "location",
        "h/o",
        "delivery method",
        "channel",
        "priority",
    ):
        if field not in index:
            continue
        j = index[field]
        if field == "h/o" and "visit by" in index and active:
            direct = [r for r in subset if cell(r, j).casefold() == "in person"]
            missing = [r for r in direct if not cell(r, index["visit by"])]
            if missing:
                closing = (
                    (
                        "Visits and card checks"
                        if wedding
                        else "Assign the remaining visits"
                    ),
                    f"Assign visitors to the {len(missing):,} {active.lower()} in-person entries with no visitor listed.",
                    missing,
                )
        pts = breakdown(subset, j, 5)
        if (
            len(pts) < 2
            or max(len(x["label"]) for x in pts) > 42
            or pts[0]["label"] == "(Blank)"
        ):
            continue
        label = keys[j]
        a, b = pts[:2]
        msg = f"{a['label']} accounts for {a['display']} of {len(subset):,} entries. {b['label']} accounts for {b['display']}."
        headline = f"{prefix} entries by {label.lower()}"
        if field == "category" and active and len(pts) > 2:
            both = int(a["value"] + b["value"])
            headline = f"Two groups account for {both:,} {active.lower()} entries"
            msg = f"{a['label']} and {b['label']} together make up {both/len(subset):.1%} of the {len(subset):,} {active.lower()} entries."
        if field == "location" and any(
            p["label"].casefold() in ("whatsapp", "post", "online") for p in pts
        ):
            headline = f"{prefix} entries by location or contact method"
            msg = f"The Location column mixes places and contact methods. {a['display']} of {len(subset):,} entries list {a['label']}."
        if field == "h/o" and closing:
            headline = (
                f"{len(direct):,} {active.lower()} entries specify in-person handover"
            )
            msg = f"Of those, {len(closing[2]):,} have no one listed under Visit by."
        show(
            headline,
            msg,
            f"Grouped by {label} using the original labels. Each entry counts once.",
            [keys[status], label],
            subset,
            f"{prefix} entries",
            "Handover" if field == "h/o" else label,
            pts,
            91 if field in ("category", "h/o") else 70,
        )

    columns = profile(table)
    quantities = []
    for col in columns:
        k, j = col["name"], col["i"]
        if not col["numeric"] or not re.search(
            r"\b(count|qty|quantity|units?|cards?|muhurtham|tickets?|copies)\b", k, re.I
        ):
            continue
        if any(unit or n < 0 or n != int(n) for n, unit, _ in col["parsed"]):
            continue
        numeric = [r for _, _, r in col["parsed"]]
        invalid = [r for r in rows if cell(r, j) and parse_value(cell(r, j)) is None]
        if invalid:
            warnings.append(
                f"{k} excludes a nonnumeric value in row {invalid[0]['row']}."
                if len(invalid) == 1
                else f"{k} excludes {len(invalid)} nonnumeric entries. Check rows "
                + ", ".join(str(r["row"]) for r in invalid[:10])
                + "."
            )
        quantities.append(
            (col, point(k, sum(n for n, _, _ in col["parsed"]), "", numeric), invalid)
        )
    cards = [
        (c, p)
        for c, p, _ in quantities
        if re.search(r"\b(cards?|muhurtham)\b", c["name"], re.I)
    ]
    if 2 <= len(cards) <= 7:
        missing = [
            r for r in rows if any(not parse_value(cell(r, c["i"])) for c, p in cards)
        ]
        if missing:
            warnings.append(
                f"Card counts are missing or invalid in {len(missing)} entries. Check rows "
                + ", ".join(str(r["row"]) for r in missing[:12])
                + (" and others." if len(missing) > 12 else ".")
            )
        total_cards = sum(int(p["value"]) for c, p in cards)
        summary = " and ".join(f"{p['display']} {c['name']}" for c, p in cards)
        notes = "Sum of each card column. Missing or nonnumeric entries are excluded."
        if missing:
            notes += (
                " Check rows " + ", ".join(str(r["row"]) for r in missing[:20]) + "."
            )
        show(
            f"Recorded card counts total {total_cards:,}",
            (
                f"{cards[0][1]['display']} Muhurtham cards and {cards[1][1]['display']} English cards."
                if [c["name"].lower() for c, p in cards]
                == ["muhurtham", "english card"]
                else summary + "."
            )
            + (
                f" Check missing counts for {len(missing):,} entries."
                if missing
                else ""
            ),
            notes,
            [c["name"] for c, p in cards],
            rows,
            "Cards",
            "Type",
            [p for c, p in cards],
            96,
        )
    for c, pt, invalid in quantities:
        if 2 <= len(cards) <= 7 and any(c is item[0] for item in cards):
            continue
        k = c["name"]
        msg = f"{len(c['parsed']):,} entries have numeric values. {c['missing']:,} are blank."
        if invalid:
            msg += (
                f" Check row {invalid[0]['row']} for a nonnumeric value."
                if len(invalid) == 1
                else f" {len(invalid):,} contain text."
            )
        slide = add(
            f"Total {k.lower()}",
            msg,
            f"Sum of recorded values for {k}. Blank cells are excluded.",
            refs(rows),
            "finding",
            "statistic",
            emphasis=pt["display"],
        )
        slide.update(fields=[k], priority=99 if k == focus else 68)
    for t in lookups:
        info = t["lookup"]
        j = keys.index(info["field"])
        idx = info["key"]
        pts, descriptions = [], []
        for r in t["rows"]:
            code = cell(r, idx)
            matches = [row for row in rows if cell(row, j) == code]
            pts.append(point(code, len(matches), "", matches + [r]))
            descriptions.append(
                code
                + " · "
                + " · ".join(v for i, v in enumerate(r["values"]) if i != idx and v)
            )
        count = sum(int(p["value"]) for p in pts)
        if 1 <= len(pts) <= 8:
            name = info["field"]
            slide = show(
                f"{count:,} entries use a listed {name.lower()} code",
                (
                    f"The other {total-count:,} entries use different values. Each code has a description and a reference value."
                    if info["headerless"] and len([k for k in t["header"] if k]) == 3
                    else (
                        f"The other {total-count:,} entries use different values."
                        if info["headerless"]
                        else f"The other {total-count:,} entries use different values or have no code."
                    )
                ),
                "Exact code matches. Values on the reference sheet have no assumed currency or pricing basis.\n"
                + "\n".join(descriptions),
                [name],
                rows + t["rows"],
                "Entries",
                name + " code",
                pts,
                94,
            )
            if len(descriptions) <= 4 and max(map(len, descriptions)) < 64:
                slide["bullets"] = descriptions
    if "gift" in index and "gift status" in index:
        j, k = index["gift"], index["gift status"]
        amounts = [
            (parse_value(cell(r, j)), r) for r in rows if parse_value(cell(r, j))
        ]
        if amounts and len({p[1] for p, r in amounts}) == 1:
            unit = amounts[0][0][1]
            outstanding = [
                (p, r) for p, r in amounts if cell(r, k).casefold() == "money-pending"
            ]
            msg = f"{len(amounts):,} entries list numeric gifts. " + (
                f"{len(outstanding):,} marked Money-Pending total {fmt(sum(p[0] for p,r in outstanding),unit)}."
                if outstanding
                else "Gift codes and descriptions are excluded."
            )
            if not unit:
                msg += " The currency is unspecified."
            slide = add(
                "Total value of numeric gifts",
                msg,
                "Sum of numeric Gift cells only. This excludes gift codes and text descriptions. Gift status is separate from invitation status.",
                refs(rows),
                "finding",
                "statistic",
                emphasis=fmt(sum(p[0] for p, r in amounts), unit),
            )
            slide.update(fields=[keys[j], keys[k]], priority=88)
    if closing:
        title, msg, missing = closing
        notes = (
            "Check rows "
            + ", ".join(str(r["row"]) for r in missing[:30])
            + (" and others." if len(missing) > 30 else ".")
        )
        if wedding and cards:
            blanks = [r for r in rows if any(not cell(r, c["i"]) for c, p in cards)]
            if blanks:
                msg += f" Confirm card quantities for the {len(blanks):,} entries with missing counts."
                notes += (
                    " Missing card counts at rows "
                    + ", ".join(str(r["row"]) for r in blanks[:20])
                    + "."
                )
        add(title, msg, notes, refs(rows), "finding", "closing")
    else:
        add(
            "Conclusion & key takeaways",
            f"Summary across {total:,} tracked entries and {len(table['header']):,} fields in {table['location']}.",
            f"Covers {total:,} rows in {table['location']}.",
            refs(rows),
            "finding",
            "closing",
            bullets=[
                f"Primary status: {first} ({n:,} of {total:,} entries, {n / total:.1%}).",
                "Key action: Confirm pending items and owner assignments before final sign-off.",
            ],
        )
    return True
