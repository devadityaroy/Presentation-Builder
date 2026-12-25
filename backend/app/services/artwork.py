"""Presentation artwork is illustrative. Send a preset or an explicit picture description, never raw records."""

import base64
import io
from PIL import Image, ImageStat
import os
import re

import httpx

from .inference import LocalError
from .ingest import image_data

SUBJECTS = [
    (
        r"wedding|marriage|muhurtham|invitation",
        "wedding",
        "white jasmine flowers and gold silk ribbon arranged around a dark teal envelope, on a marble table",
    ),
    (
        r"housing|properties|mortgage|real estate",
        "housing",
        "sunlight over contemporary residential buildings and tree-lined streets",
    ),
    (
        r"finance|revenue|ledger|sales|budget|income|expense",
        "finance",
        "an architectural closeup of a sunlit glass financial district with a striking teal reflection",
    ),
    (
        r"health|medicine|hospital",
        "health",
        "a modern sunlit clinical research lab with glassware and a microscope",
    ),
    (
        r"education|school|students|learning|college|timetable|teaching|faculty|campus|attendance",
        "education",
        "a sunlit library, stacked books on a wooden reading desk",
    ),
    (
        r"energy|climate|renewable",
        "energy",
        "a solar array in a landscape of rolling hills at sunrise",
    ),
    (
        r"tech|software|machine learning|artificial intelligence",
        "technology",
        "intricate close up of light traveling along fiber optic cables in a dark room",
    ),
    (
        r".*",
        "abstract",
        "a sculptural composition of folded teal and ivory paper with sharp diagonal shadows",
    ),
]


def subject_for(result):
    text = " ".join(
        [
            result["outline"][0]["title"],
            *[v["field"] for v in result.get("fieldIndex", [])],
        ]
    )
    return next(
        (label, subject)
        for pattern, label, subject in SUBJECTS
        if re.search(pattern, text, re.I)
    )


def generate(provider, subject):
    if provider not in ("gemini", "nvidia"):
        raise LocalError("Unknown image provider.")
    key = (os.getenv(provider.upper() + "_API_KEY") or "").strip()
    if not key:
        raise LocalError(f"{provider.title()} image generation needs an API key.")
    prompt = (
        "Create a square, premium editorial photograph of "
        + subject
        + ". Soft directional light, rich natural texture, subject centered, clean art direction. "
        "Minimal composition without lettering or logos."
    )
    if provider == "nvidia":
        model = (os.getenv("NVIDIA_IMAGE_MODEL") or "flux.2-klein-4b").strip()
        if model not in ("flux.3-image-klein", "flux.2-klein-4b"):
            raise LocalError("Invalid NVIDIA image model setting.")
        url = "https://ai.api.nvidia.com/v1/genai/black-forest-labs/" + model
        headers = {"Authorization": "Bearer " + key, "Accept": "application/json"}
        body = dict(
            prompt=prompt,
            width=1024,
            height=1024,
            steps=4 if model == "flux.2-klein-4b" else 30,
            samples=1,
        )
    else:
        model = (os.getenv("GEMINI_IMAGE_MODEL") or "gemini-3.1-flash-image").strip()
        if not re.fullmatch(r"[a-zA-Z0-9._-]+", model):
            raise LocalError("Invalid Gemini image model setting.")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        headers = {"x-goog-api-key": key}
        body = dict(
            contents=[dict(parts=[dict(text=prompt)])],
            generationConfig=dict(
                responseModalities=["TEXT", "IMAGE"],
                imageConfig=dict(aspectRatio="1:1"),
            ),
        )
    try:
        with httpx.Client(
            timeout=httpx.Timeout(75, connect=8),
            trust_env=False,
            follow_redirects=False,
        ) as client:
            response = client.post(url, headers=headers, json=body)
        if not response.is_success:
            reason = {
                400: "check the image model and API key",
                401: "key rejected",
                403: "access denied",
                404: "model unavailable",
                429: "quota or rate limit reached",
            }.get(response.status_code, "service unavailable")
            raise LocalError(
                f"{provider.title()} image request failed ({response.status_code}, {reason})."
            )
        data = response.json()
        if provider == "nvidia":
            encoded = data["artifacts"][0]["base64"]
            if not encoded:
                raise LocalError(
                    "NVIDIA returned no image ("
                    + str(data["artifacts"][0].get("finishReason", "empty result"))[:45]
                    + ")."
                )
        else:
            parts = data["candidates"][0]["content"]["parts"]
            encoded = next(
                p["inlineData"]["data"]
                for p in parts
                if "inlineData" in p and not p.get("thought")
            )
        if not isinstance(encoded, str) or len(encoded) > 28000000:
            raise ValueError()
        raw = base64.b64decode(encoded, validate=True)
        normalized = image_data(raw)
        with Image.open(
            io.BytesIO(base64.b64decode(normalized.split(",", 1)[1]))
        ) as picture:
            if min(picture.size) < 128 or max(ImageStat.Stat(picture).stddev) < 3:
                raise LocalError(
                    f"{provider.upper()} returned a blank or undersized image."
                )
        return normalized
    except httpx.HTTPError as e:
        raise LocalError(f"Could not reach {provider.title()} for cover art.") from e
    except (
        ValueError,
        KeyError,
        IndexError,
        TypeError,
        StopIteration,
        OSError,
        Image.DecompressionBombError,
    ) as e:
        raise LocalError(f"{provider.title()} returned no usable image.") from e


