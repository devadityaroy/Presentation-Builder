import { meetingSlide } from "./meetingNative.js";
import { savePowerPoint } from "./powerMotion.js";
import { placement, paints, heatColor } from "./design.js";
import PowerPoint from "pptxgenjs";
const num = (v) => Number(String(v ?? "").replace(/[₹$,£€% ]/g, "")) || 0;
// Faithful web snapshots and native PowerPoint objects are different export choices.
export async function editable(p, photo, blob = false) {
  const deck = new PowerPoint();
  deck.layout = "LAYOUT_WIDE";
  const style = p.settings.style || {},
    accent = (style.accent || "#e75024").slice(1),
    ink = (style.text || "#212121").slice(1);
  for (const v of p.slides) {
    const slide = deck.addSlide(),
      t = v.type,
      d = p.data[v.d];
    const color = ink;
    slide.background = { color: (style.paper || "#ffffff").slice(1) };
    const text = (value, x, y, w, h, size, extra = {}) => {
      if (value)
        slide.addText(value, {
          x,
          y,
          w,
          h,
          fontFace: "Arial",
          fontSize: size,
          color,
          margin: 0,
          fit: "shrink",
          valign: "middle",
          ...extra,
        });
    };
    if (v.editorial) {
      if (await meetingSlide(slide, p, v)) continue;
      const visual =
        (t === "opening" || t === "closing" || t === "image") &&
        p.settings.corpus.assets[v.asset];
      const opening = t === "opening" || t === "closing";
      const face = style.font === "serif" ? "Georgia" : "Arial";
      const { layout, side, plot } = placement(style, v);
      const theme = paints(style, v),
        fg = theme.ink.slice(1),
        highlight = theme.accent.slice(1);
      slide.background = { color: theme.paper.slice(1) };
      const leadership = style.adaptive && style.name === "Leadership";
      const chart = t === "chart" && v.chart;
      const page = p.slides.indexOf(v) + 1;
      const footer =
        v.sourceLine?.length > (opening ? 58 : 96)
          ? v.sourceLine.split(" / ")[0] + " · See speaker notes"
          : v.sourceLine;
      if (!opening) {
        text(
          v.section ||
            p.settings.knowledge?.overview?.subject ||
            p.slides[0].title,
          0.8,
          0.24,
          10,
          0.3,
          11,
          { color: fg, bold: true },
        );
      }
      text(
        String(page).padStart(2, "0") +
          " / " +
          String(p.slides.length).padStart(2, "0"),
        11.2,
        6.92,
        1.32,
        0.32,
        10,
        { align: "right", color: fg },
      );
      const picture = async (x, y, w, h) => {
        let ratio = w / h;
        if (typeof Image !== "undefined") {
          const im = new Image();
          im.src = visual;
          await im.decode();
          ratio = im.naturalWidth / im.naturalHeight;
        }
        slide.addImage({
          data: visual,
          x,
          y,
          w: ratio * h,
          h,
          sizing: { type: "cover", w, h },
        });
      };
      const finish = (x = 0.8, width = 10.15) => {
        text(footer, x, 6.92, width, 0.32, 9, { color: fg });
        slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
      };
      if (t === "table" && v.matrix?.length) {
        const grid = v.matrix,
          n = grid[0].length;
        const max = v.heat
          ? Math.max(
              1,
              ...grid.slice(1).flatMap((r) => r.slice(1, -1).map(Number)),
            )
          : 1;
        text(v.title, 0.8, 0.72, 11.7, 0.97, v.title.length > 55 ? 25 : 31, {
          bold: true,
          color: leadership ? highlight : fg,
        });
        text(
          v.message,
          0.8,
          1.78,
          11.68,
          0.86,
          v.message.length > 160 ? 15 : 18,
          { color: fg, valign: "top" },
        );
        const rowH = Math.min(0.8, 3.76 / grid.length);
        const widths =
          n === 2
            ? [6.9, 4.8]
            : n === 3
              ? [2.75, 6.2, 2.75]
              : n === 4
                ? [1.8, 2.75, 3.15, 4]
                : undefined;
        const largest = Math.max(...grid.flat().map((s) => String(s).length));
        const rows = grid.map((row, i) =>
          row.map((value, j) => {
            const hot = v.heat && i > 0 && j > 0 && j < n - 1;
            const fill = hot
              ? heatColor(Number(value), max).slice(1)
              : !i
                ? "007979"
                : i % 2
                  ? "17234B"
                  : "10193C";
            return {
              text: String(value),
              options: {
                fill: { color: fill },
                color: hot ? "041937" : "FFFFFF",
                bold: !i || !j || v.heat,
                align: v.heat || (j === n - 1 && n === 2) ? "center" : "left",
              },
            };
          }),
        );
        slide.addTable(rows, {
          x: 0.8,
          y: 2.88 + (3.76 - grid.length * rowH) * 0.25,
          w: 11.7,
          colW: widths,
          rowH,
          autoPage: false,
          fontFace: "Arial",
          fontSize: largest > 50 || grid.length > 8 ? 13 : n > 10 ? 14 : 16,
          valign: "middle",
          margin: [0.035, 0.12, 0.035, 0.12],
          border: { pt: 0.65, color: "3D5070" },
        });
        finish();
        continue;
      }
      if (leadership && visual && v.bullets.length && v.bullets.length <= 4) {
        const end = t === "closing",
          x = end ? 5.94 : 0.8,
          w = end ? 6.56 : 6.75;
        if (end) await picture(0, 0, 5.26, 7.5);
        else await picture(8.05, 0.72, 4.48, 5.97);
        text(v.title, x, 0.76, w, 1.31, v.title.length > 45 ? 25 : 29, {
          bold: true,
          color: highlight,
          valign: "bottom",
        });
        text(v.message, x, 2.33, w, 1.17, v.message.length > 100 ? 16 : 19, {
          color: fg,
          valign: "top",
        });
        const step = 3.25 / Math.max(3, v.bullets.length);
        v.bullets.forEach((line, i) => {
          const y = 3.55 + i * step;
          text(String(i + 1).padStart(2, "0"), x, y, 0.43, step - 0.04, 15, {
            color: highlight,
            bold: true,
            valign: "top",
          });
          text(
            line,
            x + 0.54,
            y,
            w - 0.54,
            step - 0.04,
            line.length > 92 ? 14 : 16,
            { color: fg, valign: "top" },
          );
        });
        finish(x, end ? 5.02 : 10.1);
        continue;
      }
      if (leadership && visual && opening && !v.bullets.length) {
        await picture(0, 0, 5.38, 7.5);
        text(v.title, 6.1, 1.05, 6.45, 2.45, v.title.length > 40 ? 32 : 41, {
          color: highlight,
          bold: true,
          valign: "bottom",
        });
        text(
          v.message,
          6.12,
          3.88,
          6.35,
          2.22,
          v.message.length > 95 ? 18 : 23,
          { color: fg, valign: "top" },
        );
        text(footer, 6.12, 6.92, 4.98, 0.32, 9, { color: fg });
        slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
        continue;
      }
      if (leadership && t === "statistic" && !v.bullets.length && !v.dots) {
        text(
          v.emphasis,
          0.78,
          2.35,
          5.38,
          2.35,
          v.emphasis.length > 6 ? 76 : 92,
          { bold: true, color: highlight },
        );
        text(v.title, 6.45, 1.5, 6, 1.73, 33, {
          bold: true,
          color: fg,
          valign: "bottom",
        });
        text(v.message, 6.46, 3.56, 5.86, 2.4, 19, {
          color: fg,
          valign: "top",
        });
        text(footer, 0.8, 6.92, 10.15, 0.32, 10, { color: fg });
        slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
        continue;
      }
      const vertical = chart && side !== "wide" && !v.bullets.length;
      const reverse = vertical
        ? side === "left"
        : ["split", "arch", "frame"].includes(layout);
      const trace = t === "opening" && !visual && v.trace;
      const paired =
        visual ||
        vertical ||
        (trace && ["split", "arch", "frame", "stripe"].includes(layout));
      const x = paired && reverse ? (vertical ? 8.4 : 7.07) : 0.8;
      const w = paired ? (vertical ? 4.15 : 5.48) : 11.7;
      const centered = ["frame", "orbit"].includes(layout) && !paired;
      const align = v.align || (centered ? "center" : "left");
      const visualX = reverse ? 0.72 : 7.06;
      if (layout === "frame")
        slide.addShape("rect", {
          x: 0.25,
          y: 0.25,
          w: 12.83,
          h: 7,
          line: { color: fg, width: 1 },
          fill: { transparency: 100 },
        });
      if (layout === "stripe")
        slide.addShape("rect", {
          x: 0,
          y: 0,
          w: 0.29,
          h: 7.5,
          line: { transparency: 100 },
          fill: { color: highlight },
        });
      if (["poster", "grid", "horizon"].includes(layout))
        slide.addShape("rect", {
          x: 0.8,
          y: 0.42,
          w: 11.7,
          h: layout === "poster" ? 0.09 : 0.022,
          line: { transparency: 100 },
          fill: { color: fg },
        });
      const tall = paired || (opening && !trace);
      text(
        v.title,
        x,
        tall ? 1.15 : 0.6,
        w,
        tall ? 2.56 : 1.35,
        (tall ? (paired ? 33 : 45) : 30) * (v.titleScale || 1),
        {
          fontFace: face,
          color: fg,
          bold: style.font !== "serif",
          valign: tall ? "bottom" : "middle",
          italic: t === "closing" && style.font === "serif",
          align,
        },
      );
      text(
        v.message,
        x,
        tall ? 3.83 : 2.05,
        w,
        tall ? 1.5 : 0.93,
        (opening ? 20 : 17) * (v.bodyScale || 1),
        { color: fg, align, valign: tall ? "top" : "middle" },
      );
      if (visual)
        slide.addImage({
          data: visual,
          x: visualX,
          y: 0.65,
          w: 5.54,
          h: 6.15,
          sizing: { type: "contain", w: 5.54, h: 6.15 },
        });
      if (trace)
        slide.addChart(
          "line",
          [
            {
              name: trace.label,
              labels: trace.values.map((_, i) => String(i)),
              values: trace.values,
            },
          ],
          {
            x: paired ? visualX : 0.8,
            y: paired ? 1.72 : 3.25,
            w: paired ? 5.55 : 11.7,
            h: 3.29,
            showTitle: true,
            title: trace.label,
            titleColor: fg,
            titleFontSize: 14,
            chartColors: [fg],
            showLegend: false,
            catAxisHidden: true,
            valAxisHidden: true,
            lineDataSymbol: "none",
            lineSize: 2,
            showValue: false,
            catAxisLabelColor: fg,
            valAxisLabelColor: fg,
            valGridLine: { style: "none" },
          },
        );
      if (chart) {
        slide.addChart(
          "bar",
          [
            {
              name: chart.name,
              labels: chart.points.map((x) => x.label),
              values: chart.points.map((x) => x.value),
            },
          ],
          {
            x: vertical ? (reverse ? 0.65 : 5.44) : 0.75,
            y: vertical ? 1 : 3.12,
            w: vertical ? 7.24 : v.bullets.length ? 7 : 11.7,
            h: vertical ? 5.35 : 3.68,
            barDir: plot === "flow" ? "col" : "bar",
            showTitle: true,
            title: chart.name + " by " + chart.category.toLowerCase(),
            catAxisLabelFontSize: chart.points.length > 8 ? 11 : 13,
            catAxisOrientation: plot === "flow" ? "minMax" : "maxMin",
            valAxisHidden: true,
            valGridLine: { style: "none" },
            dataLabelFontBold: true,
            dataLabelFontSize: 14,

            titleColor: fg,
            titleFontSize: 15,
            showLegend: false,
            showValue: true,
            chartColors: [highlight],
            catAxisLabelColor: fg,
            valAxisLabelColor: fg,
            dataLabelColor: fg,
            dataLabelPosition: "outEnd",
            dataLabelFormatCode:
              chart.points[0].unit === "%"
                ? '0.##"%"'
                : (chart.points[0].unit
                    ? '"' + chart.points[0].unit + '"'
                    : "") + "#,##0.##",
          },
        );
      }
      const matrix =
        t === "statistic" &&
        v.dots?.total > 0 &&
        v.dots.total <= 120 &&
        v.emphasis === String(v.dots.value) &&
        !v.bullets.length;
      if (matrix) {
        for (let i = 0; i < v.dots.total; i++)
          slide.addShape("ellipse", {
            x: 8.3 + (i % 10) * 0.31,
            y: 3.25 + Math.floor(i / 10) * 0.28,
            w: 0.215,
            h: 0.215,
            line: { transparency: 100 },
            fill: {
              color: i < v.dots.value ? highlight : fg,
              transparency: i < v.dots.value ? 0 : 85,
            },
          });
      }
      if (t === "statistic")
        text(
          v.emphasis,
          0.82,
          3.15,
          matrix || v.bullets.length ? 5 : 11.6,
          2.7,
          matrix ? 84 : 54,
          {
            color: highlight,
            bold: true,
            align,
          },
        );
      const bulletX = chart ? 8.12 : t === "statistic" ? 6.1 : x;
      if (v.bullets.length)
        text(
          v.bullets.join("\n"),
          bulletX,
          tall ? 5.42 : 3.22,
          visual ? 5.48 : 12.48 - bulletX,
          tall ? 1.3 : 3.44,
          17,
          { color: fg, paraSpaceAfter: 10 },
        );
      text(footer, 0.85, 6.94, 10.15, 0.32, 10, { color: fg });
      slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
      continue;
    }
    const illustrated = t === "title" || t === "image";
    if (illustrated && photo) {
      const path = await photo(v);
      if (path)
        slide.addImage({
          data: path,
          x: 7.55,
          y: 0,
          w: 5.79,
          h: 7.5,
          sizing: { type: "cover", w: 5.79, h: 7.5 },
        });
    }
    slide.addShape("rect", {
      x: 0.76,
      y: 0.68,
      w: 1.05,
      h: 0.07,
      fill: { color: accent },
      line: { transparency: 100 },
    });
    text(
      v.title,
      0.75,
      illustrated ? 1.3 : 0.95,
      illustrated ? 6.25 : 11.8,
      illustrated ? 2.65 : 1.1,
      illustrated ? 44 : 32,
      {
        bold: style.font !== "serif",
        fontFace: style.font === "serif" ? "Georgia" : "Arial",
      },
    );
    text(
      v.message,
      0.75,
      illustrated ? 4.05 : 2.1,
      illustrated ? 6.25 : 11.8,
      illustrated ? 1.45 : 0.85,
      18,
    );
    if (t === "diagram") {
      const w = 11.7 / Math.min(4, v.bullets.length || 1);
      v.bullets.slice(0, 4).forEach((b, i) => {
        slide.addShape("chevron", {
          x: 0.75 + i * w,
          y: 3.5,
          w: w - 0.06,
          h: 1.95,
          fill: { color: accent, transparency: 85 },
          line: { color: accent },
        });
        text(b, 1.05 + i * w, 3.6, w - 0.72, 1.75, 16, { align: "center" });
      });
    } else if (v.bullets.length)
      text(
        v.bullets.join("\n"),
        0.75,
        illustrated ? 5.6 : 3.2,
        illustrated ? 6 : 11.75,
        illustrated ? 1.3 : 3.3,
        18,
        { bullet: true, paraSpaceAfter: 10 },
      );
    if (d) {
      const selected = d.rows.slice((v.start || 1) - 1, +v.end || undefined);
      const rows = selected.filter(
        (r) => !/^(grand )?total$/i.test(String(r[0]).trim()),
      );
      const j = v.y[0];
      if (t === "table")
        slide.addTable(
          [d.cols, ...selected.slice(0, 7)].map((r) => r.map(String)),
          {
            x: 0.75,
            y: 3,
            w: 11.8,
            h: 3.8,
            fontSize: 13,
            color,
            border: { color: accent, pt: 0.4 },
            autoPage: false,
          },
        );
      if (t === "kpi") {
        const values = rows
          .map((r) => r[j])
          .filter((x) => x != null && String(x).trim() !== "")
          .map(num);
        const value =
          values.reduce((a, b) => a + b, 0) /
          (v.stat === "mean" ? values.length || 1 : 1);
        text(
          Number(value.toFixed(3)).toLocaleString("en-US"),
          0.75,
          3,
          11.8,
          3,
          84,
          { color: accent },
        );
      }
      if (["line", "area", "bar", "stacked", "pie", "donut"].includes(t)) {
        if (!rows.length || !v.y.length)
          throw Error("Select a series and at least one row for " + v.title);
        const series = (["pie", "donut"].includes(t) ? [j] : v.y).map((k) => ({
          name: d.cols[k],
          labels: rows.map((r) => String(r[v.x])),
          values: rows.map((r) => num(r[k])),
        }));
        slide.addChart({ donut: "doughnut", stacked: "bar" }[t] || t, series, {
          x: 0.6,
          y: 3,
          w: 12,
          h: 4.1,
          barDir: "col",
          barGrouping: t === "stacked" ? "stacked" : "clustered",
          showLegend: v.legend !== false,
          showValue: !!v.labels,
          legendColor: ink,
          catAxisLabelColor: ink,
          valAxisLabelColor: ink,
          chartColors: (v.colors || style.palette || ["#12684f"]).map((x) =>
            x.slice(1),
          ),
          showCatAxisTitle: !!v.axisX,
          catAxisTitle: v.axisX,
          showValAxisTitle: !!v.axisY,
          valAxisTitle: v.axisY,
        });
      }
    }
    slide.addNotes(v.notes || "");
  }
  return blob
    ? deck.write({ outputType: "nodebuffer" })
    : savePowerPoint(deck, p, "AutoDeck-editable.pptx");
}
