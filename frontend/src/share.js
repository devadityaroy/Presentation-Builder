import { companionChart } from "./meeting.js";
import { strToU8, strFromU8, zlibSync, unzlibSync } from "fflate";
// Only include displayed series and table cells. Never encode whole projects.
export function publicDeck(p) {
  const data = [];
  const assets = {};
  const slides = p.slides.map((v) => {
    const {
      title,
      type,
      message,
      bullets,
      animation,
      image,
      colors,
      format,
      stat,
      axisX,
      axisY,
      grid,
      labels,
      legend,
    } = v;
    const result = {
      title,
      type,
      message,
      bullets,
      animation,
      image,
      colors,
      format,
      stat,
      axisX,
      axisY,
      grid,
      labels,
      legend,
      notes: "",
      x: 0,
      y: [],
      d: -1,
    };
    if (v.editorial) {
      const { emphasis, editorial, fit, alternate, motion, plot, kpis } = v;
      const asset = ["opening", "closing", "image"].includes(type)
        ? v.asset
        : null;
      if (asset && p.settings?.corpus?.assets?.[asset])
        assets[asset] = p.settings.corpus.assets[asset];
      const chart =
        type === "chart" && v.chart
          ? {
              name: v.chart.name,
              category: v.chart.category,
              points: (v.chart.points || []).map(
                ({ label, display, value }) => ({
                  label,
                  display,
                  value,
                }),
              ),
            }
          : null;
      const companion =
        type !== "table"
          ? undefined
          : p.settings?.style?.layout === "meeting"
            ? companionChart(v)
            : !v.heat
              ? v.companion
              : undefined;
      return {
        ...result,
        editorial,
        matrix: type === "table" ? v.matrix : undefined,
        companion: companion
          ? {
              name: companion.name,
              category: companion.category,
              points: (companion.points || []).map(
                ({ label, display, value }) => ({
                  label,
                  display,
                  value,
                }),
              ),
            }
          : undefined,
        companionPlot: v.companionPlot,
        heat: v.heat,
        section: v.section,
        side: v.side,
        align: v.align,
        titleScale: v.titleScale,
        bodyScale: v.bodyScale,
        paper: v.paper,
        accent: v.accent,
        plotOverride: v.plotOverride,
        emphasis,
        libraryCover: v.libraryCover,
        hideArtwork: v.hideArtwork,
        asset,
        chart,
        fit,
        alternate,
        motion,
        plot,
        kpis: Array.isArray(kpis)
          ? kpis
              .slice(0, 6)
              .map((k) => ({
                label: String(k?.label ?? ""),
                value: String(k?.value ?? ""),
              }))
          : undefined,
        dots:
          v.type === "statistic" && v.dots
            ? { value: v.dots.value, total: v.dots.total }
            : null,
        trace: v.type === "opening" ? v.trace : null,
      };
    }
    const d = p.data[v.d];
    if (
      d &&
      [
        "table",
        "kpi",
        "bar",
        "stacked",
        "pie",
        "donut",
        "area",
        "line",
      ].includes(type)
    ) {
      const indices =
        type === "table"
          ? d.cols.map((_, i) => i)
          : [...new Set([...(type === "kpi" ? [] : [v.x]), ...v.y])];
      const select = (r) => indices.map((i) => r[i]);
      let rows = d.rows.slice((v.start || 1) - 1, +v.end || undefined);
      if (type === "table") rows = rows.slice(0, 7);
      else
        rows = rows.filter(
          (r) => !/^(grand )?total$/i.test(String(r[0]).trim()),
        );
      result.d = data.length;
      result.y = v.y.map((i) => indices.indexOf(i));
      data.push({ cols: select(d.cols), rows: rows.map(select) });
    }
    return result;
  });
  return {
    slides,
    data,
    settings: {
      style: p.settings?.style,
      transition: p.settings?.transition,
      imagesOff: p.settings?.imagesOff,
      corpus: { assets },
      knowledge: { overview: {} },
    },
    theme: {},
  };
}
export function linkFor(p) {
  return encode(publicDeck(p));
}
function encode(snapshot) {
  const compressed = zlibSync(strToU8(JSON.stringify(snapshot)));
  if (compressed.length > 22000)
    throw Error(
      "This deck is too large for a reliable link. Export HTML instead.",
    );
  return (
    location.origin +
    location.pathname +
    "#view=" +
    btoa(String.fromCharCode(...compressed))
  );
}
export function decode(s) {
  if (s.length > 32000) throw Error("Long link");
  const raw = unzlibSync(
    Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
    { out: new Uint8Array(2000000) },
  );
  const obj = JSON.parse(strFromU8(raw));
  if (
    !Array.isArray(obj.slides) ||
    !obj.slides.length ||
    obj.slides.length > 150 ||
    !Array.isArray(obj.data) ||
    !obj.settings
  )
    throw Error("Invalid deck");
  obj.theme = {};
  if (
    Object.values(obj.settings.corpus?.assets || {}).some(
      (src) => !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src),
    )
  )
    throw Error("Invalid embedded asset");
  if (obj.settings.style)
    for (const k of ["accent", "paper", "text"])
      if (!/^#[0-9a-f]{6}$/i.test(obj.settings.style[k]))
        throw Error("Invalid colors");
  for (const v of obj.slides) {
    for (const k of ["accent", "paper"])
      if (v[k] && !/^#[0-9a-f]{6}$/i.test(v[k]))
        throw Error("Invalid slide colors");
  }
  return obj;
}

// Keep original images in the project and downloads. Only downsample link copies.
export async function previewLink(project) {
  const snapshot = publicDeck(project);
  const { assets } = snapshot.settings.corpus;
  try {
    return { url: encode(snapshot) };
  } catch (error) {
    const entries = Object.entries(assets);
    if (!entries.length || entries.length > 10) throw error;
    for (const size of [300, 160, 96]) {
      for (const [id, source] of entries) {
        if (!source.startsWith("data:image/jpeg;base64,")) throw error;
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, size / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas
          .getContext("2d")
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        assets[id] = canvas.toDataURL("image/jpeg", 0.64);
      }
      try {
        return { url: encode(snapshot), compact: true };
      } catch {
        // Retry with a smaller thumbnail.
      }
    }
    throw error;
  }
}
