import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { getFontEmbedCSS, toJpeg } from "html-to-image";
import { Canvas } from "./Canvas";
import { ratio } from "./Editorial";
import { studio, sources, label, revise } from "./studioApi";

function inspect(el, v) {
  const problems = new Set();
  const page = el.getBoundingClientRect(),
    body = el.querySelector(".ed-body").getBoundingClientRect();
  const nodes = [
    ...el.querySelectorAll(
      "[data-copy],.ed-body img,.ed-marks,.ed-flow svg,.ed-trace,.imprint,.ed-axis,.ed-bar svg",
    ),
  ];
  const meeting = el.classList.contains("meeting");
  const margin = page.width * (meeting ? 0.032 : 0.041);
  // Covers reserve separate folios above and below the copy, even on full-bleed photos.
  const cover = el.classList.contains("designed");
  const safeTop = cover ? page.top + page.width * .075 : body.top;
  const safeBottom = cover ? page.top + page.width * (el.classList.contains("horizon")
    ? (el.matches(".dense-cover,:has(.cover-kpis)") ? .385 : .316) : .49) : body.bottom;
  const boxes = nodes.map((x) => x.getBoundingClientRect());
  if (ratio(el.dataset.ink, el.dataset.paper) < 4.5)
    problems.add("Low text contrast");
  for (const node of el.querySelectorAll("[data-check],[data-copy]")) {
    const allowance =
      node.hasAttribute("data-copy") &&
      getComputedStyle(node).overflow === "visible"
        ? Math.ceil(parseFloat(getComputedStyle(node).fontSize) * 0.19)
        : 3;
    if (
      node.scrollWidth > node.clientWidth + 3 ||
      node.scrollHeight > node.clientHeight + allowance
    )
      problems.add("Content exceeds its container");
  }
  boxes.forEach((b, i) => {
    if (!b.width && !b.height) return;
    const inset = nodes[i].hasAttribute("data-bleed") ? 0 : margin;
    if (
      b.left < page.left + inset ||
      b.right > page.right - inset ||
      b.top < safeTop - 3 ||
      b.bottom > safeBottom + 3
    )
      problems.add("Content outside the editorial grid");
    const node = nodes[i];
    if (
      node.hasAttribute("data-copy") &&
      parseFloat(getComputedStyle(node).fontSize) < 18
    )
      problems.add("Text below 18 px at presentation size");
    if (
      boxes
        .slice(i + 1)
        .some(
          (c) =>
            Math.min(b.right, c.right) - Math.max(b.left, c.left) > 3 &&
            Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top) > 3,
        )
    )
      problems.add("Overlapping content");
  });
  if (
    boxes.length &&
    Math.max(...boxes.map((b) => b.bottom)) -
      Math.min(...boxes.map((b) => b.top)) <
      page.height * 0.155
  )
    problems.add("Sparse composition");
  if (!v.title.trim() || !v.message.trim())
    problems.add("Missing headline or message");
  if (v.type === "table" && (!v.matrix?.length || !el.querySelector("table")))
    problems.add("Missing source table");
  if (v.type === "image" && !el.querySelector("img"))
    problems.add("Missing source image");
  if (
    v.type === "chart" &&
    (!v.chart?.name ||
      !v.chart?.category ||
      v.chart.points.some(
        (x) => !x.label || !x.display || !Number.isFinite(x.value),
      ))
  )
    problems.add("Incomplete chart labels");
  if (
    ["timeline", "process", "relationships", "comparison"].includes(v.type) &&
    v.bullets.length < 2
  )
    problems.add("This composition needs at least two points");
  if (v.type === "comparison" && v.bullets.length !== 2)
    problems.add("Select exactly two alternatives");
  if (v.type === "statistic" && !v.emphasis) problems.add("Missing statistic");
  if (v.motion && !["guided", "none", "restrained"].includes(v.motion))
    problems.add("Unknown motion preset");
  const size = (sel) =>
    parseFloat(getComputedStyle(el.querySelector(sel)).fontSize);
  if (size("h2") < 1.25 * size("p")) problems.add("Weak headline hierarchy");
  return [...problems];
}

