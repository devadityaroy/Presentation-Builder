"""Build a library of evidence-backed findings before allocating slide slots."""

import re
from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from statistics import median
from .analysis import cell, correlations, fmt, parse_value, point, profile, refs
from .ingest import image_data

PRIVATE = re.compile(
    r"\b(?:id|identifiers?|name|phone|email|address|reference|passport|ssn|account|code|tax id|postal|placeholder|synthetic|notes|password|token|contact number|dob|date of birth)\b",
    re.I,
)


def label(key):
    return re.sub(r"\s+", " ", re.sub(r"[_-]+", " ", key)).strip()


def illustration(corpus, name):
    key = "illustration-" + name
    if key not in corpus["assets"]:
        path = Path(__file__).resolve().parents[1] / "art" / (name + ".jpg")
        if path.is_file():
            corpus["assets"][key] = image_data(path.read_bytes())
    return key if key in corpus["assets"] else None


def field_index(corpus, tables):
    index = []
    for table in tables:
        definitions = corpus.get("sections", {}).get(table["file"], {})
        for c in profile(table):
            k = c["name"]
            private = bool(PRIVATE.search(label(k))) or c["identifier"]
            section = definitions.get(k, table["location"])
            info = dict(
                field=k,
                section=section,
                table=table["location"],
                file=table["file"],
                missing=c["missing"],
                distinct=len(c["counts"]),
            )
            if private:
                info["summary"] = (
                    "Identifier or personal detail. Values kept in the source index."
                )
            elif c["mixed"]:
                info["summary"] = "Mixed units. Numeric comparison excluded."
            elif c["numeric"]:
                nums = [a for a, _, _ in c["parsed"]]
                unit = c["parsed"][0][1]
                keys = [x.lower() for x in table["header"]]
                units = [
                    i
                    for i, x in enumerate(keys)
                    if "currency" in x or x == k.lower() + "_unit"
                ]
                if (
                    (
                        "local" in k
                        or "income" in k
                        or "price" in k
                        and "usd" not in k
                        or k + "_unit" in keys
                    )
                    and "usd" not in k
                    and any(
                        len({cell(r, i) for r in table["rows"] if cell(r, i)}) > 1
                        for i in units
                    )
                ):
                    info["summary"] = (
                        "Multiple currencies or units. Values are kept separate."
                    )
                else:
                    info["summary"] = (
                        f"Range {fmt(min(nums),unit)} to {fmt(max(nums),unit)}."
                    )
            elif c["counts"] and len(c["counts"]) <= 15:
                top, n = c["counts"].most_common(1)[0]
                info["summary"] = (
                    f"{top} appears in {n:,} records."
                    if len(top) < 50
                    else "Long text retained in the source index."
                )
            else:
                info["summary"] = f"{len(c['counts']):,} distinct entries."
            index.append(info)
    return index


