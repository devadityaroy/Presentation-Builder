"""Offline report engine. All calculations run on complete columns using Decimal."""

from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation, localcontext
from pathlib import Path
import math, re
from .story import event

IDENTIFIER = re.compile(
    r"(^|[\W_])(id|identifier|code|zip|pin|postal|phone|mobile|serial|sku|isbn|year|month|quarter|date|rank|roll|sl|sno|no|number)([\W_]|$)|(?:Id|ID|Code|Number)$"
)
NUMERIC = re.compile(r"([₹€$£¥]?)([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?)(%?)")


def parse_value(raw):
    raw = raw.strip().replace("−", "-").replace("\u00a0", "")
    raw = re.sub(r"^([+-])([₹€$£¥])", r"\2\1", raw)
    negative = raw.startswith("(") and raw.endswith(")")
    if negative:
        raw = raw[1:-1]
    if "," in raw and not re.fullmatch(
        r"[₹€$£¥]?[+-]?\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?%?", raw
    ):
        return None
    match = NUMERIC.fullmatch(raw.replace(",", "").replace(" ", ""))
    if not match:
        return None
    try:
        n = Decimal(match[2]) * (-1 if negative else 1)
        if n.is_finite() and abs(n.adjusted()) <= 100:
            return n, match[1] + match[3]
    except InvalidOperation:
        pass
    return None


def fmt(n, unit=""):
    digits = f"{n:,.4f}".rstrip("0").rstrip(".")
    if n and digits in ("-0", "0"):
        digits = f"{n:.4g}"
    return digits + "%" if unit == "%" else unit + digits


def cell(row, j):
    return row["values"][j] if j < len(row["values"]) else ""


def refs(rows):
    return list(dict.fromkeys(k for row in rows for k in row["refs"]))


def profile(table):
    rows = table["rows"]
    columns = []
    for i, name in enumerate(table["header"]):
        values = [cell(r, i) for r in rows]
        counts = Counter(x for x in values if x)
        parsed = [
            (p[0], p[1], r)
            for x, r in zip(values, rows)
            if (p := parse_value(x)) is not None
        ]
        units = {u for _, u, _ in parsed}
        identifier = bool(
            IDENTIFIER.search(name.lower()) or re.search(r"(Id|ID|Code|Number)$", name)
        )
        if (
            len(rows) >= 10
            and i == 0
            and len(parsed) == len(rows)
            and all(n == j for j, (n, _, _) in enumerate(parsed, 1))
        ):
            identifier = True
        numeric = (
            not identifier
            and len(units) == 1
            and len(parsed) >= 0.65 * max(1, sum(counts.values()))
        )
        columns.append(
            dict(
                i=i,
                name=name or f"Column {i+1}",
                counts=counts,
                parsed=parsed,
                numeric=numeric,
                identifier=identifier,
                missing=len(rows) - sum(counts.values()),
                mixed=len(units) > 1,
            )
        )
    return columns


def point(label, n, unit, rows):
    return dict(
        label=str(label),
        value=float(n),
        unit=unit,
        display=fmt(n, unit),
        refs=refs(rows),
    )


def correlations(table, columns, min_r=0.58):
    rows = table["rows"]
    if len(rows) < 6:
        return []
    from .narrative import PRIVATE, plain

    nums = [
        c
        for c in columns
        if c["numeric"]
        and not PRIVATE.search(plain(c["name"]))
        and len(c["parsed"]) >= 6
    ]
    found = []
    for a_idx in range(len(nums)):
        ca = nums[a_idx]
        map_a = {id(r): float(n) for n, _, r in ca["parsed"]}
        for b_idx in range(a_idx + 1, len(nums)):
            cb = nums[b_idx]
            map_b = {id(r): float(n) for n, _, r in cb["parsed"]}
            pairs = [
                (map_a[id(r)], map_b[id(r)])
                for r in rows
                if id(r) in map_a and id(r) in map_b
            ]
            if len(pairs) < 6:
                continue
            xs = [p[0] for p in pairs]
            ys = [p[1] for p in pairs]
            mx = sum(xs) / len(xs)
            my = sum(ys) / len(ys)
            num = sum((x - mx) * (y - my) for x, y in pairs)
            den = math.sqrt(
                sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys)
            )
            if den <= 0:
                continue
            r_val = num / den
            if abs(r_val) >= min_r:
                found.append((abs(r_val), round(r_val, 2), ca["name"], cb["name"], len(pairs)))
    found.sort(reverse=True)
    return found[:2]


