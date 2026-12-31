import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { editable } from "./native.js";
import { publicDeck, linkFor, decode } from "./share.js";
const themes = JSON.parse(
  readFileSync(new URL("./themes.json", import.meta.url)),
);
assert.equal(new Set(themes.map((t) => t.name)).size, 42);
assert.equal(new Set(themes.map((t) => t.category)).size, 8);
const p = {
  settings: { style: themes[0], source: "Private source" },
  slides: [
    "title",
    "text",
    "image",
    "diagram",
    "line",
    "stacked",
    "bar",
    "donut",
    "pie",
    "area",
    "kpi",
    "table",
  ].map((type) => ({
    type,
    d: 0,
    title: "Market conditions",
    message: "Monthly report",
    bullets: type === "diagram" ? ["A", "B", "C"] : [],
    notes: "Private notes",
    animation: {},
    x: 0,
    y: [1],
  })),
  data: [
    {
      cols: ["City", "Sales", "Personal"],
      rows: [
        ["Chennai", 20, "Private info"],
        ["Pune", 45, "secret"],
      ],
    },
  ],
};
const b = await editable(
  p,
  async () =>
    "data:image/jpeg;base64," +
    readFileSync(new URL("../public/art/sea.jpg", import.meta.url)).toString(
      "base64",
    ),
  true,
);
writeFileSync(process.argv[2] || "test.pptx", b);
p.slides.pop();
global.location = { origin: "https://example.org", pathname: "/" };
const s = decode(linkFor(p).split("#view=")[1]);
assert(!JSON.stringify(s).includes("Private"));
assert.equal(s.data[0].rows[1][1], 45);
console.log("Theme, share round-trip and native export tests passed.");

import { compose, placement } from "./design.js";
import { requestChanges, scopedCopy } from "./requests.js";
const v = {
  title: "Results",
  message: "First. Second.",
  type: "chart",
  editorial: true,
  plot: "bar",
  notes: "Original notes",
  bullets: [],
  chart: {
    category: "Quarter",
    name: "Volume",
    points: [
      { label: "Q1", value: -7 },
      { label: "Q2", value: 8 },
    ],
  },
};
const t = compose([v]);
assert.equal(t.adaptive, true);
assert.deepEqual(t, compose([v]));
assert.notEqual(t.layout, compose([v], 1).layout);
assert.equal(placement(t, v).plot, "flow");
assert.notEqual(
  compose([{ ...v, chart: null, type: "essay" }]).layout,
  t.layout,
);
const updated = requestChanges(
  v,
  "Move the chart to the left and use a dot plot\nChange the title to Prices and costs",
);
assert.equal(updated.title, "Prices and costs");
assert.equal(updated.side, "left");
assert.equal(placement(t, updated).plot, "dot");
assert.deepEqual(updated.chart, v.chart);
assert.equal(v.title, "Results");
assert.throws(() =>
  requestChanges(v, "Use a dot plot\nGuess the next quarter"),
);
assert.equal(requestChanges(v, "Shorten the message").message, "First.");
assert.equal(requestChanges(v, "Use a dark background").paper, "#101525");
assert.equal(
  scopedCopy(v, { title: "New", message: "Changed" }, "Shorten the title only")
    .message,
  v.message,
);
console.log("Design, scoped copy, offline change and evidence tests passed.");

import { artworkMode, leadership } from "./design.js";
import { meetingLayout } from "./meeting.js";
import { unzipSync, strFromU8 } from "fflate";

assert.equal(artworkMode("gemini", "auto"), "gemini");
assert.equal(artworkMode("gemini", "off"), "off");
assert.equal(artworkMode("gemini", "gemini"), "gemini");
assert.equal(artworkMode("gemini", "local"), "local");
assert.equal(artworkMode("nvidia", "auto"), "nvidia");
assert.equal(artworkMode("auto", "auto"), "local");