def housing(t, corpus, add, checks):
    keys = t["header"]
    rows = t["rows"]
    by_key = {k: i for i, k in enumerate(keys)}
    required = "property_type property_country sale_currency sale_price_usd_estimate funding_source mortgage_status days_on_market sale_price_local".split()
    if not all(k in by_key for k in required) or len(rows) < 2:
        return False

    def value(r, k):
        return cell(r, by_key[k])

    def count(k):
        return Counter(value(r, k) for r in rows if value(r, k))

    def nums(k):
        return [n[0] for r in rows if (n := parse_value(value(r, k)))]

    def present(*fields):
        return all(k in by_key and len(nums(k)) == len(rows) for k in fields)

    if not present("sale_price_usd_estimate", "days_on_market") or any(
        sum(count(k).values()) != len(rows) for k in required
    ):
        return False
    n = len(rows)

    def chart(k, category):
        buckets = defaultdict(list)
        for r in rows:
            buckets[value(r, k) or "Unspecified"].append(r)
        groups = sorted(buckets.items(), key=lambda pair: -len(pair[1]))
        if len(groups) > 8:
            groups = groups[:7] + [
                ("Other groups", [r for _, group in groups[7:] for r in group])
            ]
        return dict(
            category=category,
            name="Purchases",
            points=[point(a, Decimal(len(b)), "", b) for a, b in groups],
        )

    def put(
        priority,
        keys,
        title,
        message,
        layout="essay",
        *,
        notes="",
        bullets=None,
        number="",
        photo="",
        graph=None,
        subset=None,
        dots=None,
    ):
        ids = refs(subset or rows)
        asset = illustration(corpus, photo) if photo else None
        if asset:
            notes = (
                (notes or message)
                + " This AI-generated illustration depicts no specific property in the workbook."
            )
        if layout == "image" and not asset:
            layout = "essay"
        s = add(
            title,
            message,
            (notes or message) + "\nSource fields · " + keys.replace(" ", ", "),
            ids,
            "finding",
            layout,
            chart=graph,
            emphasis=number,
            bullets=bullets,
            asset=asset,
        )
        # Keep the calculated chart scope and takeaway when a provider rewrites the prose.
        s.update(
            priority=priority,
            fields=keys.split(),
            keepHeadline=layout in ("chart", "statistic", "closing") or priority >= 95,
        )
        if graph and graph["category"] in ("Property type", "Title status"):
            s.update(plot="dot", plotOverride=True)
        if dots is not None:
            s["dots"] = {"total": n, "value": dots}
        return s

    countries = count("property_country")
    currencies = count("sale_currency")
    price = nums("sale_price_usd_estimate")
    usd = lambda m: "$" + format(
        m.quantize(Decimal(".01"), rounding=ROUND_HALF_UP), ",.2f"
    )
    typ = count("property_type")
    leaders = typ.most_common(3)
    synthetic = any(
        "fictional" in u["text"].lower() or "synthetic data" in u["text"].lower()
        for u in corpus["units"]
        if u["kind"] == "metadata" and u["file"] == t["file"]
    )
    year = (
        next(iter(count("acquisition_year")))
        if "acquisition_year" in keys and len(count("acquisition_year")) == 1
        else ""
    )
    audience = "fictional " if synthetic else ""
    mortgage = [
        r
        for r in rows
        if "mortgage" in value(r, "funding_source").lower()
        and not value(r, "funding_source").lower().startswith("no mortgage")
    ]
    conflict = [
        r for r in mortgage if value(r, "mortgage_status").lower() == "no mortgage"
    ]
    issue = f"{len(conflict)} purchases mention a mortgage in their funding source but show “No mortgage” as their status."
    put(
        100,
        "property_country property_type",
        "Home purchases" + (" in " + year if year else ""),
        f"{n:,} {audience}purchases across {len(countries)} countries and {len(typ)} property types.",
        "opening",
        photo="homes",
        notes="This sample describes the supplied records. It cannot establish national housing trends.",
    )
    take = f"The median estimated price was {usd(median(price))} in US dollars. "
    put(
        95,
        "sale_price_usd_estimate funding_source mortgage_status property_type",
        "Price and financing at a glance",
        take
        + (
            "The funding and mortgage fields disagree on some purchases."
            if conflict
            else (
                "Local prices span several currencies."
                if len(currencies) > 1
                else "The estimates describe this sample."
            )
        ),
        bullets=[
            f"The most frequent property type, “{leaders[0][0]}”, accounted for {leaders[0][1]} purchases.",
            (
                issue
                if conflict
                else f"The funding source mentions a mortgage in {len(mortgage)} purchases."
            ),
        ],
    )
    top, num = countries.most_common(1)[0]
    if top in (
        "United Kingdom",
        "United States",
        "United Arab Emirates",
        "Netherlands",
    ):
        top = "The " + top
    put(
        81,
        "property_country",
        (
            f"{top} leads the sample"
            if num < n
            and sum(x == num for x in countries.values()) == 1
            and len(top) < 30
            else "Where the purchases took place"
        ),
        f"{top} accounted for {num} of {n} purchases. The sample covers {len(countries)} countries and cannot establish national market shares.",
        "chart",
        graph=chart("property_country", "Country"),
        notes=" · ".join(f"{k} {v}" for k, v in countries.most_common()),
    )
    if "cross_border_purchase_flag" in keys:
        cross = count("cross_border_purchase_flag")["Yes"]
        put(
            54,
            "cross_border_purchase_flag",
            "Cross-border purchases",
            f"The workbook flags {cross} of {n} purchases as cross-border. The flag classifies the transaction separately from the buyer’s citizenship.",
            "statistic",
            number=str(cross),
            dots=cross,
        )
    if present("age_at_purchase", "household_size"):
        put(
            63,
            "age_at_purchase household_size",
            "Who bought the homes?",
            f"Buyer ages ranged from {fmt(min(nums('age_at_purchase')))} to {fmt(max(nums('age_at_purchase')))} at purchase. Household size ranged from {fmt(min(nums('household_size')))} to {fmt(max(nums('household_size')))} people.",
            "comparison",
            bullets=[
                f"Median buyer age · {fmt(median(nums('age_at_purchase')))} years",
                f"Median household · {fmt(median(nums('household_size')))} people",
            ],
        )
    put(
        89,
        "property_type",
        (
            "Three property types account for most purchases"
            if len(leaders) == 3 and len(typ) > 3 and sum(v for _, v in leaders) > n / 2
            else "Which homes buyers chose"
        ),
        f"The top {len(leaders)} categories accounted for {sum(v for k,v in leaders)} of {n} purchases. Buyers chose “{leaders[0][0]}” in {leaders[0][1]} cases.",
        "chart",
        graph=chart("property_type", "Property type"),
    )
    if (
        present("bedrooms", "property_age_years_at_purchase")
        and "property_condition_rating" in keys
    ):
        condition = count("property_condition_rating")
        put(
            71,
            "bedrooms property_age_years_at_purchase property_condition_rating",
            "Inside the properties",
            f"The median home age was {fmt(median(nums('property_age_years_at_purchase')))} years. The homes had a median of {fmt(median(nums('bedrooms')))} bedrooms. The records rated {condition['Needs work']} properties as needing work.",
            "image",
            photo="interior",
        )
    put(
        94,
        "sale_price_usd_estimate sale_currency",
        "Median estimated sale price in US dollars",
        f"This median uses USD estimates for purchases in {len(currencies)} currencies. Estimates ranged from {usd(min(price))} to {usd(max(price))}.",
        "statistic",
        number=usd(median(price)),
        notes=f"Estimated prices span {usd(min(price))} to {usd(max(price))}. The workbook supplies the conversion estimates. Local sale amounts are not pooled.",
    )
    days = nums("days_on_market")
    put(
        68,
        "days_on_market",
        "How long homes stayed on the market",
        f"The median listing lasted {fmt(median(days))} days. The shortest lasted {fmt(min(days))} days and the longest lasted {fmt(max(days))}.",
        "comparison",
        bullets=[
            f"{sum(x<90 for x in days)} homes · under 90 days",
            f"{sum(x>=90 for x in days)} homes · 90 days or longer",
        ],
    )
    put(
        90,
        "funding_source",
        (
            "Most funding records mention a mortgage"
            if len(mortgage) > n / 2
            else "How buyers financed their purchases"
        ),
        f"Funding descriptions mention a mortgage in {len(mortgage)} of {n} records. Another {count('funding_source')['Cash']} list cash as the funding source.",
        "chart",
        graph=chart("funding_source", "Funding source"),
    )
    if conflict:
        put(
            99,
            "funding_source mortgage_status",
            "Mortgage records need review",
            issue + " Verify those records before reporting how many loans closed.",
            "statistic",
            number=str(len(conflict)),
            subset=conflict,
            notes="These rows match both conditions. The status and source describe different stages and may need reconciliation.",
        )
    if "title_status" in keys:
        titles = count("title_status")
        put(
            56,
            "title_status",
            (
                "Fewer than half of titles are marked registered"
                if titles["Registered"] < n / 2 and sum(titles.values()) == n
                else "Where registration stands"
            ),
            f"{titles['Registered']} purchases have registered titles. The title field still marks {titles['Pending registration']} as pending registration.",
            "chart",
            graph=chart("title_status", "Title status"),
        )["plot"] = "dot"
    if "solar_panel_flag" in keys and "ev_charging_flag" in keys:
        put(
            58,
            "solar_panel_flag ev_charging_flag",
            "Energy features vary by property",
            f"{count('solar_panel_flag')['Yes']} properties have solar panels. The records list EV charging at {count('ev_charging_flag')['Yes']} properties and shared charging at {count('ev_charging_flag')['Shared facility']} others.",
            "image",
            photo="solar",
        )
    bands = ["flood_risk_band", "earthquake_risk_band", "fire_risk_band"]
    if set(bands) <= set(keys):
        risks = [sum(value(r, k) == "High" for k in bands) for r in rows]
        high = sum(v > 0 for v in risks)
        overlap = sum(v > 1 for v in risks)
        put(
            77,
            " ".join(bands),
            "Properties with a high risk rating",
            f"{high} properties have at least one high risk rating. {overlap} fall into more than one high-risk category.",
            "essay",
            bullets=[
                f"{k.split('_')[0].title()} · {count(k)['High']} high ratings"
                for k in bands
            ],
        )
    last = put(
        100,
        "sale_price_usd_estimate funding_source mortgage_status",
        (
            "Reconcile the mortgage records first"
            if conflict
            else "What the sample can tell us"
        ),
        f"The median estimated price was {usd(median(price))} in US dollars. "
        + (
            f"Reconcile the {len(conflict)} conflicting mortgage records before using the funding breakdown."
            if conflict
            else "Use the estimates for comparisons within the sample only."
        ),
        "closing",
    )
    if conflict:
        last["conflict"] = issue
    return True


