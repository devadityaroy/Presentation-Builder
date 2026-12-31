// Pure helpers behind the Studio power features. Kept DOM-free so the same
// functions run in the app, in Node verification and in the presenter.

export const SPEECH_WPM = 130;
export const LIBRARY_PREFS_KEY = "autodeck.library.prefs";

export function countWords(text) {
  const value = String(text ?? "").trim();
  return value ? value.split(/\s+/).length : 0;
}

export function slideTextForTiming(v = {}) {
  const spoken = String(v.notes ?? "").trim();
  if (spoken)
    return [
      spoken,
    ].join(" ");
  return [v.title, v.message, ...(v.bullets || [])].filter(Boolean).join(" ");
}

export function slideWords(v = {}) {
  return countWords(slideTextForTiming(v));
}

export function slideSeconds(v = {}) {
  const raw = 5 + (slideWords(v) / SPEECH_WPM) * 60;
  return Math.max(10, Math.round(raw / 5) * 5);
}

export function deckSeconds(slides = []) {
  return slides.reduce((total, v) => total + slideSeconds(v), 0);
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

export function estimateLabel(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return total >= 60 ? "~" + formatClock(total) : "~" + total + "s";
}

export function readLibraryPrefs(storage) {
  try {
    const raw = storage?.getItem(LIBRARY_PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.map(String)
        : [],
      sort: ["recent", "name", "slides"].includes(parsed.sort)
        ? parsed.sort
        : "recent",
    };
  } catch {
    return { favorites: [], sort: "recent" };
  }
}

export function writeLibraryPrefs(storage, prefs) {
  try {
    storage?.setItem(
      LIBRARY_PREFS_KEY,
      JSON.stringify({
        favorites: [...new Set((prefs.favorites || []).map(String))],
        sort: prefs.sort || "recent",
      }),
    );
  } catch {}
}

export function sortDecks(decks = [], sort = "recent", favorites = []) {
  const pinned = new Set((favorites || []).map(String));
  const time = (deck) => {
    const t = Date.parse(deck.updated || "");
    return Number.isFinite(t) ? t : 0;
  };
  return [...decks].sort((a, b) => {
    const star =
      Number(pinned.has(String(b.id))) - Number(pinned.has(String(a.id)));
    if (star) return star;
    if (sort === "name")
      return String(a.title || "").localeCompare(
        String(b.title || ""),
        undefined,
        { numeric: true, sensitivity: "base" },
      );
    if (sort === "slides")
      return (
        (Number(b.count) || 0) - (Number(a.count) || 0) ||
        String(a.title || "").localeCompare(String(b.title || ""))
      );
    return time(b) - time(a);
  });
}

export function deckBackupName(title, all = false, now = new Date()) {
  const stem = all
    ? "AutoDeck-all-decks"
    : "AutoDeck-" +
      (String(title || "deck")
        .trim()
        .replace(/[^\w.-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "deck");
  const stamp = now.toISOString().slice(0, 10);
  return stem + "-" + stamp + ".autodeck.json";
}

export function backupBundle(projects, now = new Date()) {
  return {
    format: "autodeck-backup",
    version: 1,
    exportedAt: now.toISOString(),
    projects,
  };
}

export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || ""));
  } catch {
    throw Error("That file is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object")
    throw Error("That file is not an AutoDeck backup.");
  const raw = Array.isArray(parsed.projects)
    ? parsed.projects
    : Array.isArray(parsed.slides)
      ? [parsed]
      : null;
  if (!raw || !raw.length)
    throw Error("That backup does not contain any decks.");
  if (raw.length > 250) throw Error("That backup has too many decks.");
  return raw.map((p) => {
    if (!p || typeof p !== "object")
      throw Error("A deck in this backup is incomplete.");
    if (!Array.isArray(p.slides) || !p.settings || typeof p.settings !== "object")
      throw Error("A deck is missing its slides or settings.");
    if (p.slides.length > 2000)
      throw Error("A deck in this backup is too large.");
    const data = Array.isArray(p.data) ? p.data : [];
    for (const d of data) {
      if (
        !d ||
        !Array.isArray(d.cols) ||
        !Array.isArray(d.rows) ||
        d.rows.some(
          (row) => !Array.isArray(row) || row.length !== d.cols.length,
        )
      )
        throw Error("A spreadsheet inside this backup is malformed.");
    }
    return {
      title: String(p.title || "Restored deck").slice(0, 140),
      settings: p.settings,
      slides: p.slides,
      data,
      theme: p.theme && typeof p.theme === "object" ? p.theme : {},
      files: Array.isArray(p.files) ? p.files : [],
    };
  });
}

