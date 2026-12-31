"""Presentation artwork is illustrative. Send a preset or an explicit picture description, never raw records."""

import base64
import colorsys
import hashlib
import io
import itertools
import math
from PIL import Image, ImageDraw, ImageFilter, ImageStat
import numpy as np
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
        r"orchid|flower|botanical|floral|botany",
        "botanical",
        "a close-up of flowers in soft natural light against a blurred garden",
    ),
    (
        r"housing|property|properties|mortgage|real estate|bedroom|apartment",
        "housing",
        "sunlight over contemporary residential buildings and tree-lined streets",
    ),
    (
        r"health|medicine|hospital|clinical|patient|pharma|medical",
        "health",
        "a modern sunlit clinical research lab with glassware and a microscope",
    ),
    (
        r"education|school|student|(?<!machine )learning|college|timetable|teaching|faculty|campus|attendance",
        "education",
        "a sunlit library, stacked books on a wooden reading desk",
    ),
    (
        r"energy|solar|climate|renewable",
        "energy",
        "a solar array in a landscape of rolling hills at sunrise",
    ),
    (
        r"technology|tech|software|machine learning|artificial intelligence",
        "technology",
        "intricate close up of light traveling along fiber optic cables in a dark room",
    ),
    (
        r"workforce|office|hiring|employee|attrition|onboarding|salary|payroll|staff|task|project team",
        "workplace",
        "a small group of colleagues in an everyday working session at a sunlit table",
    ),
    (
        r"trekking|mountain|landscape|tourism|hiking|outdoors",
        "outdoors",
        "mist lifting from forested mountains over a lake in early morning light",
    ),
    (
        r"finance|revenue|ledger|sales|budget|income|expense",
        "finance",
        "an architectural closeup of a sunlit glass financial district with a striking teal reflection",
    ),
    (
        r".*",
        "abstract",
        "a sculptural composition of folded teal and ivory paper with sharp diagonal shadows",
    ),
]

MAX_CLOUD_IMAGES = 6
_IMAGE_VARIANTS = itertools.count()
_ART_FALLBACK = {
    "finance": (
        "a rising architectural grid of glass towers at dawn, teal reflections, warm gold sun",
        "#0b2a33",
        "#f4b860",
        "#20c9b5",
        "#e8eef0",
    ),
    "education": (
        "a calm library atrium with layered arches, books, and a shaft of morning light",
        "#18303f",
        "#e9c46a",
        "#1fa6a0",
        "#f6efe2",
    ),
    "housing": (
        "geometric rooflines and sunlit modern homes above a green horizon",
        "#203738",
        "#e6b27a",
        "#2f8f83",
        "#f4ede4",
    ),
    "health": (
        "a bright clinical glass corridor with soft circular light and teal glassware",
        "#12323c",
        "#8fd4cf",
        "#3aa6a0",
        "#f1f6f5",
    ),
    "energy": (
        "solar panels across rolling hills under a bright rising sun",
        "#102f3c",
        "#f7c873",
        "#28b9a3",
        "#eaf4ef",
    ),
    "technology": (
        "luminous fiber optic ribbons crossing a dark architectural space",
        "#0a1b35",
        "#48cae4",
        "#7b61ff",
        "#e9f7ff",
    ),
    "wedding": (
        "layered floral arches with jasmine, ivory silk and warm candlelight",
        "#213d39",
        "#efd9a7",
        "#c88a6a",
        "#fbf4e8",
    ),
    "abstract": (
        "folded teal, navy and ivory paper sculpture with crisp diagonal light",
        "#0b2a33",
        "#e6c27a",
        "#20c9b5",
        "#f2efe8",
    ),
}


class Artwork(str):
    """Image data URI carrying how the illustration was produced."""

    def __new__(cls, value, mode="native", fallback=""):
        obj = str.__new__(cls, value)
        obj.mode = mode
        obj.fallback = fallback
        return obj


