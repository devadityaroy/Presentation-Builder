import { headerArt } from "./artwork.js";
import { Editorial } from "./Editorial";
import { Cover, tokens, art, themes } from "./Library";
import { matchArt } from "./plan";
import { ArrowRight, Compass, Focus, Lightbulb, Flag } from "lucide-react";
import { motion } from "framer-motion";
import { Counter } from "./Motion";
import React from "react";
import {
  BarChart,
  LineChart,
  AreaChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
} from "recharts";
export const types = [
  "title",
  "kpi",
  "bar",
  "stacked",
  "line",
  "area",
  "pie",
  "donut",
  "table",
  "comparison",
  "text",
  "conclusion",
  "image",
  "diagram",
];
export const colors = [
  "#5146db",
  "#0d9488",
  "#f59e0b",
  "#ea5274",
  "#4187dc",
  "#85399a",
];
export const number = (v) =>
  Number(String(v ?? 0).replace(/[₹$,£€% ]/g, "")) || 0;
export function Canvas({ p, v, play = false, mini = false }) {
  if (v.editorial) return <Editorial p={p} v={v} play={play} />;
  let d = p.data[v.d] || p.data[0] || { cols: [], rows: [] },
    c = d.cols;
  let rows = d.rows.slice((v.start || 1) - 1, +v.end || undefined);
  let values = rows
    .filter(
      (r) =>
        !["total", "grand total"].includes(String(r[0]).trim().toLowerCase()),
    )
    .map((r) =>
      Object.fromEntries(
        r.map((z, i) => ["k" + i, i === v.x ? String(z) : number(z)]),
      ),
    );
  let theme = p.settings.style,
    palette = v.colors || theme?.palette || p.theme.palette || colors;
  let color = (i) => palette[i % palette.length] || colors[i % 6];
  let t = v.type,
    Chart = t === "area" ? AreaChart : t === "line" ? LineChart : BarChart,
    Series = t === "area" ? Area : t === "line" ? Line : Bar;
  let fmt = (n) =>
    v.format === "percent"
      ? n + "%"
      : (v.format === "currency" ? "₹" : "") + Number(n).toLocaleString();
  let ys = v.y.filter((i) => c[i] !== undefined);
  let key = "k" + ys[0];
  let cells = rows.filter(
    (r) =>
      !["total", "grand total"].includes(String(r[0]).trim().toLowerCase()) &&
      String(r[ys[0]] ?? "").trim() !== "",
  );
  let kpi =
    cells.reduce((a, r) => a + number(r[ys[0]]), 0) /
    (v.stat === "mean" || (!v.stat && /mean/.test(v.message))
      ? cells.length || 1
      : 1);
  function timing(k, i = 0) {
    let a = v.animation[k] || {},
      duration = a.duration ?? 0.6,
      delay =
        (a.delay || 0) +
        (a.order ?? ["title", "message", "chart", "bullet"].indexOf(k)) * 0.2 +
        i * 0.12;
    return {
      initial:
        !play || a.type === "none"
          ? false
          : { opacity: 0, x: a.type === "wipe" ? -40 : 0 },
      animate: { opacity: 1, x: 0 },
      transition: { duration: a.type === "appear" ? 0 : duration, delay },
    };
  }
  const fx = timing("chart"),
    run = !!fx.initial,
    props = {
      isAnimationActive: run,
      animationDuration: fx.transition.duration * 1000,
      animationBegin: fx.transition.delay * 1000,
    };
  const baseSkin = theme || {
    ...themes[0],
    paper: "#ffffff",
    text: "#182236",
    accent: color(0),
    font: "sans",
  };
  const skin = v.paper || v.accent
    ? {
        ...baseSkin,
        paper: v.paper || baseSkin.paper,
        accent: v.accent || baseSkin.accent,
        text: v.paper
          ? (parseInt((v.paper || "#000").replace("#",""), 16) > 0x7fffff ? "#182236" : "#f8fafc")
          : baseSkin.text,
      }
    : baseSkin;
  const image = v.image || (t === "title" && theme?.image) || matchArt(v.title + " " + v.message) || skin.image;
  if (t === "title")
    return (
      <Cover
        t={skin}
        slide={v}
        folio={skin.category}
        title={v.title}
        sub={v.message}
        image={image}
        play={play}
      />
    );
  return (
    <div
      className={
        "slide " + t + (play ? " playing" : "") + (mini ? " tiny" : "")
      }
      style={{
        ...tokens(skin),
        ...(v.paper ? { background: skin.paper, color: skin.text } : {}),
        fontFamily: theme ? "inherit" : p.theme.minor || "inherit",
      }}
    >
      <div className="wash" />
      {headerArt(p,v) && <img alt="" className="header-art" src={headerArt(p,v)}/>}
      {t === "image" && (
        <img src={art(image)} className="sidepic" alt={image} />
      )}
      {!theme &&
        p.theme.images?.map((a, i) => (
          <img
            key={i}
            alt={a.name}
            src={a.src}
            style={{
              position: "absolute",
              left: a.box[0] * 100 + "%",
              top: a.box[1] * 100 + "%",
              width: a.box[2] * 100 + "%",
            }}
          />
        ))}
      <motion.h2
        {...timing("title")}
        style={{
          fontFamily: theme ? "var(--face)" : p.theme.major || "inherit",
          fontSize: v.title.length > 55 ? "3.6cqw" : undefined,
        }}
      >
        {v.title}
      </motion.h2>
      <motion.p {...timing("message")}>{v.message}</motion.p>
      {t === "kpi" && (
        <strong>
          {run ? (
            <Counter value={kpi} fmt={fmt} {...fx.transition} />
          ) : (
            fmt(kpi)
          )}
        </strong>
      )}
      {mini && types.slice(2, 8).includes(t) && (
        <svg viewBox="0 0 100 38" className="spark">
          {values.slice(0, 12).map((r, i) => {
            let h = Math.max(
              1,
              (Math.abs(r[key] || 0) /
                Math.max(
                  1,
                  ...values.slice(0, 12).map((a) => Math.abs(a[key] || 0)),
                )) *
                32,
            );
            return (
              <rect
                key={i}
                x={i * 8}
                y={36 - h}
                width="6"
                height={h}
                fill={color(0)}
              />
            );
          })}
        </svg>
      )}
      {!mini && types.slice(2, 8).includes(t) && (
        <div className="plot">
          <ResponsiveContainer width="100%" height="100%">
            {["pie", "donut"].includes(t) ? (
              <PieChart>
                <Pie
                  {...props}
                  data={values}
                  nameKey={"k" + v.x}
                  dataKey={key}
                  innerRadius={t === "donut" ? "55%" : 0}
                  label={!!v.labels}
                >
                  {values.map((_, i) => (
                    <Cell key={i} fill={color(i)} />
                  ))}
                </Pie>
                <Tooltip formatter={fmt} />
                {v.legend !== false && <Legend />}
              </PieChart>
            ) : (
              <Chart
                data={values}
                margin={{ top: 24, right: 24, bottom: 18, left: 20 }}
              >
                {v.grid !== false && (
                  <CartesianGrid vertical={false} stroke="#e8e8ef" />
                )}
                <XAxis
                  dataKey={"k" + v.x}
                  label={{
                    value: v.axisX,
                    position: "insideBottom",
                    offset: -12,
                  }}
                />
                <YAxis
                  tickFormatter={fmt}
                  label={{ value: v.axisY, angle: -90, position: "insideLeft" }}
                />
                <Tooltip formatter={fmt} />
                {v.legend !== false && <Legend verticalAlign="top" />}
                {ys.map((j, i) => (
                  <Series
                    key={j}
                    name={c[j]}
                    dataKey={"k" + j}
                    fill={color(i)}
                    stroke={color(i)}
                    strokeWidth={2}
                    stackId={t === "stacked" ? "a" : undefined}
                    label={
                      v.labels ? { position: "top", formatter: fmt } : false
                    }
                    {...props}
                  />
                ))}
              </Chart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {t === "table" && (
        <table>
          <tbody>
            {[c, ...rows.slice(0, 7)].map((r, i) => (
              <tr key={i}>
                {r.map((x, j) => (
                  <td key={j}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {t === "diagram" ? (
        <div className="flow">
          {v.bullets.slice(0, 4).map((b, i) => {
            const Icon = [Compass, Focus, Lightbulb, Flag][i];
            return (
              <React.Fragment key={i}>
                {i > 0 && <ArrowRight />}
                <motion.section {...timing("bullet", i)}>
                  <Icon />
                  {b}
                </motion.section>
              </React.Fragment>
            );
          })}
        </div>
      ) : (
        v.bullets.map((b, i) => (
          <motion.div {...timing("bullet", i)} key={i}>
            • {b}
          </motion.div>
        ))
      )}
    </div>
  );
}
