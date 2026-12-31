import { embedPhoto } from "./artwork.js";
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
      data: await embedPhoto(data),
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
        margin: [3, 7, 3, 7],
        autoPage: false,
        fontSize: g.size,
        valign: "middle",
        border: { pt: 1, color: "FFFFFF" },
      },
    );
  }
  if (page.kpis?.length) {
    for (const kpi of page.kpis) {
      const area = bounds(kpi);
      slide.addShape("roundRect", {
        ...area,
        rectRadius: 0.08,
        fill: { color: "0B173D" },
        line: { color: color(page.accent), width: 1 },
      });
      slide.addText(kpi.label.toUpperCase(), {
        ...font,
        x: area.x + 0.1,
        y: area.y + 0.06,
        w: area.w - 0.2,
        h: 0.22,
        fontSize: 8.5,
        bold: true,
        color: color(page.accent),
        fit: "shrink",
      });
      slide.addText(kpi.value, {
        ...font,
        x: area.x + 0.1,
        y: area.y + 0.28,
        w: area.w - 0.2,
        h: area.h - 0.34,
        fontSize: 14,
        bold: true,
        color: "FFFFFF",
        fit: "shrink",
      });
    }
  }
  if (page.chart) {
    const { data, plot } = page.chart;
    const pts = data.points;
    const columns = plot === "flow";
    const size = pts.length > 8 || page.chart.h < 240 ? 11 : 13;
    const palette = (p.settings.style?.palette || [
      "#00ebce",
      "#00bedc",
      "#009999",
      "#ec6602",
      "#f4b860",
      "#7b61ff",
    ]).map((x) => x.replace(/^#/, ""));
    const chartType =
      plot === "pie"
        ? "pie"
        : plot === "donut"
          ? "doughnut"
          : plot === "line"
            ? "line"
            : "bar";
    const isCircular = chartType === "pie" || chartType === "doughnut";
    slide.addChart(
      chartType,
      [
        {
          name: data.name,
          labels: pts.map((pt) => pt.label),
          values: pts.map((pt) => pt.value),
        },
      ],
      {
        ...bounds(page.chart),
        ...(chartType === "bar"
          ? {
              barDir: columns ? "col" : "bar",
              catAxisOrientation: columns ? "minMax" : "maxMin",
              barGapWidthPct: 70,
            }
          : {}),
        ...(chartType === "line"
          ? {
              lineDataSymbol: "circle",
              lineDataSymbolSize: 7,
              lineSize: 2.5,
            }
          : {}),
        ...(isCircular ? { holeSize: chartType === "doughnut" ? 55 : 0 } : {}),
        catAxisLabelFontFace: "Arial",
        catAxisLabelColor: color(page.ink),
        catAxisLabelFontSize: size,
        catAxisLabelPos: "low",
        catAxisLineShow: false,
        showLegend: isCircular,
        legendPos: "b",
        legendColor: color(page.ink),
        legendFontSize: 10,
        showTitle: false,
        valAxisHidden: false,
        valAxisLineShow: false,
        valAxisLabelColor: isCircular || chartType === "line" ? color(page.ink) : color(page.paper),
        valAxisLabelFontSize: isCircular || chartType === "line" ? 10 : 8,
        valGridLine:
          chartType === "line"
            ? { color: "2A3B66", style: "dash" }
            : { style: "none" },
        showValue: !isCircular,
        showPercent: isCircular,
        dataLabelColor: isCircular ? "FFFFFF" : color(page.ink),
        dataLabelFormatCode: numberFormat(pts),
        dataLabelPosition: isCircular ? "bestFit" : chartType === "line" ? "t" : "outEnd",
        dataLabelFontBold: true,
        dataLabelFontFace: "Arial",
        dataLabelFontSize: isCircular ? 11 : size,
        chartColors: isCircular ? palette : [color(page.accent)],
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
    x: 840 / 72,
    w: 88 / 72,
    align: "right",
    bold: true,
  });
  slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
  return true;
}
