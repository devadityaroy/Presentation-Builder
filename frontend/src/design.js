import themes from "./themes.json" with { type: "json" };

export const leadership = {
  name: "Leadership Meet",
  category: "Business",
  adaptive: true,
  edition: 0,
  layout: "meeting",
  title: "Leadership Meet",
  font: "sans",
  paper: "#000028",
  text: "#ffffff",
  accent: "#00ebce",
  palette: ["#00ebce", "#00bedc", "#009999", "#ec6602"],
  reason:
    "Matching opening and closing slides, compact tables and side-by-side findings.",
};

export function artworkMode(engine, images) {
  if (images !== "auto") return images;
  return ["nvidia", "gemini"].includes(engine) ? engine : "local";
}

// Compose a direction from the contents. The gallery is only for manual overrides.
function color(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  return (
    "#" +
    [0, 8, 4]
      .map((n) => {
        const k = (n + h / 30) % 12;
        return Math.round(
          255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))),
        )
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}
export function compose(slides, edition = 0) {
  const plots = slides.filter((s) => s.chart).map((s) => s.chart);
  const points = plots.flatMap((c) => c.points);
  const words = slides.reduce(
    (n, v) => n + v.message.length + v.bullets.join(" ").length,
    0,
  );
  const signed = points.some((v) => v.value < 0);
  const visual = slides.filter((v) => v.asset).length;
  const time = slides.some(
    (v) => v.trace || v.type === "timeline" || v.plot === "flow",
  );
  const dense =
    points.length > slides.length * 4 || words > slides.length * 180;
  const sequences = slides.some((s) =>
    ["process", "relationships", "comparison"].includes(s.type),
  );
  const magnitude = points.reduce(
    (n, p) => n + Math.log10(1 + Math.abs(p.value)),
    0,
  );
  const profile = time
    ? ["Chronology", 163, "horizon", "split", "stripe"]
    : visual
      ? ["Portfolio", 18, "photo", "arch", "split"]
      : signed
        ? ["Variance", 225, "stripe", "horizon", "orbit"]
        : dense
          ? ["Research", 205, "split", "stripe", "poster"]
          : plots.length
            ? ["Comparison", 245, "orbit", "split", "horizon"]
            : sequences
              ? ["Sequence", 32, "poster", "stripe", "split"]
              : ["Editorial", 345, "arch", "photo", "poster"];
  const [name, base, ...layouts] = profile;
  // Vary the rhythm on subsequent generations of the same material. Each
  // saved project stores its direction so opening it never re-rolls the design.
  const spread = points.length
    ? magnitude / points.length
    : words / (slides.length * 60);
  const hue =
    (base + Math.round(spread * 4) + Math.round(edition * 137.508)) % 360;
  const title = slides[0].title.length;
  const layout = layouts[edition % layouts.length];
  const accent = color(hue, 0.71, hue >= 45 && hue <= 180 ? 0.28 : 0.43);
  return {
    name: name + " · " + String(edition + 1).padStart(2, "0"),
    category: "Adaptive",
    adaptive: true,
    edition,
    layout,
    hue,
    rhythm: Math.round(4 + Math.min(12, spread * 1.7 + plots.length)),
    text: color(hue, 0.43, 0.105),
    paper: color(hue, 0.2, 0.958),
    accent,
    font:
      ((title < 49 && !dense && !signed && !plots.length) || time) !==
      (edition % 3 === 1)
        ? "serif"
        : "sans",
    palette: [
      accent,
      color((hue + 48) % 360, 0.6, 0.44),
      color((hue + 160) % 360, 0.53, 0.51),
    ],
    reason: time
      ? "Time and changes in value guide the composition."
      : visual
        ? "Source images anchor the composition."
        : plots.length
          ? "Chart density, label length and value ranges guide the layout."
          : "The layout follows the length of the text and the relationships between ideas.",
  };
}
export function pickTemplate(result, brief = "") {
  const slides = result.outline || [];
  const text = [
    brief,
    slides[0]?.title || "",
    ...(result.fieldIndex || []).slice(0, 40).map((f) => f.field || ""),
  ]
    .join(" ")
    .toLowerCase();

  if (/\b(?:leadership meet|siemens)\b/i.test(brief)) {
    return leadership;
  }
  const explicit = themes.find((t) =>
    new RegExp(`\\b${t.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
      brief,
    ),
  );
  if (explicit) return { ...explicit, adaptive: true, edition: 0 };

  const pools = [
    [
      /\b(?:facility|asset|energy|kwh|condition|maintenance|operations|infrastructure|engineering|manufacturing|plant)\b/,
      ["Blueprint", "Contour", "Vector", "Nordic", "Monograph"],
    ],
    [
      /\b(?:finance|revenue|sales|profit|budget|ledger|cost|inr|usd|price|margin|cogs|discount)\b/,
      ["Ledger", "Column", "Foundry", "Relay Black", "Summit"],
    ],
    [
      /\b(?:housing|property|properties|real estate|bedroom|mortgage|apartment|villa)\b/,
      ["Forma", "Canopy", "Summit", "Habitat", "Column"],
    ],
    [
      /\b(?:hr|employee|attrition|salary|workforce|department|team|hiring|talent)\b/,
      ["Tide", "Atlas", "Pulse", "Meridian", "Nordic"],
    ],
    [
      /\b(?:tech|software|ai|machine learning|cloud|cyber|network|system)\b/,
      ["Vector", "Signal", "Cosmos", "Circuit", "Blueprint"],
    ],
    [
      /\b(?:education|school|college|student|faculty|timetable|campus|course|learning)\b/,
      ["Chapter", "Habitat", "Atlas", "Workshop", "Monograph"],
    ],
    [
      /\b(?:health|medical|clinical|hospital|patient|pharma)\b/,
      ["Isotope", "Tide", "Nordic", "Fern", "Contour"],
    ],
    [
      /\b(?:wedding|marriage|invitation|festival|event|party)\b/,
      ["Spark", "Ritual", "Jubilee", "Midnight"],
    ],
  ];

  // Use subject-specific fields first. A single "cost" or "sales" field
  // should not turn a hospital or facilities report into a finance deck.
  const [operations, finance, ...domains] = pools;
  const matched = [...domains, operations, finance].find(([re]) => re.test(text.replaceAll("_"," ")))?.[1];
  if (!matched) return firstDirection(slides);
  const candidates = matched
    .map((name) => themes.find((t) => t.name === name))
    .filter(Boolean);

  let id = 0;
  for (const v of slides)
    for (const ch of (v.title || "") + " " + (v.message || ""))
      id = (Math.imul(id, 31) + ch.charCodeAt(0)) | 0;
  const key = "autodeck.template." + id;
  let edition = 0;
  try {
    edition = Number(localStorage.getItem(key)) || 0;
    localStorage.setItem(key, String(edition + 1));
  } catch {}
  const picked = candidates[edition % candidates.length] || themes[0];
  return {
    ...picked,
    name: "Adaptive · " + picked.name,
    adaptive: true,
    edition,
    reason: `Matched ${picked.name} (${picked.category} · ${picked.layout}) to your workbook and brief.`,
  };
}

export function firstDirection(slides, minimum = 0) {
  let id = 0;
  // Store a small counter per source signature. Never store the input text here.
  for (const v of slides)
    for (const ch of v.title + " " + v.message)
      id = (Math.imul(id, 31) + ch.charCodeAt(0)) | 0;
  const key = "autodeck.edition." + id;
  let edition = minimum;
  try {
    edition = Math.max(minimum, Number(localStorage.getItem(key)) || 0);
    localStorage.setItem(key, String(edition + 1));
  } catch {}
  return compose(slides, edition);
}
export function placement(t, v) {
  const layout = t.layout || "horizon";
  const points = v.chart?.points || [];
  const short =
    points.length > 0 &&
    points.length <= 8 &&
    points.every((p) => p.label.length <= 7);
  let plot = v.plot || "bar";
  if (v.type === "chart" && !v.plotOverride && t.adaptive && plot !== "flow") {
    const hasNegative = points.some((p) => p.value < 0);
    const labels = points.map((p) => p.label);
    const period =
      short &&
      labels.every((k) =>
        /^(?:Q[1-4]|20\d{2}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/i.test(
          k,
        ),
      );
    const distribution = labels.some((k) => k.includes(" – <"));
    if ((period || (hasNegative && short)) && !distribution) plot = "flow";
    else if (distribution || points.length > 7) plot = "bar";
    else if (points.length === 2 && points.every((p) => p.value > 0))
      plot = "dot";
  }
  if (v.type === "chart" && !v.plotOverride && !t.adaptive) {
    if (["poster", "horizon", "grid"].includes(layout) && short) plot = "flow";
    else if (["orbit", "arch", "frame"].includes(layout)) plot = "dot";
    else if (plot !== "flow") plot = "bar";
  }
  // The meeting export supports bar, column/flow, line, pie, donut, and dot charts.
  if (layout === "meeting" && !v.plotOverride && plot === "dot") plot = "bar";
  // Negative values and a single slice cannot represent a composition.
  if (["pie","donut"].includes(plot) && (points.length < 2 || points.some(p=>p.value<=0))) plot = "bar";
  const compact =
    points.length > 8 ||
    points.some((p) => p.label.length > 15) ||
    v.message.length > 135;
  const full =
    plot === "flow" &&
    !v.bullets?.length &&
    v.title.length < 65 &&
    v.message.length < 110 &&
    ["horizon", "poster", "grid"].includes(layout);
  const reverse =
    ["split", "arch", "stripe", "frame"].includes(layout) !== (plot === "dot");
  const side = v.side || (full ? "wide" : plot === "line" || plot === "flow" ? "right" : reverse ? "left" : "right");
  return { layout, plot, side, compact };
}

function light(hex) {
  const c = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function ratio(a, b) {
  const x = light(a),
    y = light(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const legible = (fg, bg, min = 4.5) =>
  ratio(fg, bg) >= min
    ? fg
    : ratio("#ffffff", bg) > ratio("#000000", bg)
      ? "#ffffff"
      : "#000000";
export function paints(t, v) {
  const type = v.type,
    cover = type === "opening",
    end = type === "closing",
    layout = t.layout;
  if (t.layout === "meeting") {
    const paper = v.paper || t.paper;
    return {
      paper,
      ink: legible(t.text, paper),
      accent: legible(v.accent || t.accent, paper, 3),
    };
  }
  if (t.name === "Leadership" && t.adaptive && !v.paper)
    return { paper: t.text, ink: t.paper, accent: v.accent || "#00ebc5" };
  const inverse =
    (cover && !["grid", "frame", "arch"].includes(layout)) ||
    (t.adaptive &&
      type === "statistic" &&
      v.emphasis?.length >= 8 &&
      !v.bullets.length);
  const paper =
      v.paper ||
      (inverse ? t.text : end && layout !== "frame" ? t.accent : t.paper),
    ink = legible(inverse || end ? t.paper : t.text, paper),
    accent = legible(
      v.accent || t.accent,
      paper,
      type === "statistic" ? 4.5 : 3,
    );
  return { paper, ink, accent };
}

export function heatColor(value, max) {
  return ["#f0f8fd", "#cceeea", "#98e5da", "#5ddacb", "#22c5b7"][
    Math.min(4, Math.round((4 * value) / max))
  ];
}
