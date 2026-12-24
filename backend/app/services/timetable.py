"""Recognise repeated day/period matrices before treating cells as measures."""

import re
from openpyxl.utils import get_column_letter

WEEK = re.compile(r"^(?:mon|tue|wed|thu|fri|sat|sun)", re.I)
GAP = re.compile(r"break|lunch|\d[.:]\d", re.I)
FREE = re.compile(r"[-–—]+|free|open\s*ho(?:i)?ur|lunch|break", re.I)
SCHEDULE = re.compile(
    r"\b(?:tt|timetables?|periods?|schedules?|faculty|venues?|rosters?|class(?:es)?|individuals?|sec(?:tions?)?|teachers?|staff|departments?|labs?|rooms?)\b",
    re.I,
)


def clean(value):
    return " ".join(str(value).split()) if value is not None else ""


def read_grids(corpus, sheet, data):
    """Count marked slots, not contact hours. A merged entry spans its period columns."""

    def at(i, j):
        return clean(data[i][j]) if 0 <= i < len(data) and 0 <= j < len(data[i]) else ""

    grids = []
    for i, row in enumerate(data):
        for j, v in enumerate(row):
            if not j or clean(v) != "1":
                continue
            cols = []
            for k in range(j, len(row)):
                cell = at(i, k)
                if cell == str(len(cols) + 1):
                    cols.append(k)
                elif not GAP.search(cell):
                    break
            if len(cols) < 4 or len(cols) > 16:
                continue
            start = i + 1
            while start <= i + 3 and start < len(data) and not at(start, j - 1):
                start += 1
            days = []
            for n in range(start, min(start + 7, len(data))):
                day = at(n, j - 1)
                if not (day == str(n - start + 1) or WEEK.match(day)):
                    break
                days.append(day)
            if len(days) < 3:
                continue
            label = at(i - 1, j - 1) or at(i - 1, j) or at(i, j - 1)
            if not (
                WEEK.match(days[0])
                or SCHEDULE.search(
                    " ".join([sheet.title, label, at(i, j - 1), corpus.name])
                )
            ):
                continue
            grids.append((i, j, cols, start, days, label))
    if not grids:
        return False
    spans = {
        (r.min_row - 1, r.min_col - 1): r.max_col - 1
        for r in sheet.merged_cells.ranges
        if r.min_row == r.max_row
    }
    role = "schedule"
    if re.search(r"venue|room|lab", sheet.title, re.I) and not any(
        re.match("sec", g[-1], re.I) for g in grids
    ):
        role = "venue"
    elif (
        re.search(r"individual|faculty|teacher|staff", sheet.title, re.I)
        or sum(bool(re.match(r"^(Dr|Ms|Mr|Mrs|Prof)\b", g[-1], re.I)) for g in grids)
        > 1
    ):
        role = "faculty"
    elif re.search("department", sheet.title, re.I):
        role = "department"
    elif re.search(r"\bsections?\b", sheet.title, re.I) or any(
        re.match("sec", g[-1], re.I) for g in grids
    ):
        role = "section"
    page = dict(
        file=corpus.name,
        sheet=sheet.title,
        hidden=sheet.sheet_state != "visible",
        role=role,
        grids=[],
    )
    indexed = {}
    for n, row in enumerate(data):
        text = " | ".join(
            f"{get_column_letter(j+1)}{n+1} {clean(v)}"
            for j, v in enumerate(row)
            if clean(v)
        )
        if text:
            indexed[n] = corpus.add(f"{sheet.title} · row {n+1}", text, "schedule")
    for i, j, cols, start, days, label in grids:
        if role == "venue" and not label.isdigit():
            label = " ".join(
                at(i - 1, k)
                for k in range(j - 1, min(j + 2, cols[-1] + 1))
                if at(i - 1, k)
            )
        lines = []
        for n in range(start, start + len(days)):
            values = []
            for col in cols:
                value = at(n, col)
                if not value:
                    value = next(
                        (
                            at(n, k)
                            for k in cols
                            if k < col and spans.get((n, k), -1) >= col
                        ),
                        "",
                    )
                values.append(value if value and not FREE.fullmatch(value) else "")
            lines.append(values)
        refs = [u for n in range(i - 1, start + len(days)) for u in indexed.get(n, [])]
        area = f"{get_column_letter(j)}{max(1,i)}:{get_column_letter(cols[-1]+1)}{start+len(days)}"
        page["grids"].append(
            dict(
                name=label or area,
                days=days,
                slots=lines,
                refs=refs,
                area=area,
                count=sum(bool(v) for line in lines for v in line),
            )
        )
    corpus.schedules.append(page)
    return True