def illustrate(result, provider):
    from pathlib import Path

    slides = result["outline"]
    cover = next((s for s in slides if s["type"] == "opening"), None)
    if not cover:
        return
    assets = result["corpus"]["assets"]
    identifier = "illustration-cover"
    if provider == "reuse" and not any(k.startswith("illustration-") for k in assets):
        return
    label, subject = subject_for(result)
    library = {
        "education": ["campus", "computing", "education", "team"],
        "wedding": ["wedding", "flower", "fireworks"],
        "housing": ["homes", "interior", "solar"],
        "finance": ["finance", "city", "team", "office"],
        "technology": ["technology", "computing", "team"],
        "health": ["health", "team", "office"],
        "energy": ["solar", "field", "sky"],
        "abstract": ["facade", "city", "team", "office"],
    }
    selection = library[label]
    folder = Path(__file__).resolve().parents[1] / "art"
    # Keep the two bookends related even when the writing provider is offline.
    # The local business illustration is the unbranded building from the supplied
    # reference. Source pictures and explicit image-provider choices take priority.
    meeting = result.get("provider") == "gemini" and provider in ("local", "reuse")
    if meeting and (
        (provider == "local" and label in ("finance", "abstract"))
        or (provider == "reuse" and "illustration-leadership" in assets)
    ):
        identifier = "illustration-leadership"
        selection = ["leadership", *selection[1:]]

    def attach(slide, asset):
        slide["asset"] = asset
        if slide.get("baseline") is not None:
            slide["baseline"]["asset"] = asset

    generated = 0
    cloud = provider in ("gemini", "nvidia")
    if not cover.get("asset") and not cover.get("trace"):
        if cloud:
            try:
                assets[identifier] = generate(provider, subject)
                generated += 1
            except LocalError as exc:
                result["imageIssue"] = str(exc)
        if identifier not in assets:
            assets[identifier] = image_data(
                (folder / (selection[0] + ".jpg")).read_bytes()
            )
        attach(cover, identifier)
    used = {s.get("asset") for s in slides}
    for i, slide in enumerate(slides):
        if (
            meeting
            and slide["type"] == "closing"
            and (cover.get("asset") or "").startswith("illustration-")
            and (not slide.get("asset") or slide["asset"].startswith("illustration-"))
        ):
            attach(slide, cover["asset"])
            continue
        if slide.get("asset") or slide.get("trace"):
            continue
        if slide["type"] == "closing" and len(slides) > 2:
            hint = selection[2]
        elif slide["type"] == "essay" and slide.get("pictureHint"):
            hint = slide["pictureHint"]
        elif (
            slide["type"] == "essay"
            and i == 1
            and len(slides) > 3
            and len(slide["bullets"]) <= 3
        ):
            hint = selection[3] if len(selection) > 3 else selection[1]
        else:
            continue
        if "illustration-" + hint in used:
            continue
        key = "illustration-" + hint
        file = folder / (hint + ".jpg")
        if not file.is_file():
            continue
        # A provider gets preset descriptions only. Stop requesting on failure.
        if (
            cloud
            and generated < 3
            and not result.get("imageIssue")
            and key not in assets
        ):
            subjects = {
                "computing": "a bright university computer lab with desktops, keyboards and students seen from behind",
                "education": "a wood desk with books and an open notebook beside a classroom window",
                "team": "a small team at a work table discussing a document in a sunlit room",
                "office": "a modern office with warm pendant lamps and oak meeting tables",
                "city": "an expansive city skyline at twilight viewed from above",
                "flower": "an elegant close-up of a pastel wedding bouquet with jasmine and roses",
                "fireworks": "warm golden fireworks over an evening wedding celebration",
                "field": "a wind turbine in an open field",
                "sky": "the sun breaking through clouds above a sweeping valley",
                "solar": "a solar installation on the roof of a contemporary home",
                "interior": "a sunlit apartment interior with timber floors and large windows",
            }
            try:
                picture = generate(provider, subjects.get(hint, subject))
                if picture not in assets.values():
                    assets[key] = picture
                    generated += 1
                else:
                    result["imageIssue"] = (
                        "The provider repeated an image. Bundled photographs fill the remaining layouts."
                    )
            except LocalError as exc:
                result["imageIssue"] = str(exc)
        if key not in assets:
            assets[key] = image_data(file.read_bytes())
        attach(slide, key)
        if slide["type"] == "essay":
            slide["type"] = "image"
        used.add(key)
    if provider != "reuse":
        count = len({assets[v["asset"]] for v in slides if v.get("asset") in assets})
        if count:
            result["artwork"] = (
                f"{count} distinct illustration" + ("s" if count != 1 else "") + "."
            )
            if generated:
                result["artwork"] += f" {provider.upper()} generated {generated}."
            if count > generated:
                result["artwork"] += " Includes bundled or source artwork."