def additional_topics(table, index, add, corpus):
    # Keep an optional, searchable library of evidence for expanding the story.
    records = table["rows"]
    passages = {u["id"]: u["text"] for u in corpus["units"]}
    for field in index:
        if field["file"] != table["file"] or field["table"] != table["location"]:
            continue
        name = field["field"]
        summary = field["summary"]
        if (
            name not in table["header"]
            or field["distinct"] < 2
            or not (summary.startswith("Range ") or " appears in " in summary)
        ):
            continue
        title = label(name).capitalize()
        if len(title) > 70:
            continue
        msg = f"{summary} {len(records)-field['missing']:,} of {len(records):,} records include this field."
        ids = []
        for row in records:
            relevant = [r for r in row["refs"] if name + ": " in passages[r]]
            ids.extend(relevant or row["refs"])
        typical = re.match(r"Range (.+) to (.+)\.$", summary)
        if typical:
            low, high = typical.groups()
            msg = (
                f"Recorded values range from {low} to {high}. "
                + f"{len(records)-field['missing']:,} records include this field."
            )
            item = add(
                "Highest recorded " + title.lower(),
                msg,
                msg,
                ids,
                "detail",
                "statistic",
                emphasis=high,
            )
        else:
            by_label = defaultdict(list)
            col = table["header"].index(name)
            for row in records:
                val = cell(row, col)
                if val:
                    by_label[val].append(row)
            ordered = sorted(by_label.items(), key=lambda pair: -len(pair[1]))
            graph = None
            if len(ordered) <= 7 and max(map(len, by_label)) <= 28:
                graph = dict(
                    name="Records",
                    category=title,
                    points=[point(a, Decimal(len(b)), "", b) for a, b in ordered],
                )
            item = add(
                title,
                msg,
                msg,
                ids,
                "detail",
                "chart" if graph else "essay",
                chart=graph,
            )
            if graph:
                subset = set(ids)
                for point_info in graph["points"]:
                    point_info["refs"] = [i for i in point_info["refs"] if i in subset]

        item.update(priority=8, fields=[name], reserve=True, section=field["section"])