def subject_for(result):
    # Classify locally. Neither uploaded row labels nor filenames go to the provider.
    if result.get("timetable"):
        return next((label, subject) for _, label, subject in SUBJECTS if label == "education")
    first = result["outline"][0]
    text = " ".join([
        first["title"], first.get("message", ""),
        *(v["field"] for v in result.get("fieldIndex", [])),
    ]).replace("_", " ")
    # Generic words such as "sales" should not overrule the actual industry.
    # A status register can describe tasks, orders or event invitations.
    for pattern, label, subject in SUBJECTS[:-1]:
        if re.search(r"\b(?:" + pattern + r")s?\b", text, re.I):
            return label, subject
    return SUBJECTS[-1][1:]


class _HttpImageError(LocalError):
    def __init__(self, message, status=0):
        super().__init__(message)
        self.status = status


def _native_generate(provider, subject, key):
    prompt = (
        "An authentic editorial photograph of " + subject
        + ". One clear subject in a believable setting, candid composition, natural daylight, "
        "real materials, accurate proportions, subtle film grain, restrained colors. "
        "Frame the subject near the center for a portrait crop. No typography, logos, "
        "charts, overlays, neon effects, illustration, CGI or cartoon styling."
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
            raise _HttpImageError(
                f"{provider.title()} image request failed ({response.status_code}, {reason}).",
                response.status_code,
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
            try:
                parts = data["candidates"][0]["content"]["parts"]
                encoded = next(
                    p["inlineData"]["data"]
                    for p in parts
                    if "inlineData" in p and not p.get("thought")
                )
            except (KeyError, IndexError, TypeError, StopIteration) as exc:
                raise LocalError(f"{provider.title()} returned no usable image.") from exc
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
    except LocalError:
        raise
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


def _design_prompt(subject, variant):
    return f"""You are the art director for a modern executive keynote presentation (deep midnight navy #000028 and luminous cyan-teal #00ebce aesthetic). Design a bold, intricate, gallery-quality 1:1 vector illustration that visually represents this workbook subject:
{subject}
Create composition variant {variant}. Make the composition unmistakably related to the subject: for business/sales/finance data use rising 3D-style architectural towers, glowing trend arcs, and layered analytical bars; for property/housing use modern residential skylines with cyan wireframe blueprint lines; for HR/workforce use connected network hubs and modular team blocks; for education use layered arches and books; for health use clinical geometry and light rings; for technology use illuminated circuit nodes. Avoid lettering, logos, watermarks, and screenshots.
Return ONLY a valid JSON object with this exact shape:
{{
  "palette": ["#000028", "#00ebce", "#007979", "#f4b860"],
  "background": {{"top": "#000028", "bottom": "#081c45"}},
  "glow": {{"x": 540, "y": 360, "r": 540, "color": "#00ebce", "strength": 65}},
  "shapes": [
    {{"kind": "circle", "cx": 500, "cy": 400, "r": 240, "fill": "#007979", "opacity": 85}},
    {{"kind": "ring", "cx": 500, "cy": 400, "r": 320, "stroke": "#00ebce", "strokeWidth": 14, "opacity": 80}},
    {{"kind": "rect", "x": 120, "y": 540, "w": 160, "h": 340, "fill": "#00ebce", "opacity": 75, "rx": 18}},
    {{"kind": "polygon", "points": [[120, 820], [430, 480], [740, 820]], "fill": "#f4b860", "opacity": 70}},
    {{"kind": "line", "points": [[100, 240], [900, 140]], "stroke": "#00ebce", "strokeWidth": 10, "opacity": 75}}
  ],
  "texture": 30
}}
Rules: all coordinates are on a 0-1000 square. Use 14-20 shapes with rich layered depth, glowing cyan/teal highlights on dark navy, strong focal point, and dynamic diagonal movement. Supported kinds: circle, ring, ellipse (cx,cy,rx,ry), rect (x,y,w,h,rx optional), polygon (points), line (points, strokeWidth), arc (cx,cy,r,start,end,strokeWidth). Use only #rrggbb colors. Keep shapes within 0-1000 where possible."""


def _parse_hex(value, default=None):
    if isinstance(value, str):
        raw = value.strip().lstrip("#")
        if len(raw) == 3:
            raw = "".join(c * 2 for c in raw)
        if re.fullmatch(r"[0-9a-fA-F]{6}", raw):
            return tuple(int(raw[i : i + 2], 16) for i in (0, 2, 4))
    return default


def _fallback_palette(subject):
    label, _ = next(
        ((label, _) for pattern, label, _ in SUBJECTS if re.search(pattern, subject, re.I)),
        ("abstract", None),
    )
    _, top, bottom, accent, paper = _ART_FALLBACK.get(label, _ART_FALLBACK["abstract"])
    return [_parse_hex(accent), _parse_hex(bottom), _parse_hex(paper), _parse_hex(top)]


def _num(value, default=0.0):
    try:
        if isinstance(value, bool):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _clamp(value, lo=0.0, hi=1000.0):
    return max(lo, min(hi, _num(value)))


def _points(shape):
    raw = shape.get("points")
    if isinstance(raw, list):
        pts = []
        for item in raw:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                pts.append((_clamp(item[0]), _clamp(item[1])))
            elif isinstance(item, dict) and "x" in item and "y" in item:
                pts.append((_clamp(item["x"]), _clamp(item["y"])))
        if len(pts) >= 2:
            return pts
    return []


def _draw_shape(draw, shape, big, palette, index):
    kind = str(shape.get("kind", "")).lower().strip()
    opacity = int(max(0, min(100, _num(shape.get("opacity", 100), 100))) * 2.55)
    fallback_color = palette[index % len(palette)]
    fill_rgb = _parse_hex(shape.get("fill"), fallback_color) if shape.get("fill") else None
    stroke_rgb = _parse_hex(shape.get("stroke"), None) if shape.get("stroke") else None
    fill = (*fill_rgb, opacity) if fill_rgb is not None else None
    stroke = (*stroke_rgb, opacity) if stroke_rgb is not None else None
    width = int(max(1, min(60, _num(shape.get("strokeWidth", 8), 8))) * big / 1000)
    scale = big / 1000.0

    def box(x, y, w, h):
        return (
            _clamp(x) * scale,
            _clamp(y) * scale,
            _clamp(x + w) * scale,
            _clamp(y + h) * scale,
        )

    def center_radius():
        cx = _clamp(shape.get("cx", shape.get("x", 500))) * scale
        cy = _clamp(shape.get("cy", shape.get("y", 500))) * scale
        r = _clamp(
            shape.get("r", max(_num(shape.get("w", 0)) / 2, _num(shape.get("h", 0)) / 2)),
            1,
            1000,
        ) * scale
        return cx, cy, r

    if kind in ("circle", "ring"):
        cx, cy, r = center_radius()
        bbox = (cx - r, cy - r, cx + r, cy + r)
        if kind == "ring" or fill is None:
            draw.ellipse(
                bbox,
                outline=stroke or fill or (*fallback_color, opacity),
                width=width,
            )
        else:
            draw.ellipse(bbox, fill=fill, outline=stroke, width=width if stroke else 0)
    elif kind == "ellipse":
        cx = _clamp(shape.get("cx", shape.get("x", 500))) * scale
        cy = _clamp(shape.get("cy", shape.get("y", 500))) * scale
        rx = _clamp(
            shape.get("rx", _num(shape.get("w", 0)) / 2), 1, 1000
        ) * scale
        ry = _clamp(
            shape.get("ry", _num(shape.get("h", 0)) / 2), 1, 1000
        ) * scale
        draw.ellipse(
            (cx - rx, cy - ry, cx + rx, cy + ry),
            fill=fill,
            outline=stroke,
            width=width if stroke else 0,
        )
    elif kind == "rect":
        x = _clamp(shape.get("x", 0))
        y = _clamp(shape.get("y", 0))
        w = _clamp(shape.get("w", 100), 1, 1000)
        h = _clamp(shape.get("h", 100), 1, 1000)
        rx = _clamp(shape.get("rx", 0), 0, 500) * scale
        bbox = box(x, y, w, h)
        if rx > 1:
            draw.rounded_rectangle(
                bbox,
                radius=rx,
                fill=fill,
                outline=stroke,
                width=width if stroke else 0,
            )
        else:
            draw.rectangle(
                bbox, fill=fill, outline=stroke, width=width if stroke else 0
            )
    elif kind == "polygon":
        pts = _points(shape)
        if len(pts) >= 3:
            mapped = [(x * scale, y * scale) for x, y in pts]
            draw.polygon(mapped, fill=fill, outline=stroke, width=1)
            if stroke and width > 1:
                draw.line(mapped + [mapped[0]], fill=stroke, width=width, joint="curve")
    elif kind == "line":
        pts = _points(shape)
        if len(pts) >= 2:
            mapped = [(x * scale, y * scale) for x, y in pts]
            draw.line(
                mapped,
                fill=stroke or fill or (*fallback_color, opacity),
                width=width,
                joint="curve",
            )
    elif kind == "arc":
        cx = _clamp(shape.get("cx", 500)) * scale
        cy = _clamp(shape.get("cy", 500)) * scale
        r = _clamp(shape.get("r", 240), 1, 1000) * scale
        start = _num(shape.get("start", 0))
        end = _num(shape.get("end", 180))
        draw.arc(
            (cx - r, cy - r, cx + r, cy + r),
            start=start,
            end=end,
            fill=stroke or fill or (*fallback_color, opacity),
            width=width,
        )


def _auto_shapes(palette, variant):
    seed = int.from_bytes(
        hashlib.sha256(f"auto|{variant}|{palette}".encode()).digest()[:8], "big"
    )
    rng = np.random.default_rng(seed)
    shapes = []
    for i in range(9):
        cx, cy = rng.integers(160, 840, 2)
        r = int(rng.integers(90, 300))
        color = "#%02x%02x%02x" % palette[i % len(palette)]
        if i % 3 == 0:
            shapes.append(
                dict(kind="circle", cx=int(cx), cy=int(cy), r=r, fill=color, opacity=72)
            )
        elif i % 3 == 1:
            shapes.append(
                dict(
                    kind="ring",
                    cx=int(cx),
                    cy=int(cy),
                    r=r,
                    stroke=color,
                    strokeWidth=int(rng.integers(8, 28)),
                    opacity=70,
                )
            )
        else:
            shapes.append(
                dict(
                    kind="rect",
                    x=int(rng.integers(40, 560)),
                    y=int(rng.integers(120, 720)),
                    w=int(rng.integers(220, 480)),
                    h=int(rng.integers(90, 280)),
                    rx=int(rng.integers(10, 80)),
                    fill=color,
                    opacity=55,
                )
            )
    return shapes


def _subject_label(subject):
    label, _ = next(
        ((label, _) for pattern, label, _ in SUBJECTS if re.search(pattern, subject, re.I)),
        ("abstract", None),
    )
    return label


def _draw_motif(draw, label, palette, width):
    # Add a subtle category-specific motif so fallback art relates to the deck topic.
    accent = (*palette[min(1, len(palette)-1)], 90)
    soft = (*palette[0], 70)
    light = (*palette[min(2, len(palette)-1)], 110)
    if label in ("finance", "housing", "energy", "technology"):
        # Rising bars / skyline silhouette.
        base = int(width * 0.78)
        xs = np.linspace(width * 0.12, width * 0.88, 9)
        heights = [0.18, 0.32, 0.24, 0.46, 0.36, 0.56, 0.42, 0.62, 0.3]
        for i, (x, h) in enumerate(zip(xs, heights)):
            bw = width * 0.055
            top = base - width * h
            color = (*palette[i % len(palette)], 65 + (i % 3) * 20)
            draw.rounded_rectangle((x, top, x + bw, base), radius=10, fill=color)
        # trend line
        pts = [(x + width*0.027, base - width*h - width*0.03) for x,h in zip(xs, heights)]
        draw.line(pts, fill=light, width=10, joint="curve")
        for p in pts[::2]:
            r = width*0.012
            draw.ellipse((p[0]-r,p[1]-r,p[0]+r,p[1]+r), fill=light)
    elif label == "education":
        # Open book + columns.
        cx, cy = width*0.5, width*0.62
        draw.polygon([(cx, cy-width*0.12), (cx-width*0.28, cy-width*0.02), (cx-width*0.28, cy+width*0.18), (cx, cy+width*0.08)], fill=(*palette[0],55))
        draw.polygon([(cx, cy-width*0.12), (cx+width*0.28, cy-width*0.02), (cx+width*0.28, cy+width*0.18), (cx, cy+width*0.08)], fill=(*palette[1],75))
        for i in range(4):
            y = cy - width*0.02 + i*width*0.035
            draw.line((cx-width*0.24, y, cx-width*0.05, y+width*0.02), fill=light, width=4)
            draw.line((cx+width*0.05, y+width*0.02, cx+width*0.24, y), fill=light, width=4)
    elif label == "health":
        cx, cy, r = width*0.72, width*0.36, width*0.13
        draw.ellipse((cx-r,cy-r,cx+r,cy+r), outline=light, width=10)
        draw.line((cx-r*1.4,cy, cx+r*1.4,cy), fill=light, width=10)
        draw.line((cx,cy-r*1.4, cx,cy+r*1.4), fill=light, width=10)
    elif label == "wedding":
        cx, cy = width*0.5, width*0.45
        for ang in range(0,360,45):
            a=math.radians(ang)
            x,y=cx+math.cos(a)*width*0.14, cy+math.sin(a)*width*0.14
            draw.ellipse((x-width*0.07,y-width*0.04,x+width*0.07,y+width*0.04), fill=(*palette[min(2,len(palette)-1)],55))
        draw.ellipse((cx-width*0.06,cy-width*0.06,cx+width*0.06,cy+width*0.06), fill=light)
    # subtle grid for all
    step = int(width * 0.125)
    grid_color = (*palette[-1], 18)
    for x in range(0, width+1, step):
        draw.line((x, 0, x, width), fill=grid_color, width=1)
    for y in range(0, width+1, step):
        draw.line((0, y, width, y), fill=grid_color, width=1)


def _render_scene(scene, subject, variant):
    if not isinstance(scene, dict):
        scene = {}
    palette = [
        parsed
        for item in (scene.get("palette") or [])
        if (parsed := _parse_hex(item)) is not None
    ][:6]
    if len(palette) < 2:
        palette = _fallback_palette(subject)
    background = scene.get("background") if isinstance(scene.get("background"), dict) else {}
    top = _parse_hex(
        background.get("top"),
        _parse_hex("#%02x%02x%02x" % palette[-1]),
    )
    bottom = _parse_hex(
        background.get("bottom"),
        _parse_hex("#%02x%02x%02x" % palette[0]),
    )
    width = 1024
    arr = np.zeros((width, width, 3), dtype=np.float32)
    ramp = np.linspace(0, 1, width, dtype=np.float32)[:, None, None]
    arr[:] = np.array(top, dtype=np.float32) * (1 - ramp) + np.array(
        bottom, dtype=np.float32
    ) * ramp

    # Soft radial glow gives depth before the vector shapes.
    yy, xx = np.mgrid[0:width, 0:width].astype(np.float32) / (width - 1)
    glow = scene.get("glow") if isinstance(scene.get("glow"), dict) else {}
    gx = float(_clamp(glow.get("x", 500)) / 1000.0)
    gy = float(_clamp(glow.get("y", 320)) / 1000.0)
    gr = max(0.05, float(_clamp(glow.get("r", 470), 40, 1200) / 1000.0))
    gcolor = _parse_hex(glow.get("color"), palette[1]) or palette[1]
    strength = max(0.0, min(0.9, _num(glow.get("strength", 45), 45) / 100.0))
    radial = np.exp(-(((xx - gx) ** 2 + (yy - gy) ** 2) / (2 * gr * gr)))[..., None]
    arr = arr * (1 - strength * radial) + np.array(
        gcolor, dtype=np.float32
    ) * (strength * radial)

    base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    big = width * 2
    overlay = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    raw_shapes = scene.get("shapes") if isinstance(scene.get("shapes"), list) else []
    shapes = [s for s in raw_shapes[:28] if isinstance(s, dict)]
    if not any(str(s.get("kind", "")).lower().strip() in {
        "circle", "ring", "ellipse", "rect", "polygon", "line", "arc"
    } for s in shapes):
        shapes = _auto_shapes(palette, variant)

    for index, shape in enumerate(shapes):
        opacity = int(max(0, min(100, _num(shape.get("opacity", 100), 100))) * 2.55)
        blur = max(0.0, min(40.0, _num(shape.get("blur", 0), 0))) * big / 1000.0
        if opacity < 254 or blur > 0.5:
            layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
            _draw_shape(ImageDraw.Draw(layer), shape, big, palette, index)
            if blur > 0.5:
                layer = layer.filter(ImageFilter.GaussianBlur(blur))
            overlay = Image.alpha_composite(overlay, layer)
        else:
            _draw_shape(ImageDraw.Draw(overlay), shape, big, palette, index)

    # Category motif makes fallback illustrations relate to the deck topic.
    motif = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    _draw_motif(ImageDraw.Draw(motif), _subject_label(subject), palette, big)
    if variant % 2:
        overlay = overlay.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    overlay = Image.alpha_composite(motif, overlay)
    overlay = overlay.resize((width, width), Image.Resampling.LANCZOS)
    picture = Image.alpha_composite(base.convert("RGBA"), overlay).convert("RGB")

    # Fine paper grain and a restrained vignette keep the illustration tactile.
    pixels = np.asarray(picture, dtype=np.float32).copy()
    seed = int.from_bytes(
        hashlib.sha256(f"{subject}|{variant}".encode()).digest()[:8], "big"
    )
    rng = np.random.default_rng(seed)
    grain = rng.normal(0, 4.2, size=(width, width, 1)).astype(np.float32)
    dx = (xx - 0.5) / 0.5
    dy = (yy - 0.5) / 0.5
    radius = np.sqrt(dx * dx + dy * dy) / math.sqrt(2)
    vignette = 1.0 - 0.24 * np.clip(radius, 0, 1) ** 1.7
    pixels = np.clip(pixels + grain, 0, 255) * vignette[..., None]
    picture = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), "RGB")
    out = io.BytesIO()
    picture.save(out, format="JPEG", quality=90)
    normalized = image_data(out.getvalue())
    with Image.open(io.BytesIO(out.getvalue())) as check:
        if max(ImageStat.Stat(check).stddev) < 3:
            raise LocalError("Gemini design returned a blank illustration.")
    return normalized