const escapeRegExp = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function findRegExp(query, matchCase, global = false) {
  return new RegExp(
    escapeRegExp(query),
    (global ? "g" : "") + (matchCase ? "" : "i"),
  );
}

function slideMatches(v, re) {
  let count = 0;
  const flags = re.flags.replace("g", "") + "g";
  const one = new RegExp(re.source, flags);
  for (const key of ["title", "message", "section", "emphasis", "notes"]) {
    if (typeof v?.[key] === "string")
      count += (v[key].match(one) || []).length;
  }
  for (const bullet of v?.bullets || []) {
    if (typeof bullet === "string")
      count += (bullet.match(one) || []).length;
  }
  return count;
}

export function countMatches(slides = [], query = "", matchCase = false) {
  if (!String(query).trim())
    return { total: 0, slides: 0, locked: 0, perSlide: [] };
  const re = findRegExp(query, matchCase, true);
  const perSlide = slides.map((v) => slideMatches(v, re));
  return {
    total: perSlide.reduce((a, b) => a + b, 0),
    slides: perSlide.filter(Boolean).length,
    locked: slides.reduce(
      (n, v, idx) => n + (v.locked ? perSlide[idx] : 0),
      0,
    ),
    perSlide,
  };
}

export function replaceInSlides(
  slides = [],
  query = "",
  replacement = "",
  { matchCase = false } = {},
) {
  if (!String(query).trim())
    return {
      slides,
      total: 0,
      replaced: 0,
      changedSlides: 0,
      lockedMatches: 0,
    };
  const re = findRegExp(query, matchCase, true);
  const text = String(replacement ?? "");
  let total = 0,
    replaced = 0,
    changedSlides = 0,
    lockedMatches = 0;
  const next = slides.map((v) => {
    const found = slideMatches(v, re);
    if (!found) return v;
    total += found;
    if (v.locked) {
      lockedMatches += found;
      return v;
    }
    const sub = (value) =>
      typeof value === "string" ? value.replace(re, () => text) : value;
    replaced += found;
    changedSlides++;
    return {
      ...v,
      title: sub(v.title),
      message: sub(v.message),
      section: sub(v.section),
      emphasis: sub(v.emphasis),
      notes: sub(v.notes),
      bullets: Array.isArray(v.bullets) ? v.bullets.map(sub) : v.bullets,
    };
  });
  return { slides: next, total, replaced, changedSlides, lockedMatches };
}

export const QUICK_SLIDES = [
  { key: "blank", label: "Blank idea", hint: "Headline and key message" },
  { key: "bullets", label: "Bullet points", hint: "Three supporting points" },
  { key: "comparison", label: "Comparison", hint: "Two options side by side" },
  { key: "timeline", label: "Timeline", hint: "Three milestones in sequence" },
  { key: "statistic", label: "Big number", hint: "One number with context" },
  { key: "statement", label: "Statement", hint: "A single decisive line" },
];

export function normaliseSlide(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const out = { ...v };
  out.title = out.title == null ? "" : String(out.title);
  out.message = out.message == null ? "" : String(out.message);
  out.bullets = Array.isArray(out.bullets) ? out.bullets : [];
  out.notes = out.notes == null ? "" : String(out.notes);
  out.y = Array.isArray(out.y) ? out.y : [];
  out.animation =
    out.animation && typeof out.animation === "object" && !Array.isArray(out.animation)
      ? out.animation
      : {};
  out.refs = Array.isArray(out.refs) ? out.refs : [];
  out.evidence = Array.isArray(out.evidence) ? out.evidence : [];
  if (out.editorial) {
    if (!Number.isFinite(out.d)) out.d = -1;
    if (!Number.isFinite(out.x)) out.x = 0;
    if (!Array.isArray(out.kpis)) out.kpis = [];
    if (!Array.isArray(out.matrix) && out.matrix != null) out.matrix = undefined;
  }
  return out;
}

export function normaliseProject(p) {
  if (!p || typeof p !== "object") return p;
  if (Array.isArray(p.slides)) p.slides = p.slides.map(normaliseSlide);
  if (p.settings && Array.isArray(p.settings.outline))
    p.settings.outline = p.settings.outline.map(normaliseSlide);
  return p;
}

