import { meetingLayout } from "./meeting.js";
import React from "react";
import { Cover, themes, tokens } from "./Library";
import { photoSource, headerArt } from "./artwork.js";
import "./editorial.css";
import { placement } from "./design";

import { paints } from "./design";
export { ratio } from "./design";
export const layouts = [
  "opening",
  "statement",
  "essay",
  "statistic",
  "chart",
  "table",
  "image",
  "timeline",
  "process",
  "relationships",
  "comparison",
  "closing",
];
export function choices(v) {
  return layouts.filter(
    (t) =>
      t === v.type ||
      !(
        (t === "chart" && !v.chart) ||
        (t === "table" && !v.matrix) ||
        (t === "image" && !v.asset) ||
        (t === "statistic" && !v.emphasis)
      ),
  );
}
import { heatColor } from "./design";
function EvidenceTable({ v }) {
  const max = Math.max(
    1,
    ...v.matrix.slice(1).flatMap((r) => r.slice(1, -1).map(Number)),
  );
  return (
    <table
      className={"report-table" + (v.heat ? " heat" : "")}
      data-visual="table"
    >
      <tbody>
        {v.matrix.map((row, i) => (
          <tr key={i} style={{ "--j": i }}>
            {row.map((str, j) => {
              const paint =
                v.heat && i > 0 && j > 0 && j < row.length - 1
                  ? heatColor(Number(str), max)
                  : null;
              return (
                <td
                  key={j}
                  style={
                    paint ? { background: paint, color: "#041937" } : undefined
                  }
                >
                  <div data-copy>{str}</div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function tickVisible(points, i, available, key) {
  if (i === 0 || i === points.length - 1) return true;
  const longest = Math.max(...points.map(p=>String(p[key]).length));
  const stride = Math.max(1,Math.ceil((longest * 8 + 12) * points.length / available));
  return i % stride === 0 && points.length - 1 - i >= stride;
}
function Flow({ chart }) {
  const points = chart.points,
    values = points.map((p) => p.value),
    min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const y = (n) => 18 + ((max - n) / (max - min || 1)) * 190;
  const w = 560 / points.length;
  return (
    <div className="ed-flow" data-visual="chart" data-check>
      <div className="ed-axis">
        <span>{chart.category}</span>
        <span>{chart.name}</span>
      </div>
      <svg viewBox="-62 0 646 254" role="img" aria-label={chart.name}>
        {[max, min, 0]
          .filter((n, i, a) => a.indexOf(n) === i)
          .map((n) => (
            <g key={n}>
              <text
                x="0"
                y={y(n) + 4}
                fontSize="14"
                fill="currentColor"
                textAnchor="end"
              >
                {Math.abs(n) > 999
                  ? (n / 1000).toFixed(1) + "k"
                  : Number(n.toFixed(1))}
              </text>
              <line
                x1="10"
                x2="570"
                y1={y(n)}
                y2={y(n)}
                stroke="currentColor"
                opacity=".2"
                strokeDasharray="3 4"
              />
            </g>
          ))}
        <line
          x1="10"
          x2="570"
          y1={y(0)}
          y2={y(0)}
          stroke="currentColor"
          strokeWidth="1"
        />
        {points.map((p, j) => (
          <g key={j} style={{ "--j": j }}>
            <title>{p.label + " · " + p.display}</title>
            <rect
              x={10 + w * (j + 0.16)}
              y={Math.min(y(0), y(p.value))}
              width={w * 0.68}
              height={Math.abs(y(p.value) - y(0))}
              fill={p.value < 0 ? "var(--fg)" : "var(--ink)"}
              opacity={p.value < 0 ? 0.7 : 1}
              style={{ transformOrigin: p.value < 0 ? "top" : "bottom" }}
            />
            <text
              x={10 + w * (j + 0.5)}
              y="241"
              fill="currentColor"
              textAnchor="middle"
              fontSize={points.length > 10 ? 14 : 16}
            >
              {tickVisible(points, j, 560, "label") ? p.label : ""}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
const PIE_PALETTE = [
  "#00ebce",
  "#00bedc",
  "#009999",
  "#ec6602",
  "#f4b860",
  "#7b61ff",
];

function PieChartSvg({ chart, donut, accent }) {
  const points = chart.points.filter((p) => p.value > 0);
  const total = points.reduce((s, p) => s + p.value, 0) || 1;
  const cx = 135,
    cy = 124,
    r = 96,
    ir = donut ? 54 : 0;
  let angle = -Math.PI / 2;
  const slices = points.map((p, i) => {
    const frac = p.value / total;
    const sweep = frac * Math.PI * 2;
    const a1 = angle;
    const a2 = angle + sweep;
    angle = a2;
    const large = sweep > Math.PI ? 1 : 0;
    const x1 = cx + r * Math.cos(a1),
      y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2),
      y2 = cy + r * Math.sin(a2);
    const ix1 = cx + ir * Math.cos(a2),
      iy1 = cy + ir * Math.sin(a2);
    const ix2 = cx + ir * Math.cos(a1),
      iy2 = cy + ir * Math.sin(a1);
    const d = ir
      ? `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${large} 0 ${ix2} ${iy2} Z`
      : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
    return {
      ...p,
      d,
      pct: Math.round(frac * 100),
      color: i === 0 && accent ? accent : PIE_PALETTE[i % PIE_PALETTE.length],
    };
  });
  return (
    <div className="ed-pie" data-visual="chart" data-check>
      <div className="ed-axis">
        <span>{chart.category}</span>
        <span>{chart.name}</span>
      </div>
      <div className="ed-pie-wrap">
        <svg viewBox="0 0 270 248" role="img" aria-label={chart.name}>
          {slices.map((s, j) => (
            <path key={j} d={s.d} fill={s.color} stroke="var(--paper)" strokeWidth="2">
              <title>{`${s.label}: ${s.display} (${s.pct}%)`}</title>
            </path>
          ))}
          {donut && (
            <text x={cx} y={cy + 6} textAnchor="middle" fill="currentColor" fontSize="16" fontWeight="700">
              {points.length} groups
            </text>
          )}
        </svg>
        <div className="ed-pie-legend">
          {slices.map((s, j) => (
            <div className="ed-pie-row" key={j}>
              <i style={{ background: s.color }} />
              <span data-copy>{s.label}</span>
              <b data-copy>{s.display} ({s.pct}%)</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function LineChartSvg({ chart, accent }) {
  const points = chart.points;
  const values = points.map((p) => p.value);
  const min = Math.min(...values),
    max = Math.max(...values);
  const padMin = min === max ? min - 1 : min;
  const span = max - padMin || 1;
  const x = (i) => 50 + (points.length > 1 ? (i * 490) / (points.length - 1) : 245);
  const y = (v) => 200 - ((v - padMin) / span) * 165;
  const pts = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${x(0).toFixed(1)},210 ${pts} ${x(points.length - 1).toFixed(1)},210`;
  return (
    <div className="ed-flow" data-visual="chart" data-check>
      <div className="ed-axis">
        <span>{chart.category}</span>
        <span>{chart.name}</span>
      </div>
      <svg viewBox="-35 0 660 250" role="img" aria-label={chart.name}>
        {[max, (max + padMin) / 2, padMin].map((n, k) => (
          <g key={k}>
            <text x="42" y={y(n) + 4} fontSize="13" fill="currentColor" textAnchor="end">
              {Math.abs(n) > 999 ? (n / 1000).toFixed(1) + "k" : Number(n.toFixed(1))}
            </text>
            <line x1="50" x2="555" y1={y(n)} y2={y(n)} stroke="currentColor" opacity=".2" strokeDasharray="3 4" />
          </g>
        ))}
        <polygon points={area} fill={accent || "var(--ink)"} opacity="0.16" />
        <polyline fill="none" stroke={accent || "var(--ink)"} strokeWidth="3.5" points={pts} />
        {points.map((p, i) => (
          <g key={i}>
            <title>{p.label} · {p.display}</title>
            <circle cx={x(i)} cy={y(p.value)} r="5.5" fill={accent || "var(--ink)"} stroke="var(--paper)" strokeWidth="1.5" />
            <text x={x(i)} y={Math.max(16, y(p.value) - 10)} fontSize="12" fontWeight="700" fill="currentColor" textAnchor="middle">
              {tickVisible(points, i, 490, "display") ? p.display : ""}
            </text>
            <text x={x(i)} y="236" fontSize="13" fill="currentColor" textAnchor="middle">
              {tickVisible(points, i, 490, "label") ? p.label : ""}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Bars({ chart, plot, accent }) {
  if (plot === "flow") return <Flow chart={chart} />;
  if (plot === "line") return <LineChartSvg chart={chart} accent={accent} />;
  if ((plot === "pie" || plot === "donut") && chart.points.every((p) => p.value > 0))
    return <PieChartSvg chart={chart} donut={plot === "donut"} accent={accent} />;
  const { points, name, category } = chart;
  const min = Math.min(0, ...points.map((p) => p.value)),
    max = Math.max(0, ...points.map((p) => p.value)),
    span = max - min || 1;
  return (
    <div className="ed-chart" data-visual="chart" data-check>
      <div className="ed-axis">
        <span>{category}</span>
        <span>{name}</span>
      </div>
      {points.map(({ label, value, display }, j) => (
        <div className="ed-bar" key={j} style={{ "--j": j }}>
          <span data-copy>{label}</span>
          <svg
            viewBox="0 0 100 6"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              x1={(-100 * min) / span}
              x2={(-100 * min) / span}
              y1="0"
              y2="6"
              stroke="currentColor"
              strokeWidth=".28"
            />
            {plot === "dot" ? (
              <g>
                <line
                  x1="0"
                  x2="100"
                  y1="3"
                  y2="3"
                  stroke="currentColor"
                  opacity=".25"
                  strokeWidth=".22"
                />
                <ellipse
                  fill="var(--ink)"
                  cx={(100 * (value - min)) / span}
                  cy="3"
                  rx="1.7"
                  ry="1.7"
                />
              </g>
            ) : (
              <rect
                fill={accent}
                x={(100 * (Math.min(value, 0) - min)) / span}
                y="1"
                height="4"
                width={(100 * Math.abs(value)) / span}
                style={{ transformOrigin: value < 0 ? "right" : "left" }}
              />
            )}
          </svg>
          <b data-copy>
            {/^[-+]?\d{4,}$/.test(display) && Number.isSafeInteger(value)
              ? value.toLocaleString("en-US")
              : display}
          </b>
        </div>
      ))}
    </div>
  );
}
function Sequence({ v }) {
  const points = v.bullets;
  return (
    <div className="ed-list" data-visual="sequence" data-check>
      {points.map((s, i) => (
        <div className="ed-point" key={i} style={{ "--j": i }}>
          {["process", "timeline", "relationships"].includes(v.type) && (
            <svg
              viewBox="0 0 200 32"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d={
                  v.type === "relationships"
                    ? "M100 32 V1 H200 M0 1 H100"
                    : i === points.length - 1
                      ? "M0 16 H10"
                      : "M0 16 H200"
                }
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              {v.type === "process" && i + 1 < points.length && (
                <path
                  d="M184 8 L195 16 184 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              )}
              {v.type !== "relationships" && (
                <circle cx="8" cy="16" r="5" fill="currentColor" />
              )}
            </svg>
          )}
          {v.type === "process" && <b>{String(i + 1).padStart(2, "0")}</b>}
          <span data-copy>{s}</span>
        </div>
      ))}
    </div>
  );
}
function Trace({ trace }) {
  const { values, start, end, label } = trace;
  const low = values.reduce((a, b) => Math.min(a, b)),
    high = values.reduce((a, b) => Math.max(a, b));
  const path = values
    .map(
      (n, i) =>
        (i ? "L" : "M") +
        ((i * 1000) / (values.length - 1)).toFixed(2) +
        " " +
        (124 - (112 * (n - low)) / (high - low || 1)).toFixed(2),
    )
    .join(" ");
  return (
    <div className="ed-trace" data-visual="trace">
      <div>
        <span>{label}</span>
        <span>
          {start} → {end}
        </span>
      </div>
      <svg
        viewBox="0 0 1000 136"
        preserveAspectRatio="none"
        aria-label={label}
        role="img"
      >
        <path d={path + " L1000 136 H0 Z"} fill="currentColor" opacity=".075" />
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="2.2"
          pathLength="1"
        />
      </svg>
    </div>
  );
}
// An abstract print motif for text covers. Only labeled plots encode data.
function Imprint({ t }) {
  const lines = t.rhythm || 9;
  return (
    <svg className="imprint" viewBox="0 0 340 340" aria-hidden="true">
      {Array.from({ length: lines + 7 }, (_, j) => {
        const a = j / (lines + 6);
        const angle = (t.edition || 0) * 11;
        if (t.layout === "orbit")
          return (
            <ellipse
              key={j}
              cx="170"
              cy="170"
              rx={148 - a * 95}
              ry="145"
              transform={"rotate(" + (a * 115 + angle) + " 170 170)"}
            />
          );
        if (t.layout === "arch")
          return (
            <path
              key={j}
              d={
                "M" +
                (15 + j * 7) +
                " 328 V168 a" +
                (155 - j * 7) +
                " " +
                (155 - j * 7) +
                " 0 0 1 " +
                (310 - 14 * j) +
                " 0 V328"
              }
            />
          );
        if (["split", "stripe", "grid"].includes(t.layout))
          return (
            <path
              key={j}
              d={"M" + (12 + a * 215) + " 306 L" + (105 + a * 215) + " 34"}
              strokeWidth={3 + 6 * a}
            />
          );
        return (
          <path
            key={j}
            d={
              "M0 " +
              (100 + 165 * a) +
              " Q 90 " +
              (-130 + 530 * a) +
              " 175 175 T 340 " +
              (65 + 210 * a)
            }
          />
        );
      })}
    </svg>
  );
}
const position = ({ x, y, w, h }) => ({
  position: "absolute",
  left: x / 9.6 + "%",
  top: y / 5.4 + "%",
  width: w / 9.6 + "%",
  height: h / 5.4 + "%",
});

function Meeting({ page, scene, v, banner }) {
  const { paper, ink, accent, texts, image, table, chart, footerX = 32 } = page;
  return (
    <div
      className={"editorial meeting" + scene}
      style={{
        "--paper": paper,
        "--fg": ink,
        "--ink": accent,
        "--fit": v.fit || 1,
        "--speed": v.motion === "restrained" ? "0.38s" : "0.75s",
      }}
      data-ink={ink}
      data-paper={paper}
    >
      {banner && <img className="header-art" alt="" src={banner} />}
      <div className="ed-body" data-check>
        {image && (
          <img
            src={image.data}
            data-visual="photo"
            data-bleed={image.bleed || undefined}
            style={{
              ...position(image),
              objectFit: image.cover ? "cover" : "contain",
            }}
            alt={v.title}
          />
        )}
        <div className="ed-lead">
          {texts.map((item, i) => {
            const Tag =
              item.tag === "h2" ? "h2" : item.tag === "p" ? "p" : "div";
            return (
              <Tag
                key={i}
                data-copy
                style={{
                  ...position(item),
                  "--j": i,
                  fontSize: item.size / 9.6 + "cqw",
                  fontWeight: item.bold ? 700 : 400,
                  color: item.color,
                  background: item.fill,
                  textAlign: item.align,
                  ...(item.fill || item.tag === "stat"
                    ? {
                        display: "flex",
                        alignItems: "center",
                        paddingInline: item.fill ? "1cqw" : 0,
                      }
                    : {}),
                }}
              >
                {item.value}
              </Tag>
            );
          })}
        </div>
        {table && (
          <table
            className="meeting-table"
            data-visual="table"
            style={{ ...position(table), fontSize: table.size / 9.6 + "cqw" }}
          >
            <colgroup>
              {table.widths.map((w, j) => (
                <col key={j} style={{ width: (w / table.w) * 100 + "%" }} />
              ))}
            </colgroup>
            <tbody>
              {table.cells.map((row, i) => (
                <tr
                  key={i}
                  style={{ height: table.heights[i] / 9.6 + "cqw", "--j": i }}
                >
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      style={{
                        color: cell.color,
                        background: cell.fill,
                        fontWeight: cell.bold ? 700 : 400,
                        textAlign: cell.align,
                      }}
                    >
                      <div data-copy>{cell.value}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {page.kpis?.length > 0 && (
          <div className="meeting-kpis">
            {page.kpis.map((k, idx) => (
              <div
                key={idx}
                className="meeting-kpi-card"
                style={{ ...position(k), borderColor: accent }}
              >
                <small style={{ color: accent }}>{k.label}</small>
                <strong data-copy style={{fontSize:Math.min(2.8, 18 / Math.max(1,String(k.value).length))+"cqw"}}>{k.value}</strong>
              </div>
            ))}
          </div>
        )}
        {chart && (
          <div
            className="meeting-chart"
            data-visual="chart"
            data-check
            style={{
              ...position(chart),
              "--rows": chart.data.points.length,
              "--labelSize":
                chart.data.points.length > 8 || chart.h < 240
                  ? "1.25cqw"
                  : "1.4cqw",
            }}
          >
            <Bars chart={chart.data} plot={chart.plot} accent={accent} />
          </div>
        )}
      </div>
      <div className="ed-foot" style={{ left: footerX / 9.6 + "%", justifyContent: "flex-end", width: "auto", right: "3.2%" }}>
        <b>Page {page.page}</b>
      </div>
    </div>
  );
}

export function Editorial({ p, v, play }) {
  const t = p.settings.style || themes[0],
    type = v.type,
    cover = type === "opening",
    end = type === "closing";
  const meeting = meetingLayout(p, v);
  if (meeting)
    return (
      <Meeting
        page={meeting}
        banner={headerArt(p,v)}
        v={v}
        scene={play && v.motion !== "none" ? " ed-live" : ""}
      />
    );
  const { layout, plot, side, compact: dense } = placement(t, v);
  const { paper, ink, accent } = paints(t, v);
  const pic = photoSource(p,v);
  const banner = headerArt(p,v);
  const count = p.previewCount || p.slides.length || p.settings.outline?.length;
  const n = (p.previewCount && v.number) || p.slides.indexOf(v) + 1 || v.number;
  // Keep source pages and diagrams legible. Crop only decorative photography.
  const decorative = !v.asset || v.asset.startsWith("illustration-") || v.asset.startsWith("upload-");
  if (pic && decorative && (cover || end || type === "image") && (layout !== "meeting" || v.trace)) {
    return <Cover t={layout === "meeting" ? {...t,layout:"split"} : t} slide={v} src={pic} title={v.title} sub={v.message}
        folio={String(n).padStart(2,"0") + "　 /　 " + String(count).padStart(2,"0")}
        play={play && v.motion !== "none"}>
      {cover && v.trace ? <Trace trace={v.trace}/> : null}
    </Cover>;
  }
  const compact = v.fit || 1;
  const imprint =
    cover &&
    !pic &&
    !v.trace &&
    !v.bullets.length &&
    v.title.length < 72 &&
    v.message.length < 160;
  const titleSize =
    (cover || end || type === "statement"
      ? pic ||
        imprint ||
        (cover &&
          v.trace &&
          ["split", "stripe", "arch", "frame"].includes(layout))
        ? 6.2
        : 8.4
      : type === "statistic"
        ? 4.2
        : 5.2) *
    (t.font === "sans" ? 0.88 : 1) *
    (v.title.length > 73 ? 0.69 : v.title.length > 45 ? 0.8 : 1);
  const visual =
    (type === "chart" && v.chart) || (type === "statistic" && v.emphasis);
  const matrix =
    type === "statistic" &&
    v.dots?.total > 0 &&
    v.dots.total <= 144 &&
    !v.bullets.length &&
    v.emphasis === String(v.dots.value);
  const scene = play && v.motion !== "none" ? " ed-live" : "";
  return (
    <div
      className={
        "editorial ed-" +
        type +
        scene +
        (pic ? " ed-photo" : "") +
        (t.adaptive ? " adaptive-layout" : "") +
        (t.adaptive && t.name === "Leadership" ? " leadership" : "") +
        (pic && v.asset?.startsWith("illustration-")
          ? " ed-illustrated" +
            (v.asset === "illustration-interior" ? " ed-reverse" : "")
          : "") +
        (matrix ? " ed-matrix" : "") +
        (t.adaptive &&
        type === "statistic" &&
        v.emphasis?.length >= 8 &&
        v.emphasis.length <= 18 &&
        !v.bullets.length
          ? " ed-spotlight"
          : "") +
        (end && v.title.length < 34 ? " short-end" : "") +
        (v.bullets.length ? " has-points" : "") +
        (v.alternate ? " ed-alt" : "") +
        " form-" +
        layout +
        " place-" +
        side +
        (dense ? " ed-dense" : "") +
        (imprint ? " with-imprint" : "") +
        (v.trace ? " with-trace" : "") +
        (v.align ? " align-" + v.align : "") +
        (plot === "dot" ? " ed-dot" : "") +
        (plot === "flow" ? " ed-waterfall" : "")
      }
      style={{
        ...tokens(t),
        "--paper": paper,
        "--fg": ink,
        "--ink": accent,
        "--fit": compact,
        "--titleScale": v.titleScale || 1,
        "--bodyScale": v.bodyScale || 1,
        "--headline": titleSize * (v.titleScale || 1) + "cqw",
        "--speed": v.motion === "restrained" ? "0.38s" : "0.75s",
      }}
      data-ink={ink}
      data-paper={paper}
    >
      <div className="ed-sheet">
        <div className="ed-top">
          {banner && <img className="header-art" alt="" src={banner} />}
          <span>
            {!cover &&
              (v.section ||
                p.settings.knowledge?.overview.subject ||
                p.slides[0]?.title)}
          </span>
          <span>
            {String(n).padStart(2, "0")} &nbsp; / &nbsp;{" "}
            {String(count).padStart(2, "0")}
          </span>
        </div>
        <div className="ed-body" data-check>
          <div className="ed-lead" data-check>
            {matrix && (
              <svg
                className="ed-marks"
                role="img"
                aria-label={v.dots.value + " of " + v.dots.total}
                viewBox={"0 0 100 " + 10 * Math.ceil(v.dots.total / 10)}
              >
                {Array.from({ length: v.dots.total }, (_, i) => (
                  <circle
                    key={i}
                    cx={5 + 10 * (i % 10)}
                    cy={5 + 10 * Math.floor(i / 10)}
                    r={3.55}
                    fill={i < v.dots.value ? "var(--ink)" : "var(--fg)"}
                    opacity={i < v.dots.value ? 1 : 0.15}
                    style={{
                      "--delay": ((i % 10) + Math.floor(i / 10)) * 0.034 + "s",
                    }}
                  />
                ))}
              </svg>
            )}
            {type === "statistic" && v.emphasis && (
              <strong
                data-visual="figure"
                data-copy
                style={{
                  fontSize:
                    Math.min(
                      12,
                      (t.font === "sans" ? 60 : 74) / (v.emphasis.length + 0.5),
                    ) *
                      compact +
                    "cqw",
                }}
              >
                {v.emphasis}
              </strong>
            )}
            <h2 data-copy>{v.title}</h2>
            <p data-copy>{v.message}</p>
            {v.kpis?.length > 0 && type !== "table" && (
              <div className="ed-kpis" style={{"--columns":Math.min(3,v.kpis.length)}}>
                {v.kpis.slice(0, 3).map((k, idx) => (
                  <div className="ed-kpi-card" key={idx}>
                    <small>{k.label}</small>
                    <strong data-copy style={{fontSize:Math.min(2.8, 18 / Math.max(1,String(k.value).length))+"cqw"}}>{k.value}</strong>
                  </div>
                ))}
              </div>
            )}
            {(visual || pic) && v.bullets.length > 0 && <Sequence v={v} />}
          </div>
          {type === "table" && v.matrix && (
            v.companion && !v.heat ? (
              <div className="ed-table-pair">
                <EvidenceTable v={v} />
                <Bars chart={v.companion} plot={v.companionPlot || "bar"} accent={accent} />
              </div>
            ) : (
              <EvidenceTable v={v} />
            )
          )}
          {imprint && <Imprint t={t} />}
          {cover && !pic && v.trace && <Trace trace={v.trace} />}
          {pic && <img data-visual="photo" src={pic} alt={v.title} />}
          {type === "chart" && v.chart && (
            <Bars chart={v.chart} plot={plot} accent={accent} />
          )}
          {!visual && !pic && v.bullets.length > 0 && <Sequence v={v} />}
        </div>
      </div>
    </div>
  );
}