def analyze_table(table, focus):
    rows = table["rows"]
    columns = profile(table)
    metrics = [c for c in columns if c["numeric"]]
    labels = [c for c in columns if not c["numeric"] and c["counts"]]
    from .narrative import finding, PRIVATE, plain

    metrics.sort(key=lambda c: (c["name"].casefold() not in focus.casefold(), c["i"]))
    insights = []
    for c in metrics:
        key = plain(c["name"]).lower()
        if PRIVATE.search(key) or re.fullmatch(r"column \d+", key):
            continue
        if any(
            len(q["counts"]) > 1
            and (
                plain(q["name"]).lower() == key + " unit"
                or "currency" in q["name"].lower()
                and re.search(
                    r"sales|profit|expenses?|price|income|budget|amount|revenue|cost|spend|balance|value",
                    key,
                )
                and not re.search(r"\b(usd|eur|inr|gbp|jpy)\b", key)
            )
            for q in columns
        ):
            c["mixed"] = True
            c["numeric"] = False
            continue
        insights.append(finding(c, columns, rows, focus))
    cat_limit = len(labels) if (not insights or focus == "Composition") else 5
    added_cats = 0
    # Prioritize clean grouping columns (2..15 distinct values) before long-tail categories.
    ordered_labels = sorted(
        labels,
        key=lambda c: (
            0 if 2 <= len(c["counts"]) <= 12 else 1,
            -sum(c["counts"].values()),
            len(c["counts"]),
        ),
    )
    for c in ordered_labels:
        if added_cats >= cat_limit:
            break
        if (
            PRIVATE.search(plain(c["name"]))
            or not c["counts"]
            or c["identifier"]
            and len(labels) > 1
        ):
            continue
        counts = c["counts"]
        if len(counts) == len(rows) and (len(rows) > 10 or bool(insights)):
            continue
        if len(rows) > 15 and len(counts) >= len(rows) * 0.75:
            continue
        if (
            not (2 <= len(counts) <= 45)
            or c["identifier"]
            or re.match(r"^(month|period|quarter|day|week|year|date|fy)$", c["name"], re.I)
        ):
            continue
        if max(map(len, counts)) > 46:
            continue
        # Show the primary measure by secondary dimensions, not just category frequencies.
        if insights and focus != "Composition" and not c["missing"] and not c["mixed"]:
            primary = next((q for q in metrics if q["numeric"] and not q["mixed"]
                            and not PRIVATE.search(plain(q["name"]))), None)
            if primary and insights[0].get("chart") and insights[0]["chart"]["category"] != plain(c["name"]):
                split = finding(primary, [c], rows, focus)
                if split.get("chart") and split["chart"]["category"] == plain(c["name"]):
                    split.update(title=f"{split['chart']['name']} by {plain(c['name']).lower()}",
                                 metricName=c["name"], stat=split["message"])
                    split.pop("summary", None)
                    insights.append(split)
                    added_cats += 1
                    continue
        top = counts.most_common(7)
        keys = {k for k, _ in top}
        pts = [
            point(k, Decimal(n), "", [r for r in rows if cell(r, c["i"]) == k])
            for k, n in top
        ]
        if len(counts) > len(top):
            rest = [
                r for r in rows if cell(r, c["i"]) and cell(r, c["i"]) not in keys
            ]
            pts.append(point("Remaining categories", Decimal(len(rest)), "", rest))
        if c["missing"]:
            pts.append(
                point(
                    "(Blank)",
                    Decimal(c["missing"]),
                    "",
                    [r for r in rows if not cell(r, c["i"])],
                )
            )
        share = top[0][1] / max(1, len(rows))
        msg = (
            f"{len(counts):,} distinct values across {len(rows):,} records; "
            f"{top[0][0]} leads with {top[0][1]:,} ({share:.1%})."
        )
        cat_bullets = [
            f"Top group: {top[0][0]} · {top[0][1]:,} records ({share:.1%}).",
            *(
                [
                    f"Second group: {top[1][0]} · {top[1][1]:,} records ({top[1][1] / max(1, len(rows)):.1%})."
                ]
                if len(top) > 1
                else []
            ),
            *(
                [f"Lowest shown: {top[-1][0]} · {top[-1][1]:,} records."]
                if len(top) > 2
                else []
            ),
        ]
        tied = sum(n == top[0][1] for n in counts.values())
        if tied > 1:
            msg = f"{tied} {c['name'].lower()} groups tied at {top[0][1]:,} records each ({share:.1%} of {len(rows):,})."
            cat_bullets = [f"{k} · {n:,} records ({n / len(rows):.1%})." for k, n in top[:3]]
        insights.append(
            dict(
                title="Composition by " + c["name"].lower(),
                message=msg,
                notes=msg,
                chart=dict(name="Records", category=c["name"], points=pts),
                emphasis="",
                kind="comparison",
                rows=rows,
                stat=msg,
                bullets=cat_bullets,
                metricName=c["name"],
            )
        )
        added_cats += 1
    if not insights:
        ranked = max(columns, key=lambda c: len(c["counts"]))
        msg = f"{ranked['name']} contains {len(ranked['counts']):,} distinct values and {ranked['missing']:,} blanks."
        insights.append(
            dict(
                title=ranked["name"] + " coverage",
                message=msg,
                notes=msg,
                chart=None,
                emphasis=f"{len(ranked['counts']):,}",
                kind="finding",
                rows=rows,
                stat=msg,
                metricName=ranked["name"],
            )
        )
    return insights, columns