export function quickSlide(kind = "blank", origin = "new") {
  const base = {
    editorial: true,
    origin,
    type: "essay",
    title: "New idea",
    message: "Add the key message for this slide.",
    bullets: [],
    notes: "",
    section: "",
    role: "body",
    purpose: "",
    bridge: "",
    d: -1,
    x: 0,
    y: [],
    animation: {},
    refs: [],
    evidence: [],
    kpis: [],
    chart: null,
    asset: null,
    emphasis: "",
    alternate: false,
    motion: "guided",
  };
  if (kind === "bullets")
    return {
      ...base,
      bullets: [
        "First supporting point",
        "Second supporting point",
        "Third supporting point",
      ],
    };
  if (kind === "comparison")
    return {
      ...base,
      type: "comparison",
      title: "Option A vs Option B",
      message: "Compare the two alternatives on the criteria that matter.",
      bullets: [
        "Option A — first consideration",
        "Option B — second consideration",
      ],
    };
  if (kind === "timeline")
    return {
      ...base,
      type: "timeline",
      title: "How we get there",
      message: "Three milestones from today to the target outcome.",
      bullets: [
        "Now — starting point",
        "Next — key milestone",
        "Then — target outcome",
      ],
    };
  if (kind === "statistic")
    return {
      ...base,
      type: "statistic",
      title: "The number that matters",
      message: "Explain why this figure matters for the decision.",
      emphasis: "00",
    };
  if (kind === "statement")
    return {
      ...base,
      type: "statement",
      title: "A decisive statement",
      message: "State the one idea the audience should remember.",
    };
  return base;
}

export function agendaSlide(slides = [], origin = "agenda") {
  const items = slides
    .filter(
      (v) =>
        v &&
        !["opening", "closing"].includes(v.type) &&
        !v.agenda &&
        String(v.title || "").trim(),
    )
    .map((v) => String(v.title).trim())
    .slice(0, 7);
  if (items.length < 2) return null;
  return {
    editorial: true,
    origin,
    agenda: true,
    role: "agenda",
    type: "essay",
    section: "Overview",
    title: "Agenda",
    message: "What this presentation covers.",
    bullets: items.map(
      (title, i) => String(i + 1).padStart(2, "0") + "  " + title,
    ),
    notes: "Walk through the agenda, then move into the first section.",
    d: -1,
    x: 0,
    y: [],
    animation: {},
    refs: [],
    evidence: [],
    kpis: [],
    chart: null,
    asset: null,
    emphasis: "",
    alternate: false,
    motion: "guided",
    purpose: "",
    bridge: "",
  };
}

export function agendaPosition(slides = []) {
  return ["opening", "title"].includes(slides[0]?.type) ? 1 : 0;
}

export function auditDeckLocal(slides = []) {
  const issues = [];
  const seen = new Map();
  slides.forEach((v, idx) => {
    const title = String(v?.title || "").trim();
    const message = String(v?.message || "").trim();
    const bullets = Array.isArray(v?.bullets) ? v.bullets : [];
    const add = (level, text) => issues.push({ slide: idx, level, text });
    if (!title) add("error", "Missing headline");
    if (!message) add("error", "Missing key message");
    if (title) {
      const key = title.toLowerCase();
      if (seen.has(key))
        add("warning", "Same headline as slide " + (seen.get(key) + 1));
      else seen.set(key, idx);
      if (title.length > 95)
        add("warning", "Headline is " + title.length + " characters");
    }
    if (message.length > 260)
      add("warning", "Key message is " + message.length + " characters");
    if (bullets.length > 6)
      add("warning", "Uses " + bullets.length + " bullets (6 max recommended)");
    if (v?.editorial) {
      if (v.type === "chart" && !v.chart?.points?.length)
        add("error", "Chart has no plotted points");
      if (
        v.type === "table" &&
        (!Array.isArray(v.matrix) ||
          !v.matrix.length ||
          !v.matrix[0]?.length ||
          v.matrix.some(
            (row) => !Array.isArray(row) || row.length !== v.matrix[0].length,
          ))
      )
        add("error", "Table is incomplete or uneven");
      if (v.type === "comparison" && bullets.length !== 2)
        add("error", "Comparison needs exactly two options");
      if (["timeline", "process", "relationships"].includes(v.type) && bullets.length < 2)
        add("error", "This layout needs at least two points");
      if (v.type === "statistic" && !String(v.emphasis || "").trim())
        add("error", "Big-number slide has no figure");
    }
    if (!String(v?.notes || "").trim())
      add("tip", "No speaker notes yet");
    if (!v?.reviewed) add("info", "Not marked reviewed");
  });
  const weights = { error: 15, warning: 6, tip: 2, info: 0 };
  const counts = { error: 0, warning: 0, tip: 0, info: 0 };
  for (const issue of issues) counts[issue.level]++;
  const score = slides.length
    ? Math.max(
        0,
        100 - issues.reduce((n, x) => n + weights[x.level], 0),
      )
    : 0;
  return {
    score,
    issues,
    counts,
    checked: slides.length,
    passed: slides.length > 0 && counts.error + counts.warning === 0,
    reviewed: slides.filter((v) => v?.reviewed).length,
    locked: slides.filter((v) => v?.locked).length,
    charts: slides.filter((v) => v?.type === "chart" && v.chart).length,
    tables: slides.filter((v) => v?.type === "table" && v.matrix).length,
    seconds: deckSeconds(slides),
  };
}

