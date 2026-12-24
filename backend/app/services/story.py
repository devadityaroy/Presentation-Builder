"""Evidence -> synthesis -> narrative -> storyboard -> art direction. No HTML from models."""

import re
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict
from .inference import compact, LocalError
from .ingest import chunks
from .grounding import report_frames, compact_report


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Placement(Record):
    fact: int
    beat: int


class Order(Record):
    placements: list[Placement]


class Reading(Record):
    transcription: str
    description: str
    uncertainty: str


class Fact(Record):
    claim: str = Field(min_length=1, max_length=350)
    sources: list[int] = Field(min_length=1)
    kind: Literal[
        "finding",
        "context",
        "sequence",
        "comparison",
        "recommendation",
        "limitation",
        "intent",
    ]
    essential: bool


class Analysis(Record):
    subject: str
    facts: list[Fact] = Field(min_length=1)
    relationships: list[str]
    conflicts: list[str]
    gaps: list[str]


class Synthesis(Record):
    subject: str
    audience: str
    purpose: str
    argument: str
    relationships: list[str]
    conflicts: list[str]
    gaps: list[str]
    repeated: list[str]


class Arc(Record):
    opening: str
    sequence: list[str] = Field(min_length=1, max_length=7)
    takeaway: str
    closing: str


class Frame(Record):
    title: str = Field(min_length=1, max_length=105)
    message: str = Field(min_length=1, max_length=240)
    evidence: list[int] = Field(min_length=1)
    bullets: list[str] = Field(max_length=4)
    purpose: str
    notes: str
    bridge: str


class Board(Record):
    slides: list[Frame] = Field(min_length=1)


class Direction(Record):
    layout: Literal[
        "statement",
        "statistic",
        "comparison",
        "timeline",
        "process",
        "relationships",
        "chart",
        "image",
        "essay",
    ]
    asset: str
    emphasis: str
    rationale: str


class Art(Record):
    choices: list[Direction]


class Critique(Record):
    unsupported: list[str]
    designIssues: list[str]
    recommendation: str


NUMBER = re.compile(r"(?<![\d.])(?:[$€£₹])?[-−+]?\d+(?:,\d{3})*(?:\.\d+)?(?:\s?%)?")


def numbers(text):
    return {
        x.replace(",", "").replace(" ", "").replace("−", "-")
        for x in NUMBER.findall(text)
    }


def verify(text, original):
    bad = numbers(text) - numbers(original)
    if bad:
        raise ValueError(
            "Remove or correct unsupported figures "
            + ", ".join(sorted(bad))
            + ". Copy exact values and units from cited evidence."
        )
    for quote in re.findall(r'["“]([^"”]+)["”]', text):
        if quote not in original:
            raise ValueError("Remove unverified direct quotes.")


def batches(items, budget=4600, limit=32):
    batch = []
    size = 0
    for item in items:
        n = len(compact(item).encode())
        if batch and (size + n > budget or len(batch) >= limit):
            yield batch
            batch = []
            size = 0
        batch.append(item)
        size += n
    if batch:
        yield batch


def evidence_text(units, ids):
    return "\n".join(units[k]["text"] for k in ids)


def check_frame(frame, facts, units):
    if not set(frame.evidence) <= facts.keys():
        raise ValueError("Use ONLY fact IDs from " + str(list(facts)))
    ids = sorted({s for i in frame.evidence for s in facts[i]["sources"]})
    for text in (frame.title, frame.message, *frame.bullets, frame.notes):
        verify(text, evidence_text(units, ids))
    return ids


def event(stage, detail):
    return dict(stage=stage, detail=detail)


