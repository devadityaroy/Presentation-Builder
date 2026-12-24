"""Deterministic, auditable numerical statements selected by the local director."""

from typing import Literal
from pydantic import BaseModel, Field
from .inference import LocalError


class Lens(BaseModel):
    series: str
    emphasis: Literal["range", "highest", "lowest", "comparison"]
    rationale: str


class ReportPlan(BaseModel):
    focus: list[Lens] = Field(min_length=1)
    openingSource: int
    closingSource: int


def compact_report(corpus):
    prose = [u for u in corpus["units"] if u["kind"] != "table"]
    return (
        0 < len(corpus["series"]) <= 8
        and len(prose) <= 5
        and all(
            u["kind"] not in ("chart", "image", "formula") and len(u["text"]) <= 240
            for u in prose
        )
        and len(corpus["units"]) <= 50
    )


def number(point):
    return point["display"]


def report_frames(model, corpus, knowledge, arc, direction):
    # For small tables the model selects the scope, sequence and comparison.
    # The source index supplies all nouns, labels, quantities and comparisons.
    prose = [u for u in corpus["units"] if u["kind"] != "table"]
    series = {s["id"]: s for s in corpus["series"]}
    units = {u["id"]: u for u in corpus["units"]}
    metadata = [
        dict(
            id=k,
            name=s["name"],
            category=s["category"],
            values=[(p["label"], number(p)) for p in s["points"]],
        )
        for k, s in series.items()
    ]

    def check(plan):
        if any(f.series not in series for f in plan.focus):
            raise ValueError("Select only series IDs " + str(list(series)))

    plan = model.ask(
        ReportPlan,
        "Select the most useful comparisons for this audience, in narrative order. Use each relevant series once, avoid redundant metrics. Use exact series IDs. Select passage IDs from prose for the opening objective and the concluding action, or zero when absent. Do not infer targets, trends or decisions from observations.",
        dict(
            prose=[[x["id"], x["text"]] for x in prose],
            series=metadata,
            narrative=arc,
            direction=direction,
        ),
        check=check,
    )
    chosen = {x.series: x for x in plan.focus}
    heading = next((u for u in prose if u["kind"].lower().startswith("heading")), None)
    body = [u for u in prose if u != heading]
    intro = next(
        (u for u in body if u["id"] == plan.openingSource), body[0] if body else None
    )
    outro = next(
        (u for u in body if u["id"] == plan.closingSource and u != intro),
        body[-1] if len(body) > 1 and body[-1] != intro else None,
    )
    if intro and outro and intro["id"] > outro["id"]:
        intro, outro = outro, intro
    facts = knowledge["facts"]

    def frame(title, msg, refs, purpose, notes, **extra):
        refs = sorted(set(refs))
        ids = [f["id"] for f in facts if set(f["sources"]) <= set(refs)]
        return dict(
            title=title,
            message=msg,
            refs=refs,
            evidence=ids,
            bullets=[],
            purpose=purpose,
            notes=notes,
            bridge="",
            **extra,
        )

    frames = []
    first = series[next(iter(chosen))]
    scope = first["name"] + " by " + first["category"].lower()
    subjects = [x for x in [heading, intro] if x]
    if subjects:
        title = heading["text"] if heading else scope
        msg = intro["text"] if intro else scope
        refs = [x["id"] for x in subjects]
        if not heading or not intro:
            refs.extend(first["points"][0]["refs"])
        frames.append(
            frame(title, msg, refs, "Establish the scope of the review.", msg)
        )
    # Additional high-priority metrics cannot silently disappear.
    for s in series.values():
        if any(
            f["essential"]
            and any(set(f["sources"]) & set(p["refs"]) for p in s["points"])
            for f in facts
        ):
            chosen.setdefault(
                s["id"],
                Lens(
                    series=s["id"],
                    emphasis="range",
                    rationale="Retain the source comparison.",
                ),
            )
    for key, lens in chosen.items():
        s = series[key]
        points = s["points"]
        lo, hi = min(points, key=lambda p: p["value"]), max(
            points, key=lambda p: p["value"]
        )
        label = s["name"]
        category = s["category"]
        low, high = number(lo), number(hi)
        title = label + " by " + category.lower()
        if lo["value"] == hi["value"]:
            message = f"All displayed values are {high}."
        else:
            if (
                lens.emphasis == "highest"
                and sum(p["value"] == hi["value"] for p in points) == 1
            ):
                title = f"{hi['label']} leads in {label.lower()}"
            if (
                lens.emphasis == "lowest"
                and sum(p["value"] == lo["value"] for p in points) == 1
            ):
                title = f"{lo['label']} has the lowest {label.lower()}"
            message = (
                f"{hi['label']} recorded {high}, compared with {low} for {lo['label']}."
            )
        refs = [ref for p in points for ref in p["refs"]]
        notes = "\n".join(units[k]["text"] for k in dict.fromkeys(refs))
        frames.append(
            frame(
                title,
                message,
                refs,
                "Compare " + label + " across " + category.lower() + ".",
                notes,
                metric=key,
            )
        )
    if outro:
        last = series[next(reversed(chosen))]
        top = max(last["points"], key=lambda p: p["value"])
        title = outro["text"].rstrip(".")
        msg = f"{top['label']} recorded {number(top)} in {last['name'].lower()}."
        remaining = [u for u in body if u not in (intro, outro)]
        frames.append(
            frame(
                title,
                msg,
                [outro["id"], *top["refs"], *[x["id"] for x in remaining]],
                "Return to the action in the source.",
                "\n".join(x["text"] for x in remaining + [outro]),
            )
        )
    for i, f in enumerate(frames):
        if i < len(frames) - 1:
            f["bridge"] = frames[i + 1]["title"]
        f["grounded"] = True
    # Keep the narrative review faithful to the analytical storyboard.
    arc.update(
        opening=frames[0]["message"],
        sequence=[v["title"] for v in frames if "metric" in v],
        takeaway=frames[-1]["message"],
        closing=frames[-1]["title"],
    )
    overview = knowledge["overview"]
    overview.update(
        argument=frames[0]["message"],
        purpose=intro["text"] if intro else scope,
        subject=heading["text"] if heading else scope,
    )
    return frames