def _design_artwork(provider, subject, native_reason):
    from . import cloud

    variant = next(_IMAGE_VARIANTS)
    prompt = _design_prompt(subject, variant)
    label = provider.title()
    try:
        scene = cloud.request(provider, prompt, None)
    except LocalError as exc:
        raise LocalError(
            f"{native_reason} {label}-designed fallback failed: {exc}"
        ) from exc
    try:
        image = _render_scene(scene, subject, variant)
    except LocalError:
        raise
    except Exception as exc:
        raise LocalError(f"{label}-designed fallback returned no usable image.") from exc
    return Artwork(image, "designed", native_reason)


def generate(provider, subject, *, vector_fallback=False):
    if provider not in ("gemini", "nvidia"):
        raise LocalError("Unknown image provider.")
    key = (os.getenv(provider.upper() + "_API_KEY") or "").strip()
    if not key:
        raise LocalError(f"{provider.title()} image generation needs an API key.")
    try:
        return Artwork(_native_generate(provider, subject, key), "native")
    except _HttpImageError as exc:
        if not vector_fallback or exc.status in (401, 403):
            raise
        return _design_artwork(provider, subject, str(exc))
    except LocalError as exc:
        if not vector_fallback:
            raise
        message = str(exc).lower()
        if "key" in message and ("rejected" in message or "missing" in message):
            raise
        return _design_artwork(provider, subject, str(exc))


