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