def describe(pages, add):
    visible = [p for p in pages if not p["hidden"]] or pages

    def grids(role):
        return [g for p in visible if p["role"] == role for g in p["grids"]]

    def ids(items):
        return list(dict.fromkeys(r for g in items for r in g["refs"]))

    def location(p):
        return (
            p["sheet"].strip() + " · " + ", ".join(g["area"] for g in p["grids"][:12])
        )

    def table(title, msg, notes, items, headers, rows, priority, fields, heat=False):
        v = add(title, msg, notes, ids(items), "comparison", "table")
        v.update(
            matrix=[headers, *[[str(n) for n in row] for row in rows]],
            priority=priority,
            fields=fields,
            heat=heat,
        )
        return v

    allgrids = [g for p in visible for g in p["grids"]]
    faculty = [g for g in grids("faculty") if g["count"]]
    venues = grids("venue")
    sections = grids("section")
    departments = grids("department")
    rooms = [g for g in venues if g["count"]]
    blank = [g for g in venues if not g["count"]]

    def day_name(d):
        return "Day " + d if d.isdigit() else d

    def matrix(items):
        first = items[0]
        same = [
            g
            for g in items
            if g["days"] == first["days"]
            and len(g["slots"][0]) == len(first["slots"][0])
        ]
        return same, [
            [sum(bool(g["slots"][d][k]) for g in same) for k in range(len(line))]
            for d, line in enumerate(first["slots"])
        ]

    scope = (
        faculty
        or [g for g in sections if g["count"]]
        or rooms
        or [g for g in allgrids if g["count"]]
    )
    if not scope:
        raise ValueError(
            "These timetable grids have no marked periods. Add scheduled activities before creating a deck."
        )
    primary, counts = matrix(scope)
    days = primary[0]["days"]
    peak = max(map(sum, counts))
    peaks = [day_name(days[i]) for i, line in enumerate(counts) if sum(line) == peak]
    peak_label = " and ".join(peaks) if len(peaks) < 3 else f"{len(peaks)} days"
    subject = (
        "Faculty timetable"
        if faculty
        else (
            "Teaching timetable"
            if sections
            else "Room schedule" if rooms else "Schedule review"
        )
    )
    unit = (
        "faculty schedules"
        if faculty
        else (
            "section schedules"
            if sections
            else "room schedules" if rooms else "schedules"
        )
    )
    noun = (
        "faculty"
        if faculty
        else "section" if sections else "room" if rooms else "schedule"
    )
    subtotal = sum(map(sum, counts))
    key = (
        f"{peak_label} has the most scheduled periods"
        if len(peaks) == 1
        else f"{peak_label} share the highest load"
    )
    detail = (
        f"{peak} of {subtotal} marked {noun} periods fall on {peaks[0]}."
        if len(peaks) == 1
        else f"Each peak day has {peak} marked periods across {len(primary)} {unit}."
    )
    basis = "Each marked period counts once per grid. Merged entries cover every period they span. Empty cells, dashes, breaks and open hours are excluded. A marked period does not establish attendance, duration or a unique class."
    if len(primary) != len(scope):
        basis += f" The comparison includes {len(primary)} of {len(scope)} populated grids with the same day and period structure."
    add(
        subject,
        f"{len(primary)} {unit} over a {len(days)}-day cycle, with {len(counts[0])} periods each day.",
        basis,
        ids(primary),
        "context",
        "opening",
    )
    points = []
    if len(counts[0]) >= 4:
        half = len(counts[0]) // 2
        early = sum(sum(row[:half]) for row in counts)
        if faculty:
            points.append(
                f"{peaks[0]} is busiest with {peak} marked periods."
                if len(peaks) == 1
                else detail
            )
            key = f"Periods 1 to {half} account for {early/subtotal:.0%} of faculty entries"
            detail = f"Across the {len(days)} days, {early} of {subtotal} marked faculty periods fall in the first {half} periods of the day."
        else:
            points.append(
                f"Periods 1 to {half} account for {early} of the {subtotal} marked periods ({early/subtotal:.0%})."
            )
    if rooms:
        points.append(f"{len(rooms)} of {len(venues)} venue grids show bookings.")
    if blank:
        points.append(
            f"Confirm availability in the {len(blank)} rooms with empty schedules."
        )
    if not points:
        points = [
            f"{day_name(day)} has {sum(line)} marked periods."
            for day, line in zip(days, counts)
            if day_name(day) not in peaks
        ][:3]
    summary = add(
        key,
        detail,
        basis + " Counts from different views are kept separate.",
        ids(allgrids),
        "finding",
        "essay",
        bullets=points,
    )
    summary.update(priority=99, fields=["Overview"], section="Executive summary")
    high = max(map(max, counts))
    windows = [
        (day_name(days[i]), j + 1)
        for i, line in enumerate(counts)
        for j, n in enumerate(line)
        if n == high
    ]
    examples = ", ".join(f"{d}, period {k}" for d, k in windows[:2])
    table(
        (
            "Faculty schedules by day and period"
            if faculty
            else (
                "Section schedules by day and period"
                if sections
                else "Concurrent bookings"
            )
        ),
        f"Each cell counts {unit} with an entry in that period. "
        + (
            f"The peak is {high} at {examples}."
            if len(windows) == 1
            else f"The peak of {high} occurs in {len(windows)} time slots."
        ),
        basis + "\n" + examples,
        primary,
        ["Day"] + [f"P{i+1}" for i in range(len(counts[0]))] + ["Total"],
        [[day_name(day), *line, sum(line)] for day, line in zip(days, counts)],
        96,
        ["Periods", "Faculty" if faculty else "Schedule"],
        True,
    )
    if rooms:
        ranked = sorted(rooms, key=lambda g: -g["count"])
        leader = ranked[0]
        cap = sum(len(line) for line in leader["slots"])
        busiest = [g["name"] for g in ranked if g["count"] == leader["count"]]
        room_label = lambda g: (
            "Room " + g["name"] if g["name"].isdigit() else g["name"].title()
        )
        headline = (
            room_label(leader) + " has the most bookings"
            if len(busiest) == 1
            else "The busiest teaching spaces"
        )
        msg = f"{room_label(leader)} has entries in {leader['count']} of {cap} periods ({leader['count']/cap:.1%})."
        detail = [
            f"{room_label(g)} · {g['count']} of {sum(map(len,g['slots']))} periods marked"
            for g in ranked[1:4]
        ]
        v = add(
            headline,
            msg,
            basis
            + "\n"
            + "\n".join(location(p) for p in visible if p["role"] == "venue"),
            ids(venues),
            "finding",
            "essay",
            bullets=detail,
        )
        v.update(priority=94, fields=["Venues", "Rooms"], pictureHint="computing")
    checks = []
    for g in blank:
        code = re.search(r"\b(\d{3,4})\b", g["name"])
        if not code:
            continue
        num = code[1]
        pattern = re.compile(
            r"\b(?:ND|NA|N|New\s*Admin|NwAdn|Room)\s*" + num + r"\b", re.I
        )

        def mentions(items):
            return [
                v for s in items for row in s["slots"] for v in row if pattern.search(v)
            ]

        linked = mentions(sections)
        staff = mentions(faculty)
        if linked or staff:
            checks.append([num, len(linked), len(staff), (linked or staff)[0]])
    if checks:
        table(
            "Room assignments need confirmation",
            "These rooms have blank venue grids. The counts show periods that mention each room code in the other timetables.",
            "Counts use explicit building or room prefixes (ND, NA, N, New Admin, NwAdn or Room). Bare numbers are excluded. The views may describe the same class. Do not sum them. Verify building codes before treating these as conflicts.",
            venues + sections + faculty,
            ["Room", "Section periods", "Faculty periods", "Example entry"],
            checks[:6],
            98,
            ["Room checks", "Sections", "Faculty"],
        )
    if departments:
        labels = [
            re.sub(r"^IT\s+", "", g["name"].strip(), flags=re.I)
            .replace("I year", "First-year")
            .replace("Maths -First year Calculus", "First-year calculus")
            for g in departments
        ]
        from .analysis import point

        top = max(g["count"] for g in departments)
        leaders = [labels[i] for i, g in enumerate(departments) if g["count"] == top]
        msg = (
            " and ".join(leaders[:2])
            + (" each have " if len(leaders) > 1 else " has ")
            + f"{top} marked periods, the highest count among the {len(departments)} schedules."
        )
        if len(leaders) > 2:
            msg = f"{len(leaders)} department schedules share the highest count of {top} marked periods."
        graph = (
            dict(
                name="Marked periods",
                category="Department schedule",
                points=[
                    point(labels[i], g["count"], "", [g])
                    for i, g in enumerate(departments)
                ],
            )
            if 1 < len(departments) <= 8
            else None
        )
        v = add(
            "Teaching across departments",
            msg,
            basis
            + " A cell can list several sections. It counts as one marked period for that subject.",
            ids(departments),
            "finding",
            "chart" if graph else "essay",
            graph,
        )
        v.update(priority=71, fields=["Departments"])
    elif len(primary) > 1:
        ranked = sorted(primary, key=lambda g: -g["count"])
        table(
            "How the schedule varies",
            f"Marked periods range from {ranked[-1]['count']} to {ranked[0]['count']} per schedule. The busiest schedules appear first.",
            basis,
            primary,
            ["Schedule", "Marked periods", "Days with entries"],
            [
                [g["name"], g["count"], sum(any(line) for line in g["slots"])]
                for g in ranked[:6]
            ],
            77,
            ["Workload"],
        )
    actions = []
    if checks:
        numbers = [row[0] for row in checks[:6]]
        names = (
            "room " + numbers[0]
            if len(numbers) == 1
            else "rooms " + ", ".join(numbers[:-1]) + " and " + numbers[-1]
        )
        actions.append(
            f"Confirm the building codes for {names} before assigning these spaces."
        )
        actions.append("Update the venue grids with the confirmed bookings.")
    remaining = [
        m[0]
        for g in blank
        if (m := re.search(r"\b\d{3,4}\b", g["name"]))
        and m[0] not in {r[0] for r in checks}
    ]
    if remaining:
        actions.append(
            "Confirm availability for "
            + ("room " if len(remaining) == 1 else "rooms ")
            + ", ".join(remaining)
            + "."
        )
    if faculty and grids("schedule"):
        dated = [
            g
            for g in grids("schedule")
            if any(re.search(r"\d", d) and WEEK.match(d) for d in g["days"])
        ]
        if dated:
            actions.append(
                "Verify the dated changes for "
                + re.sub(r"\.(?=[A-Z])", ". ", dated[0]["name"])
                + " against the regular timetable."
            )
    if not actions:
        actions.append(
            f"Check coverage for {windows[0][0]}, period {windows[0][1]}, when {high} schedules overlap."
            if high > 1
            else f"Confirm the entry for {windows[0][0]}, period {windows[0][1]}."
        )
    close = add(
        (
            "Before publishing the timetable"
            if faculty or sections
            else "Before sharing the schedule"
        ),
        actions[0],
        basis + "\n" + "\n".join(location(p) for p in visible),
        ids(allgrids),
        "finding",
        "closing",
        bullets=actions[1:],
    )
    close.update(priority=97, fields=["Review"])
    return subject