def illustrate(result, provider):
    from pathlib import Path

    slides = result["outline"]
    cover = next((s for s in slides if s["type"] == "opening"), None)
    if not cover:
        return
    assets = result["corpus"]["assets"]
    identifier = "illustration-cover"
    label, subject = subject_for(result)
    library = {
        "education": ["campus", "computing", "education", "team"],
        "wedding": ["wedding", "flower", "fireworks"],
        "botanical": ["flower"],
        "housing": ["homes", "interior", "facade"],
        "finance": ["finance", "office", "team"],
        "technology": ["technology", "computing", "team"],
        "health": ["health"],
        "energy": ["solar", "field", "sky"],
        "workplace": ["office", "team", "computing"],
        "outdoors": ["sky", "field"],
        "abstract": [],
    }
    selection = library[label]
    folder = Path(__file__).resolve().parents[1] / "art"
    # Keep the two bookends related even when the writing provider is offline.
    # The local business illustration is the unbranded building from the supplied
    # reference. Source pictures and explicit image-provider choices take priority.
    meeting = result.get("provider") == "gemini" and provider in ("local", "reuse")
    if meeting and (
        (provider == "local" and label == "finance")
        or (provider == "reuse" and "illustration-leadership" in assets)
    ):
        identifier = "illustration-leadership"
        selection = ["leadership", *selection[1:]]

    def attach(slide, asset):
        slide["asset"] = asset
        if slide.get("baseline") is not None:
            slide["baseline"]["asset"] = asset

    cloud = provider in ("gemini", "nvidia")
    generated = 0
    native_generated = 0
    designed = 0
    fallback_reasons = []

    if not selection:
        # Keep an actual image in the project even without a topic match.
        # Abstract ink photography can be replaced with the selected template's art.
        identifier = "illustration-template"
        selection = ["art"]
        cloud = False

    def next_hint(preferred=None):
        options = ([preferred] if preferred in selection else []) + selection[1:]
        return next((h for h in options if "illustration-" + h not in used
                     and (folder / (h + ".jpg")).is_file()), None)

    failed = False

    def add_generated(text, key):
        nonlocal generated, native_generated, designed, failed
        if not cloud or failed or generated >= MAX_CLOUD_IMAGES or key in assets:
            return False
        try:
            picture = generate(provider, text)
        except LocalError as exc:
            failed = True
            result["imageIssue"] = str(exc)
            return False
        mode = getattr(picture, "mode", "native")
        if str(picture) in assets.values():
            failed = True
            result["imageIssue"] = (
                "The provider repeated an image. Bundled photographs fill the remaining layouts."
            )
            return False
        assets[key] = str(picture)
        generated += 1
        if mode == "designed":
            designed += 1
            reason = getattr(picture, "fallback", "")
            if reason and reason not in fallback_reasons:
                fallback_reasons.append(reason)
        else:
            native_generated += 1
        return True

    if not cover.get("asset"):
        uploaded = next((u for u in result["corpus"].get("units", [])
                         if u.get("asset") in assets and u.get("location") == "Original"), None)
        if uploaded:
            attach(cover, uploaded["asset"])
    if not cover.get("asset"):
        if cloud:
            add_generated(subject, identifier)
        if identifier not in assets:
            cover["libraryCover"] = identifier
            assets[identifier] = image_data(
                (folder / (selection[0] + ".jpg")).read_bytes()
            )
        if provider == "reuse" and identifier in ("illustration-template", "illustration-cover"):
            # Don't lose the distinction between provider and library photos.
            if identifier == "illustration-template" or assets[identifier] == image_data(
                (folder / (selection[0] + ".jpg")).read_bytes()
            ):
                cover["libraryCover"] = identifier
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
        if len(used - {None}) >= (4 if result.get("timetable") else 3):
            continue
        hint = None
        if slide["type"] == "closing" and len(slides) > 2:
            hint = next_hint(selection[2] if len(selection) > 2 else None)
        elif slide["type"] == "essay" and slide.get("pictureHint"):
            hint = next_hint(slide["pictureHint"])
        elif (
            slide["type"] == "essay"
            and i == 1
            and len(slides) > 3
            and len(slide["bullets"]) <= 3
        ):
            hint = next_hint(selection[3] if len(selection) > 3 else None)
        elif slide["type"] == "essay" and result.get("timetable"):
            hint = next_hint()
        if not hint:
            continue
        key = "illustration-" + hint
        if key in used:
            continue
        file = folder / (hint + ".jpg")
        if not file.is_file():
            continue
        # A provider gets preset descriptions only. Stop requesting on failure.
        if cloud and not failed and generated < MAX_CLOUD_IMAGES and key not in assets:
            subjects = {
                "computing": "a daylit computer lab with occupied workstations",
                "education": "a close view of textbooks in a university library",
                "team": "colleagues reviewing printed reports together at a worktable",
                "office": "a daylight filled office with a quiet meeting room",
                "flower": "a wedding bouquet of jasmine and roses",
                "fireworks": "guests holding sparklers at an evening wedding celebration",
                "field": "rolling green hills and farmland at sunrise",
                "sky": "a mountain lake in early morning mist",
                "interior": "a residential interior with warm timber and tall windows",
                "facade": "a contemporary residential building seen from the street",
            }
            add_generated(subjects.get(hint, subject), key)
        if key not in assets:
            assets[key] = image_data(file.read_bytes())
        attach(slide, key)
        if slide["type"] == "essay":
            slide["type"] = "image"
        used.add(key)
    if designed:
        reason = fallback_reasons[0] if fallback_reasons else "native image model unavailable"
        label = "NVIDIA" if provider == "nvidia" else "Gemini"
        notice = (
            f"Native {label} image model unavailable ({reason.rstrip('.')}). "
            f"Used {designed} {label}-designed vector illustration"
            + ("s" if designed != 1 else "")
            + " instead."
        )
        result["artworkNotice"] = notice
    if provider != "reuse":
        count = len({assets[v["asset"]] for v in slides if v.get("asset") in assets})
        if count:
            result["artwork"] = (
                f"{count} distinct image" + ("s" if count != 1 else "") + "."
            )
            if native_generated:
                label = "NVIDIA" if provider == "nvidia" else "Gemini"
                result["artwork"] += f" {label} generated {native_generated} native image" + ("s" if native_generated != 1 else "") + "."
            if designed:
                label = "NVIDIA" if provider == "nvidia" else "Gemini"
                result["artwork"] += (
                    f" {label} designed {designed} vector illustration"
                    + ("s" if designed != 1 else "")
                    + "."
                )
            if count > native_generated + designed:
                result["artwork"] += " Includes local or source images."