export function buildBrief(p = {}, now = new Date()) {
  const slides = Array.isArray(p.slides) ? p.slides : [];
  const title = String(p.title || "Presentation brief").trim();
  const totalWords = slides.reduce(
    (n, v) =>
      n +
      countWords(
        [v.title, v.message, ...(v.bullets || []), v.notes]
          .filter(Boolean)
          .join(" "),
      ),
    0,
  );
  const stats = {
    slides: slides.length,
    seconds: deckSeconds(slides),
    reviewed: slides.filter((v) => v.reviewed).length,
    words: totalWords,
    charts: slides.filter((v) => v.type === "chart" && v.chart).length,
    tables: slides.filter((v) => v.type === "table" && v.matrix).length,
  };
  const audience = String(
    p.settings?.knowledge?.overview?.audience || "",
  ).trim();
  const direction = String(p.settings?.direction || "").trim();
  const date = now.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const takeaways = [];
  const push = (text) => {
    const clean = String(text || "").trim();
    if (clean && !takeaways.includes(clean) && takeaways.length < 3)
      takeaways.push(clean);
  };
  slides
    .filter((v) => ["closing", "statistic"].includes(v.type))
    .forEach((v) => push(v.message));
  slides.forEach((v) => {
    if (!["opening", "title"].includes(v.type)) push(v.message);
  });
  const lines = [
    "# " + title,
    "",
    "_" +
      date +
      " · " +
      stats.slides +
      " slides · " +
      estimateLabel(stats.seconds) +
      " speaking time · " +
      stats.reviewed +
      "/" +
      stats.slides +
      " reviewed_",
  ];
  if (audience) lines.push("", "**Audience:** " + audience);
  if (direction) lines.push("", "**Objective:** " + direction);
  if (takeaways.length) {
    lines.push("", "## Key takeaways", "");
    takeaways.forEach((t) => lines.push("- " + t));
  }
  lines.push("", "## Slide-by-slide");
  slides.forEach((v, i) => {
    lines.push(
      "",
      "### " + (i + 1) + ". " + (String(v.title || "").trim() || "Untitled"),
    );
    if (String(v.message || "").trim()) lines.push("", String(v.message).trim());
    if (v.bullets?.length)
      lines.push("", ...v.bullets.map((b) => "- " + b));
    if (String(v.notes || "").trim())
      lines.push("", "> Speaker notes: " + String(v.notes).trim());
  });
  lines.push(
    "",
    "## Delivery",
    "",
    "- Estimated speaking time: " +
      formatClock(stats.seconds) +
      " at " +
      SPEECH_WPM +
      " words per minute.",
    "- Marked reviewed: " + stats.reviewed + " of " + stats.slides + " slides.",
  );
  return {
    markdown: lines.join("\n") + "\n",
    stats,
    takeaways,
    audience,
  };
}

export function rehearsalRows(slides = [], timings = []) {
  return slides.map((s, index) => {
    const actual = Math.max(0, Math.round(Number(timings[index]) || 0));
    const target = slideSeconds(s);
    const status =
      actual <= 0
        ? "unvisited"
        : actual > target + Math.max(5, Math.round(target * 0.15))
          ? "over"
          : actual < target * 0.55
            ? "fast"
            : "on";
    return {
      index,
      title: String(s.title || "Untitled"),
      actual,
      target,
      delta: actual - target,
      status,
    };
  });
}

export function rehearsalSummary(slides = [], timings = []) {
  const rows = rehearsalRows(slides, timings);
  const totalActual = rows.reduce((n, r) => n + r.actual, 0);
  const totalTarget = rows.reduce((n, r) => n + r.target, 0);
  const slowest =
    [...rows]
      .filter((r) => r.actual > 0)
      .sort((a, b) => b.delta - a.delta || b.actual - a.actual)[0] || null;
  return {
    rows,
    totalActual,
    totalTarget,
    delta: totalActual - totalTarget,
    overCount: rows.filter((r) => r.status === "over").length,
    fastCount: rows.filter((r) => r.status === "fast").length,
    unvisitedCount: rows.filter((r) => r.status === "unvisited").length,
    slowest,
  };
}
