import { meetingLayout } from "./meeting.js";

const color = (hex) => hex.slice(1);
const bounds = ({ x, y, w, h }) => ({
  x: x / 72,
  y: y / 72,
  w: w / 72,
  h: h / 72,
});

function numberFormat(points) {
  const unit = points[0].unit || "";
  const decimals = Math.max(
    ...points.map((p) => (p.display.match(/\.(\d+)/)?.[1] || "").length),
  );
  const value = "#,##0" + (decimals ? "." + "0".repeat(decimals) : "");
  return unit === "%"
    ? value + '"%"'
    : unit
      ? '"' + unit.replaceAll('"', '""') + '"' + value
      : value;
}

export async function meetingSlide(slide, p, v) {
  const page = meetingLayout(p, v);
  if (!page) return false;
  slide.background = { color: color(page.paper) };
  const font = {
    fontFace: "Arial",
    color: color(page.ink),
    margin: 0,
    paraSpaceAfter: 0,
    paraSpaceBefore: 0,
  };
  if (page.image) {
    const { data, cover } = page.image;
    const area = bounds(page.image);
    let ratio = area.w / area.h;
    if (typeof Image !== "undefined") {
      const im = new Image();
      im.src = data;
      await im.decode();
      ratio = im.naturalWidth / im.naturalHeight;
    }
    slide.addImage({
      data,
      ...area,
      w: area.h * ratio,
      sizing: { type: cover ? "cover" : "contain", w: area.w, h: area.h },
    });
  }
  for (const item of page.texts) {
    slide.addText(item.value, {
      ...font,
      ...bounds(item),
      fontSize: item.size,
      bold: item.bold,
      color: color(item.color),
      align: item.align,
      valign: item.fill || item.tag === "stat" ? "middle" : "top",
      fit: "shrink",
      ...(item.fill
        ? { fill: { color: color(item.fill) }, margin: [0, 10, 0, 10] }
        : {}),
    });
  }
  if (page.table) {
    const g = page.table;
    slide.addTable(
      g.cells.map((row) =>
        row.map((cell) => ({
          text: cell.value,
          options: {
            fill: { color: color(cell.fill) },
            color: color(cell.color),
            bold: cell.bold,
            align: cell.align,
          },
        })),
      ),
      {
        ...font,
        ...bounds(g),
        colW: g.widths.map((w) => w / 72),
        rowH: g.heights.map((h) => h / 72),
        margin: [0.03, 0.09, 0.03, 0.09],
        autoPage: false,
        fontSize: g.size,
        valign: "middle",
        border: { pt: 1, color: "FFFFFF" },
      },
    );
  }
  if (page.chart) {
    const { data, plot } = page.chart;
    const pts = data.points;
    const columns = plot === "flow";
    const size = pts.length > 8 || page.chart.h < 240 ? 11 : 13;
    slide.addChart(
      "bar",
      [
        {
          name: data.name,
          labels: pts.map((pt) => pt.label),
          values: pts.map((pt) => pt.value),
        },
      ],
      {
        ...bounds(page.chart),
        barDir: columns ? "col" : "bar",
        catAxisOrientation: columns ? "minMax" : "maxMin",
        catAxisLabelFontFace: "Arial",
        catAxisLabelColor: color(page.ink),
        catAxisLabelFontSize: size,
        catAxisLabelPos: "low",
        catAxisLineShow: false,
        showLegend: false,
        showTitle: false,
        valAxisHidden: true,
        valGridLine: { style: "none" },
        showValue: true,
        dataLabelColor: color(page.ink),
        dataLabelFormatCode: numberFormat(pts),
        dataLabelPosition: "outEnd",
        dataLabelFontBold: true,
        dataLabelFontFace: "Arial",
        dataLabelFontSize: size,
        chartColors: [color(page.accent)],
        barGapWidthPct: 70,
      },
    );
  }
  const x = page.footerX || 32;
  const footer = {
    ...font,
    fontSize: 9,
    y: 511 / 72,
    h: 16 / 72,
    valign: "middle",
    fit: "shrink",
  };
  slide.addText("Page " + page.page, {
    ...footer,
    x: x / 72,
    w: 52 / 72,
    bold: true,
  });
  if (page.source)
    slide.addText(page.source, {
      ...footer,
      x: (x + 56) / 72,
      w: (872 - x) / 72,
    });
  slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
  return true;
}