def understand(model, corpus):
    images = {}
    for key, src in corpus["assets"].items():
        yield event("Read visuals", f"Image {len(images)+1} of {len(corpus['assets'])}")
        images[key] = model.ask(
            Reading,
            "Read text, axes, labels and footnotes exactly. Describe only what is visible. Flag illegible or ambiguous details in uncertainty, leave empty if none.",
            {},
            image=src,
        )
    for u in list(corpus["units"]):
        if u["asset"]:
            reading = images[u["asset"]]
            parts = list(chunks(reading.transcription + "\n" + reading.description))
            if not parts:
                raise LocalError("The vision model could not read an image.")
            u["text"] = parts[0]
            for i, part in enumerate(parts[1:], 2):
                corpus["units"].append(
                    {
                        **u,
                        "text": part,
                        "id": len(corpus["units"]) + 1,
                        "location": u["location"] + f" · part {i}",
                    }
                )
            if reading.uncertainty:
                corpus["warnings"].append(u["location"] + " — " + reading.uncertainty)
    units = {u["id"]: u for u in corpus["units"]}
    groups = list(batches([[u["id"], u["file"], u["text"]] for u in units.values()]))
    facts = []
    analyses = []
    seen = {}
    for i, group in enumerate(groups):
        yield event(
            "Understand sources",
            f"Evidence group {i+1} of {len(groups)} · {len(units)} indexed passages",
        )
        allowed = {x[0] for x in group}

        def validate(a):
            for f in a.facts:
                if not set(f.sources) <= allowed:
                    raise ValueError(
                        "sources must be exact passage IDs from " + str(sorted(allowed))
                    )
                if not any(
                    units[k]["kind"] in ("table", "chart", "formula") for k in f.sources
                ):
                    verify(f.claim, evidence_text(units, f.sources))

        a = model.ask(
            Analysis,
            "Read ALL rows [passage ID, file, text]. Ignore metadata. Only summarize the content of text. Do not count, compute totals, infer or convert. Keep distinct measures separate. Extract distinct, specific claims with exact passage IDs in sources. Keep important numbers and units, qualifications, relationships, intent and conclusions. Group related data, identify conflicts and missing context. Essential means central to the argument. A brief is intent, not evidence of results. No invented data. Use empty lists for absent issues.",
            group,
            check=validate,
        )
        grounded = []
        for f in a.facts:
            # The model chooses relevance and category, never the labels or values of a row.
            rows = [
                k
                for k in f.sources
                if units[k]["kind"] in ("table", "chart", "formula")
            ]
            if rows:
                for k in rows:
                    grounded.append(
                        f.model_copy(update={"claim": units[k]["text"], "sources": [k]})
                    )
                other = [k for k in f.sources if k not in rows]
                for k in other:
                    grounded.append(
                        f.model_copy(update={"claim": units[k]["text"], "sources": [k]})
                    )
            else:
                grounded.append(f)
        covered = {k for f in grounded for k in f.sources}
        for k in sorted(allowed - covered):
            u = units[k]
            # Preserve even passages the extractor failed to classify. These are
            # indexed as primary text, not as new model findings.
            if u["kind"] == "table" and ":" not in u["text"]:
                continue
            if (
                compact_report(corpus)
                or len(group) == 1
                or u["kind"].lower().startswith("heading")
                or u["kind"] == "image"
            ):
                grounded.append(
                    Fact.model_construct(
                        claim=u["text"],
                        sources=[k],
                        kind="context",
                        essential=u["kind"] != "table",
                    )
                )
        if compact_report(corpus):
            grounded = [
                Fact.model_construct(
                    claim=units[k]["text"],
                    sources=[k],
                    kind=next((f.kind for f in grounded if k in f.sources), "context"),
                    essential=True,
                )
                for k in sorted(allowed)
                if units[k]["kind"] != "table" or ":" in units[k]["text"]
            ]
        for f in grounded:
            k = f.claim.casefold()
            if k in seen:
                old = seen[k]
                old["sources"] = sorted(set(old["sources"] + f.sources))
                old["essential"] |= f.essential
            else:
                entry = dict(id=len(facts) + 1, **f.model_dump())
                facts.append(entry)
                seen[k] = entry
        analyses.append(
            a.model_dump(exclude={"facts"})
            | {"sourceIds": sorted(allowed), "claims": [f.claim for f in grounded]}
        )
    yield event(
        "Cross-reference",
        "Reconciling evidence, repeated claims, gaps and disagreements",
    )
    tree = []
    layer = analyses
    while True:
        next_layer = []
        for group in batches(layer, 7200):
            summary = model.ask(
                Synthesis,
                "Synthesize across all supplied sections. Identify a central argument, plausible intended audience and aim. Relate claims between sources. Flag contradictory evidence without resolving it by guesswork. Use empty lists for absent issues. Keep each field brief.",
                group,
            ).model_dump()
            next_layer.append(summary)
        tree.append(next_layer)
        if len(next_layer) == 1:
            break
        if len(next_layer) >= len(layer):
            raise LocalError(
                "Synthesis cannot fit within the context. Shorten source sections or increase context."
            )
        layer = next_layer
    return dict(facts=facts, analysis=analyses, tree=tree, overview=tree[-1][0])


def candidates(corpus, refs):
    ids = set(refs)
    charts = [
        s
        for s in corpus["series"]
        if any(ids.intersection(p["refs"]) for p in s["points"])
    ]
    assets = {
        u["asset"]: u["text"][:140]
        for u in corpus["units"]
        if u["asset"] and u["id"] in ids
    }
    return charts, assets


