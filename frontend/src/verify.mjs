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

assert.equal(artworkMode("gemini", "auto"), "local");
assert.equal(artworkMode("gemini", "off"), "off");
assert.equal(artworkMode("gemini", "gemini"), "gemini");
assert.equal(artworkMode("nvidia", "auto"), "nvidia");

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