function auditDeck(p) {
  const issues = [...(p.settings.checks || p.settings.corpus.warnings)],
    seen = new Set(),
    used = new Set();
  for (const [i, v] of p.slides.entries()) {
    const key = v.title.toLowerCase().trim();
    if (seen.has(key)) issues.push("Repeated headline on slide " + (i + 1));
    seen.add(key);
    v.evidence.forEach((x) => used.add(x));
    if (
      i >= 2 &&
      v.alternate === p.slides[i - 1].alternate &&
      v.type === p.slides[i - 1].type &&
      v.type === p.slides[i - 2].type &&
      v.plot === p.slides[i - 1].plot &&
      v.plot === p.slides[i - 2].plot
    )
      issues.push("Repeated composition through slide " + (i + 1));
    if (
      v.type === "chart" &&
      !p.settings.corpus.series.some(
        (s) => JSON.stringify(s) === JSON.stringify(v.chart),
      )
    )
      issues.push("Chart differs from original data on slide " + (i + 1));
  }
  const missing = p.settings.knowledge.facts.filter(
    (f) => f.essential && !used.has(f.id),
  );
  for (const f of missing) issues.push("Uncovered evidence · " + f.claim);
  if (
    p.settings.engine !== "analysis" &&
    !p.slides[0].metric &&
    p.slides[0].type !== "opening"
  )
    issues.push("Check the opening composition");
  if (
    p.settings.engine !== "analysis" &&
    p.slides.length > 1 &&
    !p.slides.at(-1).metric &&
    p.slides.at(-1).type !== "closing"
  )
    issues.push("Check the final takeaway");
  return issues;
}
export async function proof(
  project,
  progress,
  signal,
  { repair = true, only = -1, restyle = false } = {},
) {
  const p = structuredClone(project);
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-5000px;top:0;width:1440px;height:810px;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  let renders = 0,
    corrections = 0;
  async function draw(v) {
    signal.throwIfAborted();
    flushSync(() => root.render(<Canvas p={p} v={v} key={++renders} />));
    const el = host.firstElementChild;
    const images = [...el.querySelectorAll("img")];
    await Promise.allSettled(images.map((x) => x.decode()));
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const issues = inspect(el, v);
    if (images.some((x) => !x.naturalWidth)) issues.push("Broken image");
    return issues;
  }
  try {
    const offline = p.settings.engine === "analysis";
    let fonts;
    for (let i = 0; i < p.slides.length; i++) {
      let v = p.slides[i];
      v.number = i + 1;
      v.sourceLine = label(p, v);
      if (only >= 0 && i !== only && v.audit) continue;
      const detail = "Slide " + (i + 1) + " of " + p.slides.length;
      const before = renders;
      let prior = null;
      for (let round = 0; round < 2; round++) {
        progress({ stage: "Render & measure", detail });
        v.fit = 1;
        let issues = await draw(v);
        for (const scale of [0.93, 0.86, 0.8]) {
          if (!issues.some((x) => /exceeds|outside|Overlapping/.test(x))) break;
          v.fit = scale;
          issues = await draw(v);
        }
        if (v.fit !== 1) corrections++;
        if (
          issues.length &&
          v.bullets.length &&
          ![
            "opening",
            "closing",
            "chart",
            "table",
            "image",
            "statistic",
            "essay",
          ].includes(v.type)
        ) {
          const old = v.type;
          v.type = "essay";
          const next = await draw(v);
          if (next.length < issues.length) {
            issues = next;
            corrections++;
          } else {
            v.type = old;
            issues = await draw(v);
          }
        }
        if (offline) {
          progress({
            stage: "Verify sources",
            detail: detail + " · checking source values and chart labels",
          });
          const base = v.baseline;
          const original = p.settings.outline?.find(
            (x) => x.origin === v.origin,
          );
          if (
            original?.chart?.id !== v.chart?.id ||
            (v.chart && v.type !== "chart" && original?.type === "chart")
          )
            issues.push(
              "Chart changed from the original calculation. Check the metric against the headline.",
            );
          if (!v.refs.length || sources(p, v).length !== v.refs.length)
            issues.push("Missing source references");
          if (
            !base ||
            Object.keys(base).some(
              (k) => JSON.stringify(base[k]) !== JSON.stringify(v[k]),
            )
          )
            issues.push(
              "Content changed since source analysis. Review the edited wording and figures.",
            );
          if (
            v.type === "chart" &&
            v.chart?.points.some((pt) =>
              pt.refs.some((id) => !v.refs.includes(id)),
            )
          )
            issues.push("Chart references do not match the evidence");
          v.audit = { issues, passes: renders - before, recommendation: "" };
          break;
        }
        if (restyle) {
          // The copy and bindings have not changed. Preserve unresolved issues
          // and measure the new layout without asking AI to rewrite a slide.
          const priorIssues = v.audit?.issues ?? [
            "Copy has not been checked. Recheck the deck to run local critique.",
          ];
          v.audit = {
            ...v.audit,
            issues: [...new Set([...priorIssues, ...issues])],
            passes: renders - before,
          };
          break;
        }
        progress({
          stage: "Local visual critique",
          detail: detail + " · checking the rendered image and its sources",
        });
        fonts ??= await getFontEmbedCSS(host);
        const image = await toJpeg(host.firstChild, {
          fontEmbedCSS: fonts,
          quality: 0.91,
          pixelRatio: 2 / 3,
          width: 1440,
          height: 810,
        });
        const original = sources(p, v);
        let review = {
          unsupported: ["No source evidence selected"],
          designIssues: [],
          recommendation: "",
        };
        if (original.length)
          try {
            review = await studio(
              "inspect",
              { slide: v, sources: original, image },
              null,
              signal,
            );
          } catch (e) {
            if (signal.aborted) throw e;
            v.audit = {
              issues: [...issues, "Local critique incomplete. " + e.message],
              passes: renders - before,
            };
            break;
          }
        const all = [
          ...new Set([
            ...issues,
            ...review.unsupported,
            ...review.designIssues,
          ]),
        ];
        v.audit = {
          issues: all,
          recommendation: review.recommendation,
          passes: renders - before,
        };
        if (prior && all.length >= prior.audit.issues.length) {
          p.slides[i] = v = prior;
          await draw(v);
          v.audit.passes = renders - before;
          corrections--;
          break;
        }
        if (!all.length || !repair || round || !v.evidence.length || v.grounded)
          break;
        progress({
          stage: "Revise & recheck",
          detail: detail + " · " + all.join(" · "),
        });
        try {
          const next = await revise(
            p,
            i,
            [...all, review.recommendation].join(". "),
            signal,
          );
          next.sourceLine = label(p, next);
          next.motion = v.motion;
          prior = v;
          p.slides[i] = v = next;
          corrections++;
        } catch (e) {
          if (signal.aborted) throw e;
          v.audit.issues.push(e.message);
          break;
        }
      }
    }
    const issues = auditDeck(p);
    const passed =
      !issues.length &&
      p.slides.every((v) => v.audit && !v.audit.issues.length);
    p.settings.quality = {
      passed,
      issues,
      renders,
      corrections,
      checked: new Date().toISOString(),
    };
    return p;
  } finally {
    root.unmount();
    host.remove();
  }
}