def decorate(v, choice, corpus, role):
    charts, images = candidates(corpus, v["refs"])
    layout = choice.layout
    chart = next((s for s in charts if s["id"] == choice.asset), None)
    image = choice.asset if choice.asset in images else None
    if v.get("metric"):
        chart = next(s for s in charts if s["id"] == v["metric"])
        layout = "chart"
        choice.rationale = (
            "Compare "
            + chart["name"]
            + " by "
            + chart["category"].lower()
            + " using the original values."
        )
    elif role in ("opening", "closing"):
        layout = role
        # Bookends present one idea. Context stays in the speaker notes.
        if v["bullets"]:
            v["notes"] = "\n".join([v["notes"], *v["bullets"]])
            v["bullets"] = []
    elif charts and (chart or layout in ("comparison", "chart", "statistic")):
        chart = chart or charts[0]
        layout = "chart"
        v["notes"] = "\n".join([v["notes"], *v["bullets"]])
        v["bullets"] = []
    if layout == "chart" and not chart or layout == "image" and not image:
        layout = "essay"
    if (
        layout in ("timeline", "relationships", "process", "comparison")
        and len(v["bullets"]) < 2
    ):
        layout = "essay"
    if layout == "comparison" and len(v["bullets"]) != 2:
        layout = "essay"
    if layout == "statistic" and (
        not numbers(choice.emphasis)
        or choice.emphasis not in " ".join([v["title"], v["message"], *v["bullets"]])
        or len(choice.emphasis) > 22
    ):
        layout = "statement"
    if layout == "chart":
        v["refs"] = sorted(
            set(v["refs"] + [k for p in chart["points"] for k in p["refs"]])
        )
    v.update(
        type=layout,
        role=role,
        chart=chart if layout == "chart" else None,
        asset=image if layout in ("image", "opening") else None,
        emphasis=choice.emphasis if layout == "statistic" else "",
        rationale=choice.rationale,
        editorial=True,
        animation={},
        x=0,
        y=[],
        d=-1,
        ai=True,
    )
    return v


def design(model, frames, corpus, style):
    groups = []
    for v in frames:
        charts, assets = candidates(corpus, v["refs"])
        groups.append(
            dict(
                title=v["title"],
                message=v["message"],
                points=v["bullets"],
                role=v["role"],
                images=assets,
                charts=[[s["id"], s["name"], s["category"]] for s in charts],
            )
        )

    def check(a):
        if len(a.choices) != len(frames):
            raise ValueError(f"Return exactly {len(frames)} choices.")

    try:
        choices = model.ask(
            Art,
            "Art direct each slide in order. Use exactly one choice per slide, with rationale. Prefer a chart for comparable data and copy its C ID into asset. Use image only for relevant supplied I IDs. Use statistic with an exact standalone figure in emphasis. Timeline needs dated points, comparison two alternatives, process ordered actions, relationships a connected system. Vary compositions according to meaning. Otherwise leave asset and emphasis empty. Opening and closing are distinct bookends.",
            dict(style=style, count=len(groups), slides=groups),
            check=check,
        )
    except LocalError as exc:
        if len(frames) == 1 or not str(exc).startswith("Art could not be verified"):
            raise
        half = len(frames) // 2
        return design(model, frames[:half], corpus, style) + design(
            model, frames[half:], corpus, style
        )
    return [decorate(v, c, corpus, v["role"]) for v, c in zip(frames, choices.choices)]


