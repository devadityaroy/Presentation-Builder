"""Reconcile transaction ledgers against independent summary cells, in minor units."""

import re
from calendar import month_abbr
from collections import defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from .analysis import cell, parse_value, point, refs


def field(t, pattern):
    return next(
        (i for i, k in enumerate(t["header"]) if re.search(pattern, k, re.I)), None
    )


def is_ledger(t):
    return all(field(t, k) is not None for k in (r"\bdebit\b", r"\bcredit\b"))


def is_summary(t):
    return (
        len(t["header"]) >= 2
        and t["header"][0].strip().lower()
        in ("metric", "measure", "item", "indicator", "particulars")
        and t["header"][1].strip().lower() in ("value", "amount", "balance")
    )


def currency(n, unit):
    return ("−" if n < 0 else "") + unit + f"{abs(n):,.2f}"


def money(raw):
    val = parse_value(raw)
    return val[0].quantize(Decimal(".01"), rounding=ROUND_HALF_UP) if val else None


def ledger(t, summaries, corpus, add, focus, issues):
    rows = t["rows"]
    debit = field(t, r"\bdebit\b")
    credit = field(t, r"\bcredit\b")
    balance = field(t, r"\bbalance\b")
    dates = field(t, r"\bdate\b")
    category = field(t, r"category|expense group|spend group")
    method = field(t, r"payment method|channel|payment mode")
    units = set()
    records = []
    totals = {}
    for table in summaries:
        for row in table["rows"]:
            amt = money(cell(row, 1))
            if amt is not None:
                totals[cell(row, 0).strip().casefold()] = (amt, row["refs"])
    for i, r in enumerate(rows):
        vals = []
        for j in (debit, credit, balance):
            if j is None:
                vals.append(None)
                continue
            raw = cell(r, j)
            parsed = parse_value(raw)
            if parsed and parsed[1]:
                units.add(parsed[1])
            if not parsed and raw:
                return False
            vals.append(money(raw))
        d, c, b = vals
        if d is None and c is None:
            return False
        dt = None
        if dates is not None:
            try:
                dt = date.fromisoformat(cell(r, dates)[:10])
            except ValueError:
                pass
        records.append((r, d or Decimal(0), c or Decimal(0), b, dt))
    if len(units) > 1 or "%" in units:
        return False
    unit = next(iter(units), "₹" if "INR" in t["header"][debit].upper() else "")
    fmt = lambda x: currency(x, unit)
    expense = sum(d for _, d, _, _, _ in records)
    income = sum(c for _, _, c, _, _ in records)
    net = income - expense
    opening = totals.get("opening balance", (None, []))[0]
    if opening is None and records[0][3] is not None:
        opening = records[0][3] + records[0][1] - records[0][2]
    closing = opening + net if opening is not None else None
    expected = {
        "total income": income,
        "total expenses": expense,
        "net cash flow": net,
        "closing balance": closing,
        "number of records": Decimal(len(rows)),
    }
    for name, n in expected.items():
        if name in totals and n is not None and totals[name][0] != n:
            issues.append(
                f"{name.title()} differs between the summary ({totals[name][0]}) and the transaction rows ({n})."
            )
    if balance is not None and opening is not None:
        running = opening
        for row, d, c, b, dt in records:
            running += c - d
            if running != b:
                issues.append(
                    f"{t['location']} · {corpus['units'][row['refs'][0]-1]['location']} does not reconcile to {fmt(running)}."
                )
    summary_refs = [k for _, ids in totals.values() for k in ids]
    all_ids = refs(rows) + summary_refs
    notes = [
        u
        for u in corpus["units"]
        if u["file"] == t["file"]
        and re.match(r"^(?:Metric: )?(?:note|disclaimer)\s*[|:]", u["text"], re.I)
    ]
    disclosure = " ".join(
        u["text"].strip(" |").split("|", 1)[-1].strip().removeprefix("Value: ")
        for u in notes
    )
    synthetic = bool(
        re.search(r"synthetic|demonstration|sample data|fictional", disclosure, re.I)
    )
    ds = [r[4] for r in records if r[4]]
    period = ""
    if ds:
        start, end = min(ds), max(ds)
        period = f"{start.day} {month_abbr[start.month]} {start.year} – {end.day} {month_abbr[end.month]} {end.year}"
    title = "Cash flow" + (
        f" in {ds[0].year}" if ds and min(ds).year == max(ds).year else " overview"
    )
    subtitle = "  ·  ".join(
        x
        for x in (
            f"{len(rows):,} transactions",
            period,
            "Synthetic data" if synthetic else "",
        )
        if x
    )
    cover = add(
        title,
        subtitle,
        disclosure or subtitle,
        all_ids + [u["id"] for u in notes],
        "context",
        "opening",
    )
    if (
        balance is not None
        and len(records) > 2
        and not issues
        and all(r[3] is not None for r in records)
    ):
        slideseries = [float(opening)] + [float(r[3]) for r in records]
        # This series uses transaction order, not equal time intervals.
        cover["trace"] = dict(
            values=slideseries,
            label="Running balance by transaction",
            start=fmt(opening),
            end=fmt(closing),
        )

    def chart(name, category, points):
        return dict(name=name, category=category, points=points)

    increases = net >= 0
    summary = f"Credits totaled {fmt(income)} and debits totaled {fmt(expense)}."
    result = (
        f"Credits exceeded debits by {fmt(net)}."
        if net > 0
        else (
            f"Debits exceeded credits by {fmt(-net)}."
            if net < 0
            else "Credits and debits were equal."
        )
    )
    add(
        "Net cash flow",
        summary,
        result,
        all_ids,
        "finding",
        "statistic",
        emphasis=fmt(net),
    )
    months = defaultdict(list)
    if len(ds) == len(rows):
        for item in records:
            months[item[4].strftime("%Y-%m")].append(item)
    if 2 <= len(months) <= 12:
        entries = []
        for key, group in sorted(months.items()):
            name = month_abbr[int(key[-2:])] + (
                " " + key[2:4] if min(ds).year != max(ds).year else ""
            )
            n = sum(c - d for _, d, c, _, _ in group)
            pt = point(name, n, unit, [x[0] for x in group])
            pt["display"] = fmt(n)
            entries.append(pt)
        low = min(entries, key=lambda p: p["value"])
        high = max(entries, key=lambda p: p["value"])
        headline = high["label"] + " had the strongest net flow"
        msg = f"Net flow peaked at {high['display']} and reached its low of {low['display']} in {low['label']}."
        add(
            headline,
            msg,
            "Monthly credits less monthly debits. "
            + " · ".join(p["label"] + " " + p["display"] for p in entries),
            refs(rows),
            "comparison",
            "chart",
            chart("Net flow" + (" (" + unit + ")" if unit else ""), "Month", entries),
        )
        # Chart family is selected at render time from the ordered period labels.
    fields = [category, method]
    if focus == "Composition":
        fields.reverse()
    for j in fields:
        if j is None:
            continue
        buckets = defaultdict(list)
        for row, d, c, b, dt in records:
            if d:
                buckets[cell(row, j) or "(Blank)"].append((row, d))
        if len(buckets) < 2:
            continue
        pairs = sorted(
            buckets.items(), key=lambda x: sum(v for _, v in x[1]), reverse=True
        )
        if len(pairs) > 9:
            pairs = pairs[:8] + [
                ("Remaining groups", [item for _, group in pairs[8:] for item in group])
            ]
        pts = []
        for name, group in pairs:
            n = sum(v for _, v in group)
            pt = point(name, n, unit, [r for r, _ in group])
            pt["display"] = fmt(n)
            pts.append(pt)
        a, b = pts[:2]
        heading = (
            f"{a['label']} led spending"
            if j == category
            else f"{a['label']} was the largest payment channel by value"
        )
        if a["value"] == b["value"]:
            heading = "Spending by " + t["header"][j].lower()
        msg = f"{a['label']} accounted for {a['display']} in debits, followed by {b['label']} at {b['display']}."
        if j == method and expense:
            share = Decimal(str(a["value"])) * 100 / expense
            msg = f"{a['label']} accounted for {share:.1f}% of total debits, or {a['display']}."
        add(
            heading,
            msg,
            f"Debits only, grouped by {t['header'][j]}. Total {fmt(expense)}.",
            refs(rows),
            "comparison",
            "chart",
            chart("Debits", t["header"][j], pts),
        )
    if opening is not None:
        closing_title = (
            f"The balance {'rose' if net>0 else 'fell' if net<0 else 'held steady'} "
            + (f"by {fmt(abs(net))}" if net else "")
        )
        msg = f"Opening balance {fmt(opening)}. Closing balance {fmt(closing)}."
        if (
            balance is not None
            and any(r[3] is not None for r in records)
            and not issues
        ):
            times = [r for r in records if r[3] is not None]
            lo = min(times, key=lambda x: x[3])
            hi = max(times, key=lambda x: x[3])

            def detail(x):
                return fmt(x[3]) + (
                    f" on {x[4].day} {month_abbr[x[4].month]}" if x[4] else ""
                )

            add(
                "The range of recorded balances",
                f"The difference between the lowest and highest recorded balances was {fmt(hi[3]-lo[3])}.",
                "Balances immediately after each transaction, in source order.",
                refs(rows),
                "comparison",
                "comparison",
                bullets=[f"Low · {detail(lo)}", f"High · {detail(hi)}"],
            )
        add(
            closing_title,
            msg,
            summary + " " + disclosure,
            all_ids + [u["id"] for u in notes],
            "finding",
            "closing",
        )
    else:
        add("Cash flow over the period", result, summary, all_ids, "finding", "closing")
    return True