const table = {
  ...v,
  type: "table",
  title: "Quarterly results",
  message: "Volume increased in the second quarter.",
  chart: null,
  sourceLine: "Sales.xlsx",
  matrix: [
    ["Quarter", "Volume"],
    ["Q1", "-7"],
    ["Q2", "8"],
  ],
  companion: {
    ...v.chart,
    points: v.chart.points.map((pt) => ({
      ...pt,
      display: String(pt.value),
      unit: "",
      refs: ["private"],
    })),
  },
};
const meeting = {
  settings: { style: leadership, corpus: { assets: {} } },
  slides: [table],
  data: [],
};
const layout = meetingLayout(meeting, table);
assert.equal(layout.paper, "#000028");
assert.ok(layout.table.x + layout.table.w < layout.chart.x);
assert.equal(layout.chart.data.points[0].value, -7);
assert.ok(!JSON.stringify(publicDeck(meeting)).includes("private"));
const native = unzipSync(new Uint8Array(await editable(meeting, null, true)));
const xml = strFromU8(native["ppt/slides/slide1.xml"]);
assert.match(xml, /<a:tbl>/);
assert.match(xml, /<c:chart /);
assert.match(xml, /Page 1/);
assert.ok(xml.includes('x="' + Math.round(layout.chart.x * 12700) + '"'));
const charts = Object.keys(native).filter((name) =>
  /^ppt\/charts\/chart\d+\.xml$/.test(name),
);
assert.equal(charts.length, 1);
const chartXml = strFromU8(native[charts[0]]);
assert.match(chartXml, /<c:v>-7<\/c:v>/);
assert.match(chartXml, /<c:v>8<\/c:v>/);
assert.ok(!chartXml.includes("#,##0."));
assert.match(
  strFromU8(native["ppt/notesSlides/notesSlide1.xml"]),
  /Original notes/,
);
table.matrix[1][1] = "19";
assert.equal(meetingLayout(meeting, table).chart, undefined);
assert.equal(publicDeck(meeting).slides[0].companion, undefined);

const dense = {
  ...table,
  title:
    "Regional revenue and operating performance compared with the prior quarter across all business units",
  matrix: [
    ["Region", "Revenue", "Orders", "Units"],
    ...Array.from({ length: 12 }, (_, i) => [
      "Region " + i,
      "1,240",
      "110",
      "330",
    ]),
  ],
};
const page = meetingLayout(meeting, dense);
assert.ok(page.table.y + page.table.heights.reduce((a, b) => a + b, 0) <= 493);
assert.ok(page.texts.every((t) => t.y + t.h <= page.table.y));
console.log(
  "Leadership Meet layout, sharing, artwork and editable PowerPoint tests passed.",
);

import {
  SPEECH_WPM,
  agendaPosition,
  agendaSlide,
  auditDeckLocal,
  backupBundle,
  buildBrief,
  countMatches,
  countWords,
  deckBackupName,
  deckSeconds,
  estimateLabel,
  formatClock,
  parseBackup,
  quickSlide,
  readLibraryPrefs,
  rehearsalRows,
  rehearsalSummary,
  replaceInSlides,
  slideSeconds,
  slideWords,
  sortDecks,
  writeLibraryPrefs,
} from "./features.js";

assert.equal(countWords("  one two\nthree "), 3);
assert.equal(countWords(""), 0);
const timed = { title: "Title", message: "A message", notes: "one two three four" };
assert.equal(slideWords(timed), 4);
assert.equal(slideSeconds(timed), Math.max(10, Math.round((5 + (4 / SPEECH_WPM) * 60) / 5) * 5));
assert.equal(slideSeconds({ title: "x", message: "y" }), 10);
assert.equal(deckSeconds([timed, timed]), slideSeconds(timed) * 2);
assert.equal(formatClock(65), "01:05");
assert.equal(formatClock(-3), "00:00");
assert.equal(estimateLabel(45), "~45s");
assert.equal(estimateLabel(125), "~02:05");