def meeting_sections(units, add):
    """Preserve the author's headings and action order in structured notes."""
    sections = []
    explicit = any(
        u["kind"].lower().startswith("heading")
        or re.search(r"(?m)^\s*#{1,6}\s+", u["text"])
        for u in units
    )
    for unit in units:
        for raw in unit["text"].splitlines():
            line = raw.strip()
            if not line:
                continue
            is_heading = (
                unit["kind"].lower().startswith("heading")
                or unit["kind"].lower() == "title"
                or re.match(r"^#{1,6}\s+", line)
                or (
                    not explicit
                    and not unit["kind"].lower().startswith("list")
                    and len(line) <= 72
                    and len(line.split()) <= 8
                    and line[0].isupper()
                    and not re.search(r"[.!?;]$", line)
                )
            )
            if is_heading:
                sections.append((re.sub(r"^#{1,6}\s+", "", line).rstrip(":"), unit, []))
            elif sections:
                sections[-1][2].append((unit, re.sub(r"^[-*•]\s+", "", line)))
            else:
                return False
    # Ambiguous lists and unstructured prose use the usual sentence ranking.
    if len(sections) < 2 or any(not items for _, _, items in sections[1:]):
        return False
    if any(
        not name or len(name) > 95 or any(len(s) > 210 for _, s in items)
        for name, _, items in sections
    ):
        return False
    name, heading, first = sections[0]
    intro, subtitle = first[0] if first else (sections[1][1], sections[1][0])
    add(
        name, subtitle, name + "\n" + subtitle,
        [heading["id"], intro["id"]], "context", "opening",
    )
    for index, (name, heading, items) in enumerate(sections):
        if not index:
            items = items[1:]
            name = "Overview"
        # Distribute the section evenly so a fifth point never sits alone.
        pages = math.ceil(len(items) / 4)
        for page in range(pages):
            start = math.ceil(page * len(items) / pages)
            stop = math.ceil((page + 1) * len(items) / pages)
            chunk = items[start:stop]
            lines = [s for _, s in chunk]
            last = index == len(sections) - 1 and page == pages - 1
            slide = add(
                name if not page else f"{name} ({page + 1})",
                lines[0],
                "\n".join(lines),
                [heading["id"], *[u["id"] for u, _ in chunk]],
                "context",
                "closing" if last and sum(map(len, lines)) <= 285 else "essay",
                bullets=lines[1:],
            )
            if index:
                slide["keepHeadline"] = True
    return True


