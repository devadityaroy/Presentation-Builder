// Coordinates in PowerPoint points on a 960 × 540 page. Both renderers use
// these boxes, including the footprint of each editable exhibit.
import { photoSource } from "./artwork.js";
import { heatColor, paints, placement } from "./design.js";

const box = (x, y, w, h) => ({ x, y, w, h });
const teal = "#0f8287";
const toHalf = (n) => Math.floor(n * 2) / 2;

function lines(value, width, size) {
  // Conservative Arial widths for offline export, including long unbroken IDs.
  let count = 0;
  for (const line of String(value).split("\n")) {
    let used = 0;
    count++;
    for (const word of line.split(/\s+/)) {
      const length =
        Array.from(word).reduce(
          (sum, c) =>
            sum +
            (/[ilI.,'|:]/.test(c)
              ? 0.3
              : /[MW@%]/.test(c)
                ? 0.94
                : c.charCodeAt(0) > 255
                  ? 1
                  : /[A-Z]/.test(c)
                    ? 0.72
                    : 0.57),
          0,
        ) * size;
      if (used && used + length > width) {
        count++;
        used = 0;
      }
      count += Math.max(0, Math.ceil(length / width) - 1);
      used += (length % width || length) + size * 0.32;
    }
  }
  return count;
}

function grid(v, area, scale) {
  const rows = v.matrix,
    cols = rows[0].length;
  const weights = rows[0].map((_, j) =>
    v.heat
      ? j
        ? 1
        : 1.45
      : Math.sqrt(
          Math.min(85, Math.max(6, ...rows.map((r) => String(r[j]).length))),
        ),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((k) => (area.w * k) / total);
  let size = toHalf((rows.length > 8 || cols > 8 ? 13 : 16) * scale);
  const pad = rows.length > 8 ? 5 : 9;
  let heights;
  while (true) {
    heights = rows.map(
      (row) =>
        pad +
        1.18 *
          size *
          Math.max(...row.map((cell, j) => lines(cell, widths[j] - 12, size))),
    );
    if (heights.reduce((a, b) => a + b, 0) <= area.h || size <= 8.5) break;
    size -= 0.5;
  }
  const usedH = heights.reduce((a, b) => a + b, 0);
  if (usedH > area.h) {
    const ratio = area.h / usedH;
    heights = heights.map((h) => h * ratio);
  }
  const extra =
    Math.max(0, area.h - heights.reduce((a, b) => a + b, 0)) / rows.length;
  heights = heights.map((h) => h + extra);
  const max = v.heat
    ? Math.max(1, ...rows.slice(1).flatMap((r) => r.slice(1, -1).map(Number)))
    : 1;
  const cells = rows.map((row, i) =>
    row.map((value, j) => {
      const hot = v.heat && i && j && j < cols - 1;
      const head = !i || (v.heat && j === cols - 1);
      return {
        value: String(value),
        bold: !!(head || !j),
        align: !j
          ? "left"
          : v.heat
            ? "center"
            : rows.slice(1).every((r) => /^[\s$£€₹+−\d.,%()-]+$/.test(r[j]))
              ? "right"
              : "left",
        fill: head
          ? teal
          : hot
            ? heatColor(Number(value), max)
            : i % 2
              ? "#a5e1e1"
              : "#c9eeee",
        color: head ? "#ffffff" : "#000028",
      };
    }),
  );
  return { ...area, cells, widths, heights, size };
}

// A manually edited table must never show or share a stale series.
export function companionChart(v) {
  const pair =
    v.type === "table" &&
    v.matrix?.length > 1 &&
    v.companion &&
    !v.heat &&
    v.matrix.length <= 8 &&
    v.matrix[0].length <= 5 &&
    v.companion.points?.length === v.matrix.length - 1 &&
    [v.companion.name, v.companion.category].every(
      (s) => typeof s === "string" && s.length <= 30,
    ) &&
    v.companion.points.every(
      (pt, i) =>
        Number.isFinite(pt.value) &&
        pt.label?.length <= 24 &&
        pt.display?.length <= 14 &&
        pt.label === v.matrix[i + 1][0] &&
        pt.display === v.matrix[i + 1].at(-1),
    ) &&
    v.companion.name === v.matrix[0].at(-1) &&
    v.companion.category === v.matrix[0][0];

  if (!pair) return undefined;
  const { name, category, points } = v.companion;
  return {
    name,
    category,
    points: points.map(({ label, display, value, unit }) => ({
      label,
      display,
      value,
      unit,
    })),
  };
}

export function meetingLayout(p, v) {
  const style = p.settings.style;
  if (style?.layout !== "meeting") return null;
  const { paper, ink, accent } = paints(style, v);
  const { plot } = placement(style, v);
  const end = v.type === "opening" || v.type === "closing";
  const asset = photoSource(p,v);
  // Retain the specialised timeline, dot matrix and sparkline renderers.
  if (
    (end && v.trace) ||
    (v.type === "statistic" && v.dots) ||
    ["timeline", "relationships", "process"].includes(v.type)
  )
    return null;

  const page = p.slides.indexOf(v) + 1 || v.number || 1;
  const source = "";
  const layout = { paper, ink, accent, page, source, texts: [] };
  const scale = v.fit || 1;
  const heading = (v.titleScale || 1) * scale,
    body = (v.bodyScale || 1) * scale;
  const text = (tag, value, area, size, options = {}) => {
    if (!value && tag !== "h2" && tag !== "p") return;
    layout.texts.push({
      ...area,
      tag,
      value,
      size: toHalf(size),
      color: ink,
      align: v.align || "left",
      ...options,
    });
  };
  const paragraphs = (area, base, center = true) => {
    const list = [v.message, ...v.bullets];
    let factor = 1,
      items,
      height;
    const gap = list.length > 4 ? 9 : 16;
    do {
      items = list.map((s, i) => {
        const size = toHalf(
          Math.max(12, body * factor * (i ? Math.min(17, base) : base)),
        );
        const indent = i && !end ? 30 : 0;
        return {
          s,
          indent,
          size,
          h: Math.ceil(lines(s, area.w - indent, size) * size * 1.22) + 3,
        };
      });
      height = items.reduce((h, it) => h + it.h, 0) + gap * (items.length - 1);
      factor -= 0.05;
    } while (height > area.h && factor > 0.34);
    let y = area.y + (center ? Math.max(0, area.h - height) / 2 : 0);
    items.forEach(({ s, indent, size, h }, i) => {
      if (indent)
        text("number", i + ".", box(area.x, y, 25, h), size, {
          color: accent,
          bold: true,
          align: "left",
        });
      text(
        i ? "point" : "p",
        s,
        box(area.x + indent, y, area.w - indent, h),
        size,
        { bold: end && !i },
      );
      y += h + gap;
    });
  };

  if (end) {
    const building = asset && v.asset === "illustration-leadership";
    const dense =
      v.bullets.length > 1 || v.message.length > 124 || v.title.length > 60;
    const x = !asset ? 40 : dense ? 456 : building ? 570 : 514;
    const w = 928 - x;
    if (asset)
      layout.image = {
        ...box(0, 0, building && !dense ? 558 : x - 36, 540),
        data: asset,
        cover: true,
        bleed: true,
      };
    let size = toHalf((dense ? 34 : 46) * heading);
    while (
      size > 21 &&
      lines(v.title, w, size) * size * 1.18 > (dense ? 116 : 162)
    )
      size -= 0.5;
    const h = Math.ceil(lines(v.title, w, size) * size * 1.18) + 4;
    const y = dense ? 44 : Math.max(50, 235 - h);
    text("h2", v.title, box(x, y, w, h), size, { color: accent, bold: true });
    const start = y + h + (dense ? 15 : 28);
    const kpiSpace = v.kpis?.length ? 68 : 0;
    paragraphs(
      box(x, start, w, Math.max(80, 490 - start - kpiSpace)),
      dense ? 16 : Math.min(size / 1.28, v.message.length < 50 ? 30 : 23),
      false,
    );
    if (v.kpis?.length) {
      const kpis = v.kpis.slice(0, 3);
      const kw = (w - (kpis.length - 1) * 10) / kpis.length;
      const ky = 428;
      layout.kpis = kpis.map((k, idx) => ({
        ...box(x + idx * (kw + 10), ky, kw, 56),
        label: String(k.label || ""),
        value: String(k.value || ""),
      }));
    }
    layout.footerX = asset ? x : 32;
    if (asset && source.length > 52) layout.source = "Sources in speaker notes";
    return layout;
  }
  let size = toHalf(27 * heading);
  while (size > 17 && lines(v.title, 896, size) > 2) size -= 0.5;
  const titleH = lines(v.title, 896, size) * size * 1.18 + 5;
  text("h2", v.title, box(32, 26, 896, titleH), size, { bold: true });
  const top = Math.max(78, 26 + titleH + 12);
  const space = 492 - top;
  const band = (value, area) => {
    let size = 15;
    while (size > 12 && lines(value, area.w - 22, size) * size * 1.2 > area.h)
      size -= 0.5;
    text("band", value, area, size, {
      bold: true,
      fill: teal,
      color: "#ffffff",
      align: "left",
    });
  };
  if (v.type === "table" && v.matrix?.length) {
    const intro = Math.max(
      45,
      Math.min(
        space * 0.45,
        [v.message, ...v.bullets].reduce(
          (h, s) => h + lines(s, 860, 17 * body) * 22 * body + 19,
          0,
        ),
      ),
    );
    paragraphs(box(32, top, 896, intro), 17, false);
    const y = Math.max(top + intro, ...layout.texts.map((t) => t.y + t.h + 10));
    const pair = companionChart(v);
    const availH = Math.max(120, 488 - y);
    const h = Math.min(availH, Math.max(180, v.matrix.length * 46));
    layout.table = grid(v, box(32, y, pair ? 450 : 896, h), scale);
    if (pair) {
      band(
        pair.name + " by " + pair.category.toLowerCase(),
        box(502, y, 426, 34),
      );
      layout.chart = {
        ...box(502, y + 42, 426, Math.max(100, h - 42)),
        data: pair,
        plot: v.companionPlot || "bar",
      };
    }
  } else if (v.type === "chart" && v.chart) {
    const left = v.side !== "right",
      chartX = left ? 32 : 414,
      copyX = left ? 572 : 32;
    const name = v.chart.name + " by " + v.chart.category.toLowerCase();
    band(name, box(chartX, top, 514, 36));
    layout.chart = {
      ...box(chartX, top + 46, 514, space - 56),
      data: v.chart,
      plot,
    };
    paragraphs(
      box(copyX, top + 10, 356, space - 30),
      v.bullets.length ? 18 : 21,
    );
  } else if (v.type === "comparison" && v.bullets.length === 2) {
    let size = toHalf(21 * body);
    while (size > 12 && lines(v.message, 896, size) * size * 1.22 > space * 0.4)
      size -= 0.5;
    const h = Math.ceil(lines(v.message, 896, size) * size * 1.22) + 4;
    text("p", v.message, box(32, top + 16, 896, h), size);
    const y = top + Math.max(h + 55, space * 0.4);
    let pointSize = toHalf(24 * body);
    const maxLines = () =>
      Math.max(...v.bullets.map((s) => lines(s, 429, pointSize)));
    while (pointSize > 12 && maxLines() * pointSize * 1.22 > 488 - y)
      pointSize -= 0.5;
    v.bullets.forEach((s, i) =>
      text("point", s, box(32 + i * 462, y, 429, 492 - y), pointSize, {
        bold: true,
        color: accent,
      }),
    );
  } else if (asset) {
    layout.image = {
      ...box(v.alternate ? 32 : 554, top, 374, space),
      data: asset,
      cover: !v.asset || v.asset.startsWith("illustration-"),
    };
    paragraphs(box(v.alternate ? 434 : 32, top, 494, space), 18);
  } else if (v.type === "statistic" && v.emphasis) {
    let size = toHalf(Math.min(82, 710 / v.emphasis.length) * scale);
    while (size > 14 && lines(v.emphasis, 424, size) > 1) size -= 0.5;
    text("stat", v.emphasis, box(32, top + space / 2 - 55, 424, 110), size, {
      bold: true,
      color: accent,
    });
    paragraphs(box(486, top, 442, space), 20);
  } else {
    paragraphs(
      box(32, top + 6, 872, space - 8),
      v.bullets.length ? 20 : 21,
      !v.bullets.length,
    );
  }
  return layout;
}
