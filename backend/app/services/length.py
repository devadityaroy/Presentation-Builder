"""Deterministic storyboard allocation. No provider is called here."""

import re


def requested(count, brief):
    if count is None:
        m = re.search(
            r"\b(\d+)\s*[-– ]?\s*(?:slides?|pages?)\b|\b(?:slides|slide count|number of slides)\s*(?:of|to|=|:)?\s*(\d+)\b",
            brief,
            re.I,
        )
        if m:
            count = int(m[1] or m[2])
        else:
            words = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
            count = next(
                (
                    i
                    for i, w in enumerate(words, 1)
                    if re.search(r"\b" + w + r"[- ]slides?\b", brief, re.I)
                ),
                None,
            )
    if count is not None and not 1 <= count <= 150:
        raise ValueError("Choose between 1 and 150 slides.")
    return count


def allocate(current, reserve, count, brief=""):
    pool = current + reserve
    if not current or not 1 <= count <= 150:
        raise ValueError("Choose between 1 and 150 slides.")
    for i, v in enumerate(pool):
        v.setdefault("origin", i + 1)
    if count > len(pool):
        raise ValueError(
            f"Only {len(pool)} distinct topics are available. Choose a smaller count or add more source material."
        )
    # Record the current order (including manual moves) for reversible resizing.
    if count < len(current):
        for i, v in enumerate(current):
            v["returnOrder"] = i
        for v in reserve:
            if "returnOrder" in v:
                v["returnOrder"] += len(current)
    score = lambda i: pool[i].get("priority", 60) + (
        1000 if pool[i].get("pinned") else 0
    )
    if count < len(current):
        # Bookends, pinned edits, then priority with an even spread across tied groups.
        keep = {i for i, v in enumerate(current) if v.get("pinned")}
        if len(keep) > count:
            raise ValueError("Unpin some slides before choosing a smaller count.")
        for j in [0, len(current) - 1]:
            if len(keep) < count:
                keep.add(j)
        while len(keep) < count:
            keep.add(
                max(
                    (i for i in range(len(current)) if i not in keep),
                    key=lambda i: (score(i), min(abs(i - j) for j in keep)),
                )
            )
        selected = sorted(keep)
    else:
        selected = list(range(len(current)))
        extra = sorted(
            range(len(current), len(pool)),
            key=lambda i: ("returnOrder" in pool[i], score(i)),
            reverse=True,
        )[: count - len(current)]
        for i in sorted(extra):
            pos = next(
                (
                    j
                    for j, x in enumerate(selected)
                    if isinstance(pool[x]["origin"], int)
                    and isinstance(pool[i]["origin"], int)
                    and pool[x]["origin"] > pool[i]["origin"]
                ),
                len(selected),
            )
            if "returnOrder" in pool[i]:
                pos = next(
                    (
                        j
                        for j, x in enumerate(selected)
                        if pool[x].get("returnOrder", float("inf"))
                        > pool[i]["returnOrder"]
                    ),
                    len(selected),
                )
            if pool[i]["type"] == "closing" and "returnOrder" not in pool[i]:
                pos = len(selected)
            elif selected and pool[selected[-1]]["type"] == "closing":
                pos = min(pos, len(selected) - 1)
            selected.insert(pos, i)
    missed = []
    assigned = set()
    for m in re.finditer(
        r"(?im)\bslide\s*(\d+)\s*(?:[:.\-–]|should (?:cover|show|include)|about|on)\s*([^\n;]+)",
        brief,
    ):
        j = int(m[1]) - 1
        terms = set(re.findall(r"[a-z0-9]{2,}", m[2].lower())) - {
            "and",
            "the",
            "for",
            "with",
            "show",
            "slide",
            "this",
            "should",
        }

        def match(i):
            s = pool[i]
            return (
                30
                if any(
                    k.replace("_", " ").casefold() == m[2].strip().casefold()
                    for k in s.get("fields", [])
                )
                else 0
            ) + sum(
                (5 if word in s["title"].lower() else 0)
                + (3 if word in " ".join(s.get("fields", [])).lower() else 0)
                + (1 if word in s["message"].lower() else 0)
                for word in terms
            )

        best = max(
            (i for i in range(len(pool)) if i not in assigned),
            key=lambda i: (match(i), score(i)),
            default=None,
        )
        if best is None:
            missed.append(m[0])
            continue
        if not 0 <= j < count or match(best) == 0:
            missed.append(m[0])
            continue
        assigned.add(best)
        if best in selected:
            k = selected.index(best)
            selected[k], selected[j] = selected[j], selected[k]
        else:
            selected[j] = best
    slides = [pool[i] for i in selected]
    for i, v in enumerate(slides):
        v["number"] = i + 1
        v["bridge"] = slides[i + 1]["title"] if i + 1 < count else ""
    return dict(
        outline=slides,
        reserve=[v for i, v in enumerate(pool) if i not in selected],
        target=count,
        unmatched=missed,
        arc=dict(
            opening=slides[0]["message"],
            sequence=[v["title"] for v in slides[1:-1]],
            closing=slides[-1]["title"],
            takeaway=slides[-1]["message"],
        ),
    )


def bound(result, count, brief):
    slides = result["outline"]
    default = (
        min(len(slides), 15) if result.get("engine") == "analysis" else len(slides)
    )
    focus = result.get("focus")
    if focus and any(focus in v.get("fields", []) for v in result.get("reserve", [])):
        brief = f"Slide 3: {focus.replace('_',' ')}\n" + brief
    available = len(slides) + len(result.get("reserve", []))
    if count and count > available:
        result["lengthNotice"] = (
            f"Requested {count} slides. The sources support {available} distinct topics, so the draft stops there."
        )
        count = available
    result.update(allocate(slides, result.get("reserve", []), count or default, brief))
    included = {j for v in result["outline"] for j in v["evidence"]}
    for f in result["knowledge"]["facts"]:
        if result.get("engine") == "analysis":
            f["essential"] = f["id"] in included
        elif f["id"] not in included:
            f["essential"] = False
    result["target"] = count
    return result