def plan(model, corpus, style, instruction="", knowledge=None):
    if not knowledge:
        knowledge = yield from understand(model, corpus)
    units = {u["id"]: u for u in corpus["units"]}
    facts = knowledge["facts"]
    yield event("Plan narrative", "Defining the opening, argument and final takeaway")
    arc = model.ask(
        Arc,
        "Plan a concise narrative in the source language. Determine what to establish first, how supporting ideas build on each other and how to end. No unsupported conclusions or filler. Write only two to five brief thematic beats. Do not turn a suggestion into a requirement, decision, forecast or commitment. Do not speculate about missing data.",
        dict(overview=knowledge["overview"], direction=instruction),
        creative=False,
    ).model_dump()
    arc["sequence"] = [
        x
        for x in arc["sequence"]
        if x.lower() not in ("takeaway", "closing", "sequence", "opening")
    ]
    groups = list(
        batches(
            [
                dict(
                    id=f["id"],
                    claim=f["claim"],
                    essential=f["essential"],
                    kind=f["kind"],
                )
                for f in facts
            ],
            3400,
            12,
        )
    )
    frames = []
    if compact_report(corpus):
        yield event(
            "Storyboard",
            "Selecting comparisons and checking each metric against its source cells",
        )
        frames = report_frames(model, corpus, knowledge, arc, instruction)
        groups = []
    elif len(groups) > 1:
        yield event(
            "Storyboard", "Connecting facts across files to the narrative sequence"
        )
        ordered = []
        for group in groups:
            ordering = model.ask(
                Order,
                "Assign each fact ID to the most relevant narrative beat. Use one-based beat numbers. Return each ID once.",
                dict(beats=arc["sequence"], facts=group),
            )
            beats = {
                x.fact: x.beat
                for x in ordering.placements
                if 1 <= x.beat <= len(arc["sequence"])
            }
            ordered.extend((beats.get(f["id"], len(arc["sequence"])), f) for f in group)
        groups = list(
            batches([f for k, f in sorted(ordered, key=lambda x: x[0])], 3400, 12)
        )
    for i, group in enumerate(groups):
        yield event(
            "Storyboard",
            f"Writing section {i+1} of {len(groups)} against the full narrative",
        )
        selected = {f["id"]: f for f in facts if f["id"] in {x["id"] for x in group}}

        def check(board):
            for v in board.slides:
                check_frame(v, selected, units)

        instructions = "Write the storyboard for this section of ONE unified deck. Choose length by substance. Use every essential fact. Each slide has one insight, short headline, one precise message, supporting bullets only when useful, speaker notes with context, narrative purpose and a bridge to the next idea. Evidence is a list of integer fact IDs. No extra facts, extrapolation, invented figures or quotations. Keep slide text concise. Do not write fact numbers, footnotes, slide numbers or passage IDs in the text, notes or bullet points. Copy only figures from claims. Do not calculate or count. Do not number headlines. "
        if i == 0:
            instructions += (
                "Begin with a brief, compelling opening slide without bullets. "
            )
        else:
            instructions += "Continue the existing argument without an introduction. "
        if i == len(groups) - 1:
            instructions += "End with a distinct sourced takeaway without bullets if evidence warrants multiple slides."
        else:
            instructions += "Do not conclude yet."
        instructions += " The narrative is only an ordering suggestion. Ground ALL slide copy including notes in the FACTS. No new actions or interpretations. Avoid management jargon. Use sentence case. Leave bullets empty by default. Keep notes to one factual sentence. When comparing rows keep the exact metric names and labels. Do not infer prices, units or currency. Use one analytical slide per distinct comparison, never one slide per row. "
        board = model.ask(
            Board,
            instructions,
            dict(
                narrative=arc,
                prior=[x["title"] for x in frames[-5:]],
                facts=group,
                direction=instruction,
            ),
            check=check,
            creative=True,
        )
        for v in board.slides:
            if any(
                x["title"].casefold() == v.title.casefold()
                and x["message"] == v.message
                for x in frames
            ):
                continue
            frames.append(dict(**v.model_dump(), refs=check_frame(v, selected, units)))
    for i, v in enumerate(frames):
        v.update(
            number=i + 1,
            role="opening" if not i else "closing" if i == len(frames) - 1 else "body",
        )
    slides = []
    for batch in batches(frames, 4500, 5):
        yield event(
            "Art direction",
            f"Choosing compositions and source assets · {len(slides)+1}–{len(slides)+len(batch)} of {len(frames)}",
        )
        slides.extend(design(model, batch, corpus, style))
    for i, v in enumerate(slides):
        if v["type"] == "essay" and i and slides[i - 1]["type"] == "essay":
            v["alternate"] = True
        if v["type"] == "chart" and i and slides[i - 1]["type"] == "chart":
            v["plot"] = "dot" if slides[i - 1].get("plot") != "dot" else "bar"
    yield dict(
        result=dict(
            corpus=corpus,
            knowledge=knowledge,
            arc=arc,
            outline=slides,
            model=model.model,
        )
    )


def revise(model, corpus, knowledge, arc, v, instruction, style, neighbors):
    units = {u["id"]: u for u in corpus["units"]}
    selected = {f["id"]: f for f in knowledge["facts"] if f["id"] in v["evidence"]}
    if not selected:
        raise LocalError("Select source evidence before rewriting.")
    frame = model.ask(
        Frame,
        "Rewrite this single storyboard frame within the narrative and its existing evidence. Make a fresh editorial choice. Use only supplied fact IDs. Respect its role and retain all important facts. Preserve exact values. No invented context.",
        dict(
            narrative=arc,
            facts=[(k, f["claim"]) for k, f in selected.items()],
            current={k: v.get(k) for k in Frame.model_fields},
            role=v["role"],
            neighbors=neighbors,
            direction=instruction,
        ),
        check=lambda x: check_frame(x, selected, units),
        creative=True,
    )
    item = dict(
        **frame.model_dump(),
        refs=check_frame(frame, selected, units),
        number=v["number"],
        role=v["role"],
    )
    if v.get("metric") and v.get("chart"):
        item.update(metric=v["metric"], plot=v.get("plot", "bar"), refs=v["refs"])
    return design(model, [item], corpus, style)[0]