const mem = new Map();
const store = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, v),
};
writeLibraryPrefs(store, { favorites: [3, "3", 1], sort: "name" });
assert.deepEqual(readLibraryPrefs(store), { favorites: ["3", "1"], sort: "name" });
store.setItem("autodeck.library.prefs", "not json");
assert.deepEqual(readLibraryPrefs(store), { favorites: [], sort: "recent" });
assert.deepEqual(readLibraryPrefs(null), { favorites: [], sort: "recent" });

const decks = [
  { id: 1, title: "beta", count: 3, updated: "2026-01-03T00:00:00Z" },
  { id: 2, title: "Alpha", count: 9, updated: "2026-01-01T00:00:00Z" },
  { id: 3, title: "Gamma", count: 5, updated: "2026-01-02T00:00:00Z" },
];
assert.deepEqual(sortDecks(decks, "recent").map((d) => d.id), [1, 3, 2]);
assert.deepEqual(sortDecks(decks, "name").map((d) => d.id), [2, 1, 3]);
assert.deepEqual(sortDecks(decks, "slides").map((d) => d.id), [2, 3, 1]);
assert.deepEqual(sortDecks(decks, "recent", [3, 2]).map((d) => d.id), [3, 2, 1]);
assert.deepEqual(decks.map((d) => d.id), [1, 2, 3]);
assert.equal(deckBackupName("Q4 / Sales Review", false, new Date("2026-12-26T10:00:00Z")), "AutoDeck-Q4-Sales-Review-2026-12-26.autodeck.json");
assert.equal(deckBackupName("x", true, new Date("2026-12-26T10:00:00Z")), "AutoDeck-all-decks-2026-12-26.autodeck.json");
assert.equal(deckBackupName("", false, new Date("2026-12-26T10:00:00Z")), "AutoDeck-deck-2026-12-26.autodeck.json");
const bundle = backupBundle([{ title: "One" }], new Date("2026-12-26T10:00:00Z"));
assert.equal(bundle.format, "autodeck-backup");
assert.equal(bundle.version, 1);
assert.equal(bundle.projects.length, 1);
const parsed = parseBackup(JSON.stringify(bundle.projects[0] ? {
  title: "Restored",
  settings: { engine: "analysis" },
  slides: [{ type: "essay", title: "A", message: "B" }],
  data: [{ cols: ["A"], rows: [["1"]] }],
} : {}));
assert.equal(parsed[0].title, "Restored");
assert.equal(parsed[0].slides.length, 1);
assert.equal(parsed[0].data[0].rows[0][0], "1");
assert.throws(() => parseBackup("not json"), /valid JSON/);
assert.throws(() => parseBackup("{}"), /does not contain/);
assert.throws(() => parseBackup(JSON.stringify({ slides: [{ title: "x" }] })), /missing its slides or settings/);
assert.throws(() => parseBackup(JSON.stringify({ projects: [{ settings: {}, slides: [], data: [{ cols: ["A"], rows: [["1", "2"]] }] }] })), /malformed/);
assert.equal(parseBackup(JSON.stringify({ title: "Solo", settings: {}, slides: [] }))[0].title, "Solo");

const searchable = [
  { title: "Market Review", message: "Revenue grew in Chennai", bullets: ["Chennai leads"], notes: "Say Chennai twice Chennai" },
  { title: "Locked slide", message: "Chennai is locked", bullets: [], notes: "Chennai", locked: true },
];
const found = countMatches(searchable, "chennai");
assert.equal(found.total, 6);
assert.equal(found.slides, 2);
assert.equal(found.locked, 2);
assert.deepEqual(found.perSlide, [4, 2]);
assert.equal(countMatches(searchable, "chennai", true).total, 0);
assert.equal(countMatches(searchable, "Chennai", true).total, 6);
assert.deepEqual(countMatches(searchable, "   ").perSlide, []);
const replaced = replaceInSlides(searchable, "Chennai", "Pune");
assert.equal(replaced.replaced, 4);
assert.equal(replaced.changedSlides, 1);
assert.equal(replaced.total, 6);
assert.equal(replaced.lockedMatches, 2);
assert.equal(replaced.slides[0].message, "Revenue grew in Pune");
assert.equal(replaced.slides[0].notes, "Say Pune twice Pune");
assert.equal(replaced.slides[1].message, "Chennai is locked");
assert.equal(replaced.slides[1].locked, true);
const cased = replaceInSlides([{ title: "Revenue", message: "revenue" }], "Revenue", "Sales", { matchCase: true });
assert.equal(cased.slides[0].title, "Sales");
assert.equal(cased.slides[0].message, "revenue");
assert.equal(cased.replaced, 1);

