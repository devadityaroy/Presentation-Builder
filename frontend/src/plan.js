import Papa from "papaparse";
import { guest } from "./local";
import { api, base, headers } from "./main";
export const make = (title, type = "text", message = "", bullets = []) => ({
  title,
  type,
  message,
  bullets,
  d: 0,
  x: 0,
  y: [],
  notes: "",
  auto: "",
  animation: {},
});
export const numeric = (v) => Number(String(v).replace(/[₹$£€,% ]/g, ""));
export const presentValue = (v) =>
  String(v ?? "").trim() !== "" && Number.isFinite(numeric(v));
export const datasets = (d) =>
  d.cols
    .map((k, i) => (d.rows.some((r) => presentValue(r[i])) ? i : -1))
    .filter((j) => j >= 0);
export function insight(v, d) {
  if (!d || !v.y.length) return "";
  const j = v.y[0],
    period = /year|day|month|date|week|quarter|time/i.test(d.cols[v.x]);
  const items = d.rows
    .slice((v.start || 1) - 1, +v.end || undefined)
    .filter(
      (r) =>
        presentValue(r[j]) && !/^(grand )?total$/i.test(String(r[0]).trim()),
    );
  if (!items.length) return "";
  const top = items.reduce((a, b) => (numeric(a[j]) >= numeric(b[j]) ? a : b)),
    label = d.cols[j];
  const fmt = (n) => Number(n.toFixed(2)).toLocaleString("en-US");
  if (period && items.length > 1) {
    let a = numeric(items[0][j]),
      b = numeric(items.at(-1)[j]);
    return (
      label +
      (a < b ? " rose" : a > b ? " fell" : " stayed level") +
      " from " +
      fmt(a) +
      " to " +
      fmt(b)
    );
  }
  return top[v.x] + " leads in " + label + " at " + fmt(numeric(top[j]));
}
export function charts(d, i) {
  const y = datasets(d).filter(
      (j) => !/^id$|year|month|quarter|date/i.test(d.cols[j]),
    ),
    result = [];
  for (const j of y.slice(0, 8)) {
    const x = d.cols.findIndex((_, k) => k !== j);
    if (x < 0) continue;
    const name = d.cols[j],
      period = /year|day|month|date|week|quarter|time/i.test(d.cols[x]),
      type = period
        ? "line"
        : /share/i.test(name) && d.rows.length <= 6
          ? "donut"
          : "bar";
    const v = { ...make("", type), x, d: i, y: [j], linked: true };
    v.title = v.generatedTitle = insight(v, d) || name;
    v.message = name + " by " + d.cols[x];
    v.notes =
      "Source: " +
      d.name +
      ". " +
      v.title +
      ". Check the underlying " +
      d.cols[x] +
      " entries before drawing conclusions.";
    if (!result.length) {
      const mean =
        /%|rate/i.test(name) || d.rows.some((r) => String(r[j]).includes("%"));
      result.push({
        ...v,
        type: "kpi",
        linked: false,
        generatedTitle: "",
        stat: mean ? "mean" : "total",
        title: (mean ? "Average " : "Total ") + name,
        message: "",
        notes:
          "Introduce the " +
          (mean ? "average" : "total") +
          " for " +
          name +
          " from " +
          d.name +
          ".",
      });
    }
    result.push(v);
  }
  if (!result.length && d.cols.length === 1)
    return narrative(d.rows.flat().join("\n"), 6);
  return [
    ...result,
    {
      ...make(d.name, "table"),
      d: i,
      notes: "Review the selected records in " + d.name + ".",
    },
  ];
}
const subjects = [
  [
    /\bai\b|artificial intelligence/i,
    [
      [
        "From answers to actions",
        "AI tools can draft, compare and revise work across several steps.",
      ],
      [
        "How a model learns",
        "Training connects examples to patterns a model can use on a new input.",
        "Examples",
        "Training",
        "Prediction",
      ],
      [
        "A classroom example",
        "Ask a tutor to turn a chapter into practice questions, then check each answer against the text.",
      ],
      [
        "Where review matters",
        "A fluent answer can hide a faulty assumption.",
        "Check the source",
        "Test an edge case",
        "Review the result",
      ],
      [
        "Start with a small pilot",
        "Pick one repetitive task and compare time saved against the cost of checking its output.",
      ],
    ],
  ],
  [
    /climate|carbon|warming/i,
    [
      [
        "Heat stays in the atmosphere",
        "Greenhouse gases slow the escape of heat from Earth.",
      ],
      [
        "From fuel to warming",
        "Burning fossil fuels adds carbon dioxide to the atmosphere.",
        "Combustion",
        "More CO₂",
        "More trapped heat",
      ],
      [
        "Cities feel the heat",
        "Paved surfaces store heat. Trees can cool a street through shade and evaporation.",
      ],
      [
        "Two ways to respond",
        "Cut emissions while adapting to the effects communities already face.",
        "Cleaner energy",
        "Shaded streets",
        "Flood protection",
      ],
      [
        "Measure local progress",
        "Track energy use and shade coverage over time to see which actions work.",
      ],
    ],
  ],
  [
    /startup|pitch/i,
    [
      [
        "Who has the problem?",
        "Focus on a single customer and the task they struggle to finish.",
      ],
      [
        "A simpler workflow",
        "Show the smallest change that delivers a useful result.",
        "Identify the need",
        "Try the product",
        "See the result",
      ],
      [
        "Why switch now?",
        "Compare the current workaround with the experience your product offers.",
      ],
      [
        "Test the business model",
        "Find out whether the person who uses the product also makes the purchase decision.",
      ],
      [
        "The next milestone",
        "Ask for a pilot partner and agree on a measurable outcome.",
      ],
    ],
  ],
];
export function narrative(text, count) {
  const sentences = text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  if (!sentences.length) return [];
  const topic = sentences[0].slice(0, 70);
  let items;
  if (sentences.length === 1 && text.length < 125) {
    items = subjects.find(([re]) => re.test(text))?.[1] || [
      [
        "Why " + topic + " matters",
        "Who experiences the impact of " +
          topic +
          ", and what changes for them?",
      ],
      [
        "How it works",
        "Break down the process behind " + topic + ".",
        "Starting point",
        "Key change",
        "Result",
      ],
      [
        "A practical example",
        "Where would a change in " + topic + " be easiest to observe?",
      ],
      [
        "What could go wrong?",
        "Compare the benefits of " + topic + " with its costs and limitations.",
      ],
      [
        "What to try first",
        "Choose one small experiment and define what success would look like.",
      ],
    ];
    items = [
      ...items,
      ...[
        "Evidence to check",
        "Who benefits?",
        "A different approach",
        "Costs and trade-offs",
        "A longer view",
        "Open questions",
      ].map((x) => [
        x,
        "What does the available evidence tell us about " + topic + "?",
      ]),
    ];
  } else {
    const blocks = sentences.flatMap(
      (s) => s.match(/.{1,220}(?:\s+|$)|.{1,220}/g) || [],
    );
    const stride = Math.ceil(blocks.length / Math.max(1, count - 1));
    items = [];
    for (let j = 0; j < blocks.length; j += stride) {
      const block = blocks.slice(j, j + stride),
        s = block[0];
      const parts = s.split(/\s*(?:→|->|⇒)\s*/);
      const headline = s
        .split(/[:—]/)[0]
        .split(" ")
        .slice(0, 7)
        .join(" ")
        .slice(0, 64);
      items.push(
        parts.length >= 2
          ? ["How it works", "", ...parts.slice(0, 4)]
          : [headline, s === headline ? block[1] || "" : s],
      );
    }
  }
  return items.slice(0, count - 1).map(([h, m, ...bs], i) => ({
    ...make(h, bs.length ? "diagram" : i % 2 ? "text" : "image", m, bs),
    notes:
      sentences.length > 1
        ? sentences
            .slice(
              Math.floor((i * sentences.length) / items.length),
              Math.ceil(((i + 1) * sentences.length) / items.length),
            )
            .join(" ")
            .slice(0, 1200)
        : [m, ...bs].join(" ") +
          " Ask the audience how this relates to " +
          topic +
          ".",
  }));
}
export function matchArt(text) {
  return [
    [/climate|carbon|environment|sustainab|earth/i, "field"],
    [/ai\b|software|tech|model|cloud|algorithm/i, "tech"],
    [/water|ocean|marine/i, "sea"],
    [/pitch|startup|business|sales|revenue/i, "glass"],
    [/classroom|student|learn|educat|school|read|book/i, "books"],
    [/medic|science|lab|health/i, "lab"],
    [/team|people|work|community/i, "team"],
    [/event|festival|party/i, "fireworks"],
    [/space|planet/i, "space"],
    [/design|art |creative/i, "art"],
    [/forest|nature|tree/i, "forest"],
    [/city|cities|urban/i, "city"],
  ].find(([re]) => re.test(text))?.[1];
}
export async function readText(file) {
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "txt") return file.text();
  const data = await file.arrayBuffer();
  if (ext === "docx") {
    const { unzipSync, strFromU8 } = await import("fflate");
    const xml = unzipSync(new Uint8Array(data), {
      filter: (x) =>
        x.name === "word/document.xml" && x.originalSize < 20000000,
    })["word/document.xml"];
    if (!xml) throw Error("Invalid or oversized Word file.");
    const doc = new DOMParser().parseFromString(
      strFromU8(xml),
      "application/xml",
    );
    return Array.from(
      doc.getElementsByTagNameNS("*", "p"),
      (e) => e.textContent,
    ).join("\n");
  }
  if (ext === "pdf") {
    const pdf = await import("pdfjs-dist"),
      worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdf.getDocument({ data, isEvalSupported: false }).promise,
      pages = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        pages.push(
          (await page.getTextContent()).items
            .map((x) => x.str + (x.hasEOL ? "\n" : " "))
            .join(""),
        );
      }
    } finally {
      await doc.destroy();
    }
    return pages.join("\n");
  }
  throw Error("Choose a PDF, DOCX, CSV or text file.");
}
async function article(url) {
  if (!guest()) return (await api("/article", { url })).text;
  try {
    const r = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw Error();
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const text = Array.from(
      doc.querySelectorAll("h1,h2,p"),
      (x) => x.textContent,
    ).join("\n");
    if (!text.trim()) throw Error();
    return text;
  } catch {
    throw Error(
      "This page cannot be imported in this browser. Paste its text in the brief.",
    );
  }
}
export async function prepare(p, seed) {
  let { text, files, count, style, blank } = seed;
  if (/^https:\/\/\S+$/.test(text.trim())) text = await article(text.trim());
  const notes = [text];
  for (const f of files) {
    if (!guest() && /\.(csv|xlsx?|pptx|potx)$/i.test(f.name)) {
      const body = new FormData();
      body.append("file", f);
      const res = await fetch(base + "/projects/" + p.id + "/files", {
        method: "POST",
        headers: headers(),
        body,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.detail);
      p = data;
    } else if (/\.csv$/i.test(f.name)) {
      const { data } = Papa.parse(await f.text(), { skipEmptyLines: "greedy" });
      if (data.length < 2 || data.length > 20001)
        throw Error("Include a header and 1–20,000 CSV rows.");
      const cols = data.shift().map((s, j) => s.trim() || "Column " + (j + 1));
      p.data.push({
        name: f.name,
        cols,
        rows: data.map((r) => cols.map((_, j) => r[j] ?? "")),
        issues: [],
        meta: [],
        id: p.data.length,
      });
    } else {
      const content = await readText(f);
      if (!content.trim())
        throw Error(
          "No selectable text found. Use a text PDF or paste your notes.",
        );
      notes.push(content);
    }
  }
  const source = notes.join("\n").trim();
  const title = (
    /^https:/.test(p.title) ? source.split("\n")[0] : p.title
  ).slice(0, 76);
  const cover = {
    ...make(title, "title"),
    notes:
      "Introduce " + title + " and the main question for this presentation.",
  };
  const body = p.data.flatMap(charts);
  if (source) {
    const narrativeSlides = narrative(source, count);
    if (body.length && narrativeSlides.length)
      body.splice(
        Math.min(2, body.length),
        0,
        ...narrativeSlides.slice(0, Math.max(1, count - 3)),
      );
    else body.push(...narrativeSlides);
  }
  if (!body.length && !blank) body.push(make("Main idea"));
  const outline = [cover, ...body.slice(0, count - 1)];
  p.settings = {
    ...p.settings,
    style: p.theme.layouts ? null : style,
    source,
    transition: "fade",
    outline: blank ? null : outline,
  };
  if (blank) p.slides = [cover];
  return p;
}