def offline(corpus, focus="", direction="", reason="", meeting=False):
    yield event("Understand sources", "Profiling every column, row and source passage")
    from .register import register
    from .timetable import describe

    schedules = corpus.get("schedules", [])
    from .ledger import is_summary, ledger, is_ledger
    from .briefing import field_index, housing, overview_findings, additional_topics

    lookups = [t for t in corpus.get("tables", []) if t.get("lookup")]
    tables = [t for t in corpus.get("tables", []) if not t.get("lookup")]
    # A Metric/Value table is independent data unless it accompanies a ledger
    # in the same workbook. Never reconcile totals across unrelated uploads.
    ledgers = [t for t in tables if is_ledger(t)]
    summaries = [
        t
        for t in tables
        if len(ledgers) == 1 and t["file"] == ledgers[0]["file"] and is_summary(t)
    ]
    tables = [t for t in tables if t not in summaries]
    ledger_table = tables[0] if len(tables) == 1 and is_ledger(tables[0]) else None
    corpus["series"] = []
    total = sum(len(t["rows"]) for t in tables)
    originals = [
        u
        for u in corpus["units"]
        if u["kind"] != "schedule"
        and u["kind"]
        not in ("table", "repeated header", "formula", "metadata", "aggregate")
        and not (
            u["file"].lower().endswith(".xlsx") and u["kind"] in ("chart", "paragraph")
        )
    ]
    groups = []
    warnings = list(corpus["warnings"])
    median_requested = re.search(r"\bmedians?\b", direction, re.I) and not re.search(
        r"(?i)\b(no|without|avoid|omit|skip|exclude|never|don't|do not)\b[^.\n]{0,26}\bmedians?\b",
        direction,
    )
    for t in tables:
        findings, cols = analyze_table(
            t, focus + " median" if median_requested else focus
        )

        for col in cols:
            if col["mixed"]:
                warnings.append(
                    f"{t['location']} · {col['name']} has mixed units. It was excluded from numeric comparisons."
                )
        groups.append((t, findings))
    title = Path(corpus["files"][0]["name"]).stem.replace("_", " ").replace("-", " ")
    if tables:
        title = Path(tables[0]["file"]).stem.replace("_", " ").replace("-", " ")
        if len(tables) > 1:
            title = f"{title} and {len(tables)-1} more " + (
                "table" if len(tables) == 2 else "tables"
            )
    heading = next(
        (u for u in originals if u["kind"].lower().startswith("heading")), None
    )
    if heading and len(heading["text"]) <= 95:
        title = heading["text"]
    if title == "Brief" and originals:
        title = " ".join(originals[0]["text"].split()[:7]).rstrip(".,")
    yield event(
        "Cross-reference",
        f"{total:,} records · {len(tables)} tables · {len(originals)} supporting passages",
    )
    facts = []
    slides = []
    allrefs = refs([row for t in tables for row in t["rows"]])

    def add(
        headline,
        message,
        notes,
        ids,
        kind="finding",
        layout="essay",
        chart=None,
        emphasis="",
        bullets=None,
        asset=None,
    ):
        number = len(slides) + 1
        ids = list(dict.fromkeys(ids))
        if chart:
            chart["id"] = "C" + str(1 + len(corpus["series"]))
            corpus["series"].append(chart)
        claim = headline + " — " + message
        facts.append(
            dict(id=number, claim=claim, sources=ids, kind=kind, essential=True)
        )
        slides.append(
            dict(
                origin=number,
                number=number,
                title=headline,
                message=message,
                notes=notes,
                refs=ids,
                evidence=[number],
                type=layout,
                role="body",
                editorial=True,
                grounded=True,
                animation={},
                x=0,
                y=[],
                d=-1,
                ai=False,
                chart=chart,
                plot=(
                    "dot"
                    if chart
                    and slides
                    and slides[-1]["type"] == "chart"
                    and slides[-1]["plot"] != "dot"
                    else "bar"
                ),
                emphasis=emphasis,
                asset=asset,
                bullets=bullets or [],
                purpose=claim,
                bridge="",
                rationale={
                    "chart": "Compare the labeled source values on a common scale.",
                    "statistic": "Emphasize the central value in its original units.",
                    "opening": "Set the scope of the source material.",
                    "closing": "Return to the main finding.",
                }.get(
                    layout, "Keep the original wording and supporting context together."
                ),
            )
        )
        return slides[-1]

    yield event(
        "Plan narrative", "Ordering comparisons and choosing the strongest evidence"
    )
    index = [
        v
        for v in field_index(corpus, tables + lookups)
        if not (
            any(t["location"] == v["table"] and t["file"] == v["file"] for t in lookups)
            and not v["distinct"]
        )
    ]
    register_used = False
    ledger_used = False
    wide = False
    primary_group = max(groups, key=lambda g: len(g[0]["rows"])) if groups else None
    if ledger_table and ledger(ledger_table, summaries, corpus, add, focus, warnings):
        ledger_used = True
        title = slides[0]["title"]
        groups = []
        for v in slides:
            if v["chart"]:
                v["plot"] = (
                    "flow"
                    if v["chart"]["category"] == "Month"
                    else (
                        "dot"
                        if v["chart"]["category"].lower() == "payment method"
                        else "bar"
                    )
                )
    elif len(tables) == 1 and register(tables[0], lookups, add, focus, warnings):
        register_used = True
        title = slides[0]["title"]
        groups = []
    elif len(tables) == 1 and (
        (len(tables) == 1 and housing(tables[0], corpus, add, warnings))
        or (
            (len(primary_group[0]["header"]) >= 6 or len(primary_group[1]) >= 5)
            and len(primary_group[0]["rows"]) >= 6
            and overview_findings(primary_group[0], primary_group[1], index, add)
        )
    ):
        wide = True
        title = slides[0]["title"]
        groups = []
    elif groups:
        from .narrative import general

        general(groups, add, title)
        title = slides[0]["title"]
    if schedules:
        schedule_title = describe(schedules, add)
        if not tables:
            title = schedule_title
    # No inference fallback for documents. Rank original sentences by cross-source
    # term frequency, keep source order, and leave every passage in the index.
    prose = [u for u in originals if u["kind"] != "image" and u != heading]
    if (
        (meeting or any(u["kind"].lower().startswith("heading")
                        or re.search(r"(?m)^#{1,6}\s+", u["text"]) for u in originals))
        and not slides
        and originals
        and len(corpus["files"]) == 1
        and all(not u["asset"] for u in originals)
        and (
            originals[0]["file"] == "Brief"
            or originals[0]["file"].lower().endswith((".md", ".txt", ".docx"))
        )
        and meeting_sections(originals, add)
    ):
        title = slides[0]["title"]
        prose = []
    # A PDF page rendering and its text describe a single source, not two topics.
    pages = {(u["file"], u["location"].removesuffix(" · page view")): u
             for u in originals if u["asset"] and u["location"].endswith(" · page view")}
    page_text = defaultdict(list)
    extra = []
    for unit in prose:
        key = (unit["file"], unit["location"].split(" · part ")[0])
        if key in pages:
            page_text[key].append(unit)
        else:
            extra.append(unit)
    prose = extra
    if prose:
        ending = slides.pop() if slides and slides[-1]["type"] == "closing" else None
        terms = lambda s: set(re.findall(r"\w{4,}", s.casefold()))
        freq = Counter(w for u in prose for w in terms(u["text"]))
        for start in range(0, len(prose), 7):
            group = prose[start : start + 7]
            sentences = []
            for u in group:
                for line in re.split(r"(?<=[.!?])\s+|\n", u["text"]):
                    if line.strip():
                        sentences.append((u, line.strip()))
            if not sentences:
                continue
            score = lambda item: sum(
                math.log(1 + freq[w]) for w in terms(item[1])
            ) / math.sqrt(max(1, len(item[1].split())))
            ranked = sorted(sentences, key=score, reverse=True)
            best = next((x for x in ranked if len(x[1]) <= 235), ranked[0])
            headline = next(
                (
                    u["text"]
                    for u in group
                    if u["kind"].lower().startswith("heading") and len(u["text"]) <= 90
                ),
                None,
            )
            if not headline:
                headline = (
                    title
                    if not slides
                    else (best[0]["file"] + " · " + best[0]["location"])
                )
            points = [s for u, s in ranked if s != best[1] and len(s) < 115][:3]
            add(
                headline,
                best[1],
                "\n".join(u["text"] for u in group),
                [u["id"] for u in group],
                "context",
                "opening" if not slides else "essay",
                bullets=points,
            )
        if ending:
            slides.append(ending)
    ending = slides.pop() if slides and slides[-1]["type"] == "closing" else None
    for u in originals:
        if not u["asset"]:
            continue
        page = u["location"].removesuffix(" · page view")
        passages = page_text.get((u["file"], page), [])
        lines = [" ".join(x.split()) for passage in passages
                 for x in passage["text"].splitlines() if x.strip()]
        headline = f"{Path(u['file']).stem} · {page}"
        if lines and len(lines[0]) <= 85:
            headline = lines.pop(0)
        if any(s["title"] == headline for s in slides):
            headline += f" · {page}"
        captions = [x for x in lines if 8 <= len(x) <= 160 and len(x.split()) >= 3][:3]
        layout = "opening" if not slides else "image"
        v = add(headline, captions[0] if captions else page,
                "\n".join(p["text"] for p in passages) or u["text"],
                [u["id"], *[p["id"] for p in passages]], "context", layout,
                asset=u["asset"], bullets=captions[1:])
        v["alternate"] = len(slides) % 2 == 0
        if not passages:
            warnings.append(f"{u['file']} · {page} requires visual review. No OCR was used.")
    if ending:
        slides.append(ending)
    elif pages and len(slides)>1 and slides[-1]["type"] == "image":
        slides[-1]["type"] = "closing"
    if not slides and heading:
        add(
            title,
            heading["location"],
            heading["text"],
            [heading["id"]],
            "context",
            "opening",
        )
    if not slides:
        raise ValueError(
            "No data records or readable text found. Include column headers and at least one record."
        )
    if len(slides) > 1 and slides[-1]["type"] == "essay" and not slides[-1]["bullets"]:
        slides[-1]["type"] = "closing"
    slides[0]["role"] = "opening"
    if len(slides) > 1:
        slides[-1]["role"] = "closing"
    for i, v in enumerate(slides[:-1]):
        v["bridge"] = slides[i + 1]["title"]
    yield event(
        "Storyboard", f"{len(slides)} evidence-linked slides · no model required"
    )
    overview = dict(
        subject=title,
        argument=slides[0]["message"],
        purpose=direction or slides[0]["message"],
        audience=direction or "Unspecified",
        relationships=[v["title"] for v in slides if v["chart"]],
        conflicts=[v["conflict"] for v in slides if v.get("conflict")],
        gaps=warnings,
        repeated=[],
    )
    arc = dict(
        opening=slides[0]["message"],
        sequence=[v["title"] for v in slides[1:-1]],
        takeaway=slides[-1]["message"],
        closing=slides[-1]["title"],
    )
    yield event(
        "Art direction", "Matching comparisons, evidence and source images to layouts"
    )
    used = len(slides)
    if wide:
        additional_topics(primary_group[0], index, add, corpus)
        for fact in facts[used:]:
            fact["essential"] = False
        # Give each section a turn before returning to another field in it.
        seen = Counter()
        for v in slides[used:]:
            section = v.get("section")
            v["priority"] -= seen[section] / 100
            seen[section] += 1
            if focus and focus in v.get("fields", []):
                v["priority"] = 98
    for v in slides:
        v["baseline"] = {
            k: v[k]
            for k in (
                "title",
                "message",
                "notes",
                "bullets",
                "emphasis",
                "refs",
                "evidence",
                "trace",
                "dots",
                "matrix",
                "kpis",
                "asset",
            )
            if k in v
        }
    yield dict(
        result=dict(
            engine="analysis",
            focusOptions=(
                ["Main findings", "Composition"]
                if ledger_used
                else ["Main findings", "Composition"]
                + [c["name"] for t in tables for c in profile(t) if c["numeric"]]
            ),
            checks=warnings,
            recordCount=total,
            register=register_used,
            timetable=bool(schedules),
            coverage=[
                dict(
                    file=p["file"],
                    sheet=p["sheet"],
                    role=p["role"],
                    rows=len(p["grids"]),
                    grids=True,
                    hidden=p["hidden"],
                    excluded=0,
                )
                for p in schedules
            ]
            + [
                dict(
                    file=t["file"],
                    sheet=t["location"],
                    rows=len(t["rows"]),
                    excluded=len(t.get("totals", [])),
                    role=(
                        "reference"
                        if t.get("lookup")
                        else "summary" if t in summaries else "records"
                    ),
                )
                for t in corpus.get("tables", [])
            ],
            focus=focus,
            reason=reason,
            corpus=corpus,
            knowledge=dict(facts=facts, overview=overview),
            arc=arc,
            outline=slides[:used],
            reserve=slides[used:],
            fieldIndex=index,
            model=None,
        )
    )