for (const kind of ["blank", "bullets", "comparison", "timeline", "statistic", "statement"]) {
  const q = quickSlide(kind, "origin-1");
  assert.equal(q.origin, "origin-1");
  assert.equal(q.editorial, true);
  assert.equal(q.role, "body");
  if (kind === "bullets") assert.equal(q.bullets.length, 3);
  if (kind === "comparison") assert.equal(q.type, "comparison");
  if (kind === "timeline") assert.equal(q.type, "timeline");
  if (kind === "statistic") { assert.equal(q.type, "statistic"); assert.ok(q.emphasis); }
  if (kind === "statement") assert.equal(q.type, "statement");
}
const deckForAgenda = [
  { type: "opening", title: "Opening" },
  { type: "essay", title: "Market" },
  { type: "chart", title: "Revenue" },
  { type: "closing", title: "Close" },
];
const agenda = agendaSlide(deckForAgenda);
assert.equal(agenda.agenda, true);
assert.equal(agenda.role, "agenda");
assert.deepEqual(agenda.bullets, ["01  Market", "02  Revenue"]);
assert.equal(agendaSlide([{ type: "essay", title: "Only one" }]), null);
assert.equal(agendaPosition(deckForAgenda), 1);
assert.equal(agendaPosition([{ type: "essay", title: "No opening" }]), 0);
const refreshed = agendaSlide([...deckForAgenda, agenda], "agenda-1");
assert.deepEqual(refreshed.bullets, ["01  Market", "02  Revenue"]);

const audit = auditDeckLocal([
  {
    type: "comparison",
    title: "Duplicate",
    message: "M".repeat(300),
    bullets: ["Only one"],
    notes: "",
    editorial: true,
  },
  {
    type: "chart",
    title: "Duplicate",
    message: "Message",
    bullets: ["1", "2", "3", "4", "5", "6", "7"],
    notes: "Present",
    editorial: true,
    chart: { points: [] },
    reviewed: true,
  },
  {
    type: "table",
    title: "Huge title that is definitely far too long for a single slide headline and will be flagged by the local audit",
    message: "Table message",
    bullets: [],
    notes: "Present",
    editorial: true,
    matrix: [["A", "B"], ["1"]],
  },
  {
    type: "statistic",
    title: "Stat",
    message: "Stat message",
    bullets: [],
    notes: "Present",
    editorial: true,
    emphasis: "",
    locked: true,
  },
]);
const auditTexts = audit.issues.map((i) => i.level + ":" + i.text);
assert.ok(auditTexts.includes("error:Missing key message") === false);
assert.ok(auditTexts.includes("tip:No speaker notes yet"));
assert.ok(auditTexts.includes("warning:Same headline as slide 1"));
assert.ok(auditTexts.includes("warning:Key message is 300 characters"));
assert.ok(auditTexts.includes("warning:Uses 7 bullets (6 max recommended)"));
assert.ok(auditTexts.includes("error:Comparison needs exactly two options"));
assert.ok(auditTexts.includes("error:Chart has no plotted points"));
assert.ok(auditTexts.includes("error:Table is incomplete or uneven"));
assert.ok(auditTexts.includes("error:Big-number slide has no figure"));
assert.equal(audit.issues.filter((i) => i.slide === 0 && i.text === "Missing key message").length, 0);
assert.equal(audit.checked, 4);
assert.equal(audit.reviewed, 1);
assert.equal(audit.locked, 1);
assert.equal(audit.charts, 1);
assert.equal(audit.tables, 1);
assert.equal(audit.passed, false);
assert.ok(audit.score < 100);
assert.ok(audit.seconds > 0);
assert.equal(auditDeckLocal([]).score, 0);
assert.equal(auditDeckLocal([{ title: "A", message: "B", bullets: [], notes: "N", editorial: true }]).passed, true);