def overview_findings(table, findings, index, add):
    """Group adjacent measures into prose. Keep comparisons for the strongest series."""
    usable = [
        f
        for f in findings
        if not PRIVATE.search(label(f["metricName"]))
        and not any(
            info["field"] == f["metricName"]
            and info["summary"].startswith("Multiple currencies")
            for info in index
        )
    ]
    if not usable:
        return False
    fields = [
        i
        for i in index
        if i["file"] == table["file"] and i["table"] == table["location"]
    ]
    rows = table["rows"]
    title = label(Path(table["file"]).stem).capitalize()
    from .narrative import headline_kpi
    primary = usable[0]
    cat_summary = next(
        (
            f"{i['field'].replace('_', ' ')} ({i['distinct']} groups)"
            for i in fields
            if 2 <= i["distinct"] <= 12 and not PRIVATE.search(label(i["field"])) and not any(f.get("summary") and f["metricName"] == i["field"] for f in usable)
        ),
        "",
    )
    opening_msg = primary["stat"]
    if cat_summary:
        opening_msg += f" Covers {len(rows):,} records across {cat_summary}."
    opening_bullets = [f["stat"] for f in usable[1:4] if len(f["stat"]) < 110]
    kpis = [dict(label="Records", value=f"{len(rows):,}")]
    kpis.extend(k for f in usable[:2] if (k := headline_kpi(f)) and len(k["value"]) <= 18)
    open_slide = add(
        title,
        opening_msg,
        primary["notes"],
        refs(rows),
        "context",
        "opening",
        bullets=opening_bullets[:3],
    )
    open_slide["priority"] = 100
    open_slide["kpis"] = kpis[:3]
    sectioned = defaultdict(list)
    for f in usable:
        key = next(
            (info["section"] for info in fields if info["field"] == f["metricName"]),
            table["location"],
        )
        sectioned[key].append(f)
    top = [v[0] for v in sectioned.values()]
    if len(top) < 3 and len(usable) >= 3:
        top = [usable[0], usable[len(usable) // 2], usable[-1]]
    bullets = [f["stat"] for f in top[1:5] if len(f["stat"]) < 120][:4]
    if not bullets and len(usable) > 1:
        bullets = [f["stat"] for f in usable[1:4] if len(f["stat"]) < 120]
    if bullets:
        exec_msg = primary["message"]
        if len(usable) > 1 and usable[-1]["stat"] not in exec_msg:
            if len(exec_msg) + len(usable[-1]["stat"]) < 255 and usable[-1]["stat"] not in bullets:
                exec_msg += " " + usable[-1]["stat"]
        add(
            "Executive summary · Key findings",
            exec_msg[:260],
            primary["notes"],
            refs(rows),
            "finding",
            "essay",
            bullets=bullets,
        )["priority"] = 96
    # Add a KPI spotlight when the primary measure has an emphasis figure.
    if primary.get("emphasis"):
        kpi_slide = add(
            f"Headline figure · {label(primary['metricName'])}",
            primary["message"],
            primary["notes"],
            refs(rows),
            "finding",
            "statistic",
            emphasis=primary["emphasis"],
            bullets=primary.get("bullets") or [primary["stat"]],
        )
        kpi_slide["priority"] = 95
        kpi_slide["fields"] = [primary["metricName"]]

    # Add a multi-column comparison table + companion chart when metrics share a dimension.
    by_axis = defaultdict(list)
    for f in usable:
        g = f.get("chart")
        if g and 2 <= len(g["points"]) <= 7:
            by_axis[g["category"]].append(f)
    shared = max(by_axis.values(), key=len, default=[])
    table_added = False
    if len(shared) >= 2:
        picked = shared[:4]
        axis = picked[0]["chart"]["category"]
        row_labels = [p["label"] for p in picked[0]["chart"]["points"]]
        lookups = [
            {p["label"]: p["display"] for p in f["chart"]["points"]} for f in picked
        ]
        if all(set(lk) == set(row_labels) for lk in lookups):
            names = [f["chart"]["name"][:28] for f in picked]
            tbl_slide = add(
                f"Multi-metric breakdown by {axis.lower()}",
                f"Compares {', '.join(names[:-1])} and {names[-1]} across {len(row_labels)} {axis.lower()} groups.",
                "\n".join(f["notes"] for f in picked),
                refs(rows),
                "comparison",
                "table",
                bullets=[f["stat"] for f in picked[:2]],
            )
            tbl_slide["matrix"] = [
                [axis, *names],
                *[[k, *[lk[k] for lk in lookups]] for k in row_labels],
            ]
            last_chart = dict(picked[-1]["chart"], name=names[-1])
            by_label = {point["label"]: point for point in last_chart["points"]}
            last_chart["points"] = [by_label[label] for label in row_labels]
            if (
                len(axis) <= 30
                and len(names[-1]) <= 30
                and all(
                    len(str(p.get("label", ""))) <= 24
                    and len(str(p.get("display", ""))) <= 14
                    for p in last_chart["points"]
                )
            ):
                tbl_slide["companion"] = last_chart
            tbl_slide["priority"] = 94
            tbl_slide["fields"] = [f["metricName"] for f in picked]
            table_added = True
    if not table_added:
        # Cross-tabulate two clean categorical columns when numeric metrics don't share an axis.
        from .analysis import profile as _profile, cell as _cell, point as _point
        from collections import Counter as _Counter
        from decimal import Decimal as _Decimal

        cat_cols = [
            c
            for c in _profile(table)
            if not c["numeric"]
            and not c["identifier"]
            and not PRIVATE.search(label(c["name"]))
            and 2 <= len(c["counts"]) <= 12
            and max((len(k) for k in c["counts"]), default=0) <= 28
        ]
        if len(cat_cols) >= 2:
            cat_cols.sort(key=lambda c: len(c["counts"]))
            col_dim = cat_cols[0]
            row_dim = next(
                (c for c in cat_cols[1:] if len(c["counts"]) >= 3),
                cat_cols[1],
            )
            col_vals = [k for k, _ in col_dim["counts"].most_common(4)]
            row_vals = [k for k, _ in row_dim["counts"].most_common(7)]
            counts = _Counter(
                (_cell(r, row_dim["i"]), _cell(r, col_dim["i"])) for r in rows
            )
            matrix = [[row_dim["name"][:24], *[v[:18] for v in col_vals], "Total"]]
            comp_pts = []
            for rv in row_vals:
                row_counts = [counts[(rv, cv)] for cv in col_vals]
                row_total = row_dim["counts"][rv]
                matrix.append([rv[:24], *[f"{n:,}" for n in row_counts], f"{row_total:,}"])
                comp_pts.append(
                    _point(
                        rv[:22],
                        _Decimal(row_total),
                        "",
                        [r for r in rows if _cell(r, row_dim["i"]) == rv],
                    )
                )
            tbl_slide = add(
                f"{row_dim['name']} breakdown by {col_dim['name'].lower()}",
                f"Cross-tabulates {len(row_vals)} {row_dim['name'].lower()} groups across {len(col_vals)} {col_dim['name'].lower()} values ({len(rows):,} records).",
                f"{row_dim['name']} vs {col_dim['name']} record counts across {len(rows):,} rows.",
                refs(rows),
                "comparison",
                "table",
                bullets=[
                    f"Top {row_dim['name'].lower()}: {row_vals[0]} ({row_dim['counts'][row_vals[0]]:,} records).",
                    f"Top {col_dim['name'].lower()}: {col_vals[0]} ({col_dim['counts'][col_vals[0]]:,} records).",
                ],
            )
            tbl_slide["matrix"] = matrix
            tbl_slide["companion"] = {
                "name": "Records",
                "category": row_dim["name"],
                "points": comp_pts,
            }
            tbl_slide["priority"] = 94
            tbl_slide["fields"] = [row_dim["name"], col_dim["name"]]

    paired = False
    image_used = False
    for j, f in enumerate(usable):
        if paired:
            paired = False
            continue
        graph = f["chart"]
        headline = label(f["title"])
        if graph:
            graph["name"] = label(graph["name"])
            graph["category"] = label(graph["category"])
        if (
            j % 3 == 1
            and j + 1 < len(usable)
            and len(f["stat"]) < 118
            and len(usable[j + 1]["stat"]) < 118
        ):
            pair = usable[j : j + 2]
            paired = True
            pair_bullets = [a["stat"] for a in pair]
            pair_msg = f["message"]
            pair_kpis = [k for a in pair if (k := headline_kpi(a)) and len(k["value"]) <= 18]
            item = add(
                label(f["metricName"]).capitalize()
                + " and "
                + label(pair[1]["metricName"]),
                pair_msg[:280],
                "\n".join(a["notes"] for a in pair),
                refs(rows),
                "comparison",
                "comparison",
                bullets=pair_bullets[:4],
            )
            if pair_kpis:
                item["kpis"] = pair_kpis[:3]
        else:
            layout = (
                "chart"
                if graph and j % 3 in (0, 2)
                else "statistic" if f["emphasis"] else "essay"
            )
            essay_bullets = list(f.get("bullets") or [])
            if f["stat"] not in f["message"] and f["stat"] not in essay_bullets and len(essay_bullets) < 3:
                essay_bullets.append(f["stat"])
            essay_bullets = essay_bullets[:3]
            slide_kpis = []
            if layout == "essay" and (k := headline_kpi(f)):
                slide_kpis.append(k)
            item = add(
                headline,
                f["message"],
                f["notes"],
                refs(rows),
                f["kind"],
                layout,
                graph if layout == "chart" else None,
                f["emphasis"],
                bullets=essay_bullets,
            )
            if slide_kpis:
                item["kpis"] = slide_kpis[:3]
            if layout == "essay" and not image_used and len(essay_bullets) <= 3:
                item["pictureHint"] = "team"
                image_used = True
        item["priority"] = (87 if f in top else 68) if j % 3 != 2 else 52
        item["fields"] = (
            [f["metricName"], pair[1]["metricName"]] if paired else [f["metricName"]]
        )
    corrs = correlations(table, [c for c in profile(table) if any(f.get("summary") and f["metricName"] == c["name"] for f in usable)])
    if corrs:
        corr_bullets = [
            f"{label(a)} vs {label(b)}: r = {r:+.2f} ({'positive' if r > 0 else 'inverse'} correlation across {n:,} pairs)."
            for _, r, a, b, n in corrs
        ]
        _, top_r, top_a, top_b, top_n = corrs[0]
        rel = add(
            f"Relationship: {label(top_a)} & {label(top_b)}",
            f"Across {top_n:,} records, {label(top_a)} and {label(top_b)} show a {'positive' if top_r > 0 else 'negative'} correlation (r = {top_r:+.2f}).",
            "Pearson correlation computed on complete numeric pairs. Correlation does not imply causation.",
            refs(rows),
            "comparison",
            "essay",
            bullets=corr_bullets,
        )
        rel["priority"] = 88
        rel["fields"] = [top_a, top_b]
    blank = sum(a["missing"] for a in fields)
    last = usable[-1]
    if len(usable) >= 4:
        proc_steps = [
            f"1. Review primary driver: {primary['stat']}",
            f"2. Benchmark segment spread: {top[1]['stat']}" if len(top) > 1 else f"2. Validate spread: {last['stat']}",
            (
                f"3. Audit {blank:,} blank cells across {len(fields)} fields."
                if blank
                else f"3. Confirm complete coverage across all {len(rows):,} records."
            ),
        ]
        proc = add(
            "Data review & action sequence",
            f"Three-step review path covering {len(rows):,} records and {len(fields)} indexed fields.",
            primary["notes"] + "\n" + last["notes"],
            refs(rows),
            "finding",
            "process",
            bullets=proc_steps,
        )
        proc["priority"] = 89
    closing_bullets = [f["stat"] for f in top[1:3] if len(f["stat"]) < 120]
    if blank:
        closing_bullets.append(
            f"Data quality check: {blank:,} blank cells detected across {len(fields)} fields."
        )
    closing_slide = add(
        "Conclusion & key takeaways",
        primary["stat"]
        + " "
        + (
            f"{blank:,} blank cells across the table warrant a coverage check."
            if blank
            else last["stat"]
        ),
        primary["notes"] + "\n" + last["notes"],
        refs(rows),
        "finding",
        "closing",
        bullets=closing_bullets[:3],
    )
    closing_slide["priority"] = 100
    closing_slide["keepHeadline"] = True
    closing_slide["kpis"] = kpis[:3]
    return True
