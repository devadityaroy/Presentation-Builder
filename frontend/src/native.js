import { photoSource, headerArt, embedPhoto } from "./artwork.js";
import { meetingSlide } from "./meetingNative.js";
import { savePowerPoint } from "./powerMotion.js";
import { placement, paints, heatColor, ratio } from "./design.js";
import PowerPoint from "pptxgenjs";
const num = (v) => Number(String(v ?? "").replace(/[₹$,£€% ]/g, "")) || 0;

function tableColumnWidths(grid, totalW) {
  const n = grid[0].length;
  const weights = grid[0].map((_, j) =>
    Math.sqrt(
      Math.min(60, Math.max(5, ...grid.map((r) => String(r[j] ?? "").length))),
    ),
  );
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => Number(((totalW * w) / sum).toFixed(3)));
}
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
          fontFace: size >= 24 && style.font === "serif" ? "Georgia" : "Arial",
          fontSize: size,
          color,
          margin: 0,
          fit: "shrink",
          valign: "middle",
          ...extra,
        });
    };
    const photoPage = v.editorial ? photoSource(p,v) : null;
    if (typeof document !== "undefined" && (t === "title" || (photoPage && (style.layout !== "meeting" || v.trace)))) {
      const { templateSlide } = await import("./templateNative.jsx");
      if (await templateSlide(slide,p,v)) continue;
    }
    const banner = headerArt(p,v);
    if (banner && typeof document !== "undefined") {
      const data = await embedPhoto(banner);
      const img = new Image();
      img.src = data;
      await img.decode();
      slide.addImage({data, x:9.65,y:0.05,w:img.naturalWidth/img.naturalHeight*.46,h:.46,
        sizing:{type:"cover",w:2.85,h:.46},objectName:"Template photo"});
    }
    if (v.editorial) {
      if (await meetingSlide(slide, p, v)) continue;
      const visual = await embedPhoto(photoPage);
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
      const footer = "";
      if (!opening) {
        const round = ["poster","orbit","photo"].includes(layout);
        slide.addShape(round ? "ellipse" : "rect", {
          x:.8,y:.33,w:layout==="horizon"?.42:.14,h:layout==="horizon"?.055:.14,
          fill:{color:highlight},line:{transparency:100},
        });
        text(
          v.section ||
            p.settings.knowledge?.overview?.subject ||
            p.slides[0].title,
          1.34,
          0.24,
          banner ? 8 : 9.6,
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
        const tableHead = ratio("#" + highlight,"#ffffff") >= 4.5 ? "FFFFFF" : "111111";
        const grid = v.matrix,
          n = grid[0].length;
        const max = v.heat
          ? Math.max(
              1,
              ...grid.slice(1).flatMap((r) => r.slice(1, -1).map(Number)),
            )
          : 1;
        text(v.title, 0.8, 0.65, 11.7, 0.88, v.title.length > 55 ? 24 : 30, {
          bold: true,
          color: leadership ? highlight : fg,
        });
        text(
          v.message,
          0.8,
          1.58,
          11.68,
          0.74,
          v.message.length > 160 ? 14 : 17,
          { color: fg, valign: "top" },
        );
        const hasBullets = Boolean(v.bullets?.length);
        if (hasBullets) {
          text(
            v.bullets.slice(0, 3).map((b) => "• " + b).join("\n"),
            0.8,
            2.34,
            11.68,
            0.78,
            13,
            { color: fg, valign: "top", paraSpaceAfter: 4 },
          );
        }
        const pair =
          v.companion?.points?.length &&
          !v.heat &&
          grid.length <= 8 &&
          n <= 5
            ? v.companion
            : null;
        const tableY = hasBullets ? 3.18 : 2.52;
        const maxH = 6.72 - tableY;
        const tableW = pair ? 6.25 : 11.7;
        const rowH = Math.min(0.76, maxH / grid.length);
        const widths = tableColumnWidths(grid, tableW);
        const largest = Math.max(
          ...grid.flat().map((s) => String(s ?? "").length),
        );
        const rows = grid.map((row, i) =>
          row.map((value, j) => {
            const hot = v.heat && i > 0 && j > 0 && j < n - 1;
            const fill = hot
              ? heatColor(Number(value), max).slice(1)
              : !i
                ? highlight : theme.paper.slice(1);
            return {
              text: String(value ?? ""),
              options: {
                fill: { color: fill },
                color: hot ? "041937" : i ? fg : tableHead,
                bold: !i || !j || v.heat,
                align: v.heat ? "center" : j && grid.slice(1).every(row => /^[₹€$£¥+,.%\d –-]+$/.test(row[j])) ? "right" : "left",
              },
            };
          }),
        );
        slide.addTable(rows, {
          x: 0.8,
          y: tableY + Math.max(0, (maxH - grid.length * rowH) * 0.15),
          w: tableW,
          colW: widths,
          rowH,
          autoPage: false,
          fontFace: "Arial",
          fontSize:
            largest > 50 || grid.length > 8 ? 12 : n > 6 || pair ? 13 : 15,
          valign: "middle",
          margin: [3, 8, 3, 8],
          border: { pt: 0.5, color: highlight },
        });
        if (pair) {
          slide.addChart(
            "bar",
            [
              {
                name: pair.name,
                labels: pair.points.map((pt) => pt.label),
                values: pair.points.map((pt) => pt.value),
              },
            ],
            {
              x: 7.25,
              y: tableY,
              w: 5.25,
              h: Math.min(maxH, 3.6),
              barDir: "bar",
              showTitle: true,
              title:
                (pair.name || pair.title || "Series") +
                (pair.category ? " by " + pair.category.toLowerCase() : ""),
              titleColor: fg,
              titleFontSize: 13,
              catAxisLabelFontSize: 11,
              catAxisOrientation: "maxMin",
              catAxisLabelColor: fg,
              valAxisHidden: false,
              valAxisLineShow: false,
              valAxisLabelColor: theme.paper.slice(1),
              valAxisLabelFontSize: 8,
              valGridLine: { style: "none" },
              showLegend: false,
              showValue: true,
              dataLabelColor: fg,
              dataLabelFontSize: 11,
              dataLabelPosition: "outEnd",
              chartColors: [highlight],
            },
          );
        }
        finish();
        continue;
      }
      if (
        ["process", "timeline", "relationships"].includes(t) &&
        v.bullets?.length
      ) {
        text(v.title, 0.8, 0.68, 11.7, 0.9, v.title.length > 55 ? 25 : 31, {
          bold: true,
          color: leadership ? highlight : fg,
        });
        text(v.message, 0.8, 1.65, 11.7, 0.8, 17, { color: fg, valign: "top" });
        const steps = v.bullets.slice(0, 4);
        const gap = 0.22;
        const cardW = (11.7 - gap * (steps.length - 1)) / steps.length;
        steps.forEach((step, idx) => {
          const cx = 0.8 + idx * (cardW + gap);
          slide.addShape("roundRect", {
            x: cx,
            y: 2.75,
            w: cardW,
            h: 3.55,
            rectRadius: 0.08,
            fill: { color: theme.paper.slice(1) },
            line: { color: highlight, width: 1.2 },
          });
          text(String(idx + 1).padStart(2, "0"), cx + 0.22, 2.95, 0.9, 0.5, 22, {
            bold: true,
            color: highlight,
          });
          text(step, cx + 0.22, 3.55, cardW - 0.44, 2.5, 15, {
            color: fg,
            valign: "top",
          });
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
      const vertical = chart && side !== "wide" && !v.bullets?.length;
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
          y: 0.58,
          w: 11.7,
          h: layout === "poster" ? 0.09 : 0.022,
          line: { transparency: 100 },
          fill: { color: fg },
        });
      const tall = paired || (opening && !trace);
      const withKpis = v.kpis?.length && !chart && !trace && t !== "statistic";
      const contentTop = withKpis ? 0.85 : tall ? 1.15 : 0.6;
      text(
        v.title,
        x,
        contentTop,
        w,
        withKpis ? 1.45 : tall ? 2.56 : 1.35,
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
        withKpis ? 2.42 : tall ? 3.83 : 2.05,
        w,
        withKpis ? 1.25 : tall ? 1.5 : 0.93,
        (opening ? 20 : 17) * (v.bodyScale || 1),
        { color: fg, align, valign: tall ? "top" : "middle" },
      );
      if (visual && v.asset?.startsWith("illustration-")) {
        await picture(visualX, 0.76, 5.54, 5.98);
      } else if (visual) {
        let width=5.54, height=5.98;
        if(typeof Image!=="undefined"){
          const img=new Image();
          img.src=visual;
          await img.decode();
          const scale=Math.min(width/img.naturalWidth,height/img.naturalHeight);
          width=img.naturalWidth*scale;
          height=img.naturalHeight*scale;
        }
        slide.addImage({data:visual,x:visualX+(5.54-width)/2,y:(7.5-height)/2,w:width,h:height});
      }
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
        const chartPalette = (
          style.palette || ["#00ebce", "#00bedc", "#009999", "#ec6602", "#f4b860"]
        ).map((c) => c.replace(/^#/, ""));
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
              name: chart.name,
              labels: chart.points.map((x) => x.label),
              values: chart.points.map((x) => x.value),
            },
          ],
          {
            x: vertical ? (reverse ? 0.65 : 5.44) : 0.75,
            y: vertical ? 1 : 3.12,
            w: vertical ? 7.24 : v.bullets?.length ? 7 : 11.7,
            h: vertical ? 5.35 : 3.68,
            ...(chartType === "bar"
              ? {
                  barDir: plot === "flow" ? "col" : "bar",
                  catAxisOrientation: plot === "flow" ? "minMax" : "maxMin",
                }
              : {}),
            ...(chartType === "line"
              ? { lineDataSymbol: "circle", lineDataSymbolSize: 7, lineSize: 2.5 }
              : {}),
            ...(isCircular ? { holeSize: chartType === "doughnut" ? 55 : 0 } : {}),
            showTitle: true,
            title:
              (chart.name || chart.metric || v.title || "Series") +
              (chart.category ? " by " + chart.category.toLowerCase() : ""),
            catAxisLabelFontSize: chart.points.length > 8 ? 11 : 13,
            valAxisHidden: false,
            valAxisLineShow: false,
            valAxisLabelFontSize: isCircular || chartType === "line" ? 10 : 8,
            valGridLine:
              chartType === "line"
                ? { color: "2A3B66", style: "dash" }
                : { style: "none" },
            dataLabelFontBold: true,
            dataLabelFontSize: isCircular ? 11 : 14,
            titleColor: fg,
            titleFontSize: 15,
            showLegend: isCircular,
            legendPos: "b",
            legendColor: fg,
            showValue: !isCircular,
            showPercent: isCircular,
            chartColors: isCircular ? chartPalette : [highlight],
            catAxisLabelColor: fg,
            valAxisLabelColor: fg,
            dataLabelColor: isCircular ? "FFFFFF" : fg,
            dataLabelPosition: isCircular ? "bestFit" : chartType === "line" ? "t" : "outEnd",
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
      if (withKpis) {
        const kpis = v.kpis.slice(0, 3);
        const kw = (w - (kpis.length - 1) * 0.16) / kpis.length;
        kpis.forEach((k, idx) => {
          const kx = x + idx * (kw + 0.16);
          slide.addShape("roundRect", {
            x: kx,
            y: 3.83,
            w: kw,
            h: 0.85,
            rectRadius: 0.08,
            fill: { color: theme.paper.slice(1) },
            line: { color: highlight, width: 1.1 },
          });
          text(String(k.label || "").toUpperCase(), kx + 0.12, 3.90, kw - 0.24, 0.24, 9, {
            color: highlight,
            bold: true,
          });
          text(String(k.value || ""), kx + 0.12, 4.16, kw - 0.24, 0.42, 14, {
            color: fg,
            bold: true,
          });
        });
      }
      if (v.bullets?.length)
        text(
          v.bullets.join("\n"),
          bulletX,
          withKpis ? 4.83 : tall ? 5.42 : 3.22,
          visual ? 5.48 : 12.48 - bulletX,
          withKpis ? 1.94 : tall ? 1.3 : 3.44,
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
      const bullets = v.bullets || [];
      const w = 11.7 / Math.min(4, bullets.length || 1);
      bullets.slice(0, 4).forEach((b, i) => {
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
    } else if (v.bullets?.length)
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