const briefDeck = {
  title: "Board update",
  settings: {
    direction: "Approve phase two",
    knowledge: { overview: { audience: "Board" } },
  },
  slides: [
    { type: "opening", title: "Board update", message: "Welcome", bullets: [], notes: "Open warmly" },
    { type: "essay", title: "Momentum", message: "Growth is ahead of plan", bullets: ["A", "B"], notes: "Point to chart" },
    { type: "closing", title: "Decision", message: "Approve phase two now", bullets: [], notes: "Ask for the vote" },
  ],
};
const brief = buildBrief(briefDeck, new Date("2026-12-26T10:00:00Z"));
assert.match(brief.markdown, /^# Board update/);
assert.match(brief.markdown, /26 Dec 2026/);
assert.match(brief.markdown, /\*\*Audience:\*\* Board/);
assert.match(brief.markdown, /\*\*Objective:\*\* Approve phase two/);
assert.equal(brief.takeaways[0], "Approve phase two now");
assert.ok(brief.takeaways.includes("Growth is ahead of plan"));
assert.match(brief.markdown, /### 1\. Board update/);
assert.match(brief.markdown, /> Speaker notes: Ask for the vote/);
assert.match(brief.markdown, /Estimated speaking time:/);
assert.equal(brief.stats.slides, 3);
assert.ok(brief.stats.words > 0);
assert.equal(brief.stats.reviewed, 0);

const rehearsal = rehearsalRows(
  [
    { title: "A", notes: "x".repeat(130 * 2) },
    { title: "B", notes: "short" },
    { title: "C", notes: "" },
  ],
  [2, 80, 12],
);
assert.equal(rehearsal[0].actual, 2);
assert.equal(rehearsal[0].status, "fast");
assert.equal(rehearsal[1].status, "over");
assert.ok(rehearsal[2].delta >= 0);
const summary = rehearsalSummary(
  [{ title: "A", notes: "x".repeat(130 * 2) }, { title: "B", notes: "short" }],
  [2, 120],
);
assert.equal(summary.totalActual, 122);
assert.ok(summary.totalTarget > 0);
assert.equal(summary.delta, summary.totalActual - summary.totalTarget);
assert.equal(summary.overCount, 1);
assert.equal(summary.fastCount, 1);
assert.equal(summary.slowest.index, 1);
assert.equal(summary.rows.length, 2);
assert.equal(rehearsalSummary([], []).slowest, null);

console.log("Feature helpers: pinning, backups, find & replace, agenda, audit, brief and rehearsal tests passed.");

import { photoSource, headerArt } from "./artwork.js";
const autoCover = {type:"opening",editorial:true,asset:"illustration-cover",libraryCover:"illustration-cover"};
const galleryProject = {settings:{style:themes[4],corpus:{assets:{"illustration-cover":"local","upload-1":"source"}}},slides:[autoCover]};
assert.equal(photoSource(galleryProject,autoCover),"/art/forest.jpg");
assert.equal(photoSource(galleryProject,{...autoCover, asset:"upload-1"}),"source");
assert.equal(photoSource(galleryProject,{...autoCover, libraryCover:null}),"local");
assert.equal(photoSource(galleryProject,{...autoCover,asset:null}),"/art/forest.jpg");
assert.equal(photoSource(galleryProject,{...autoCover,asset:null,hideArtwork:true}),null);
const standalone={type:"table"};
galleryProject.slides = [standalone];
assert.equal(headerArt(galleryProject,standalone),"/art/forest.jpg");
galleryProject.settings.imagesOff=true;
assert.equal(headerArt(galleryProject,standalone),null);
assert.equal(photoSource(galleryProject,{...autoCover,asset:null}),null);
console.log("Template, source photo, opt-out and single-exhibit artwork tests passed.");
