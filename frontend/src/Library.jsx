import React, { useState } from "react";
import { createPortal } from "react-dom";
import { leadership } from "./design";
import themes from "./themes.json";
import { X, ArrowUpRight, Check, Plus, ChevronRight } from "lucide-react";
export { themes };
export function Mark() {
  return (
    <span className="mark">
      <img src="/autodeck.svg" width="36" height="36" alt="" />
      AutoDeck
    </span>
  );
}
import { art } from "./artwork.js";
import { ratio } from "./design.js";
import "./covers.css";
export { art };
export function tokens(t) {
  return {
    "--paper": t.paper,
    "--fg": t.text,
    "--ink": t.accent,
    "--face": t.font === "serif" ? "Instrument Serif" : "Manrope Variable",
    "--weight": t.font === "serif" ? 400 : 800,
  };
}
// The gallery, storyboard, presentation and PowerPoint all use this page.
export function Cover({
  t,
  title = t.title || t.name,
  sub = "",
  image,
  src,
  play = false,
  slide,
  folio,
  children,
}) {
  const gallery = !slide && !sub && !src;
  const words = title.length;
  const points = slide?.bullets || [];
  const kpis = slide?.kpis?.slice(0, 3) || [];
  const density =
    points.join(" ").length +
    sub.length +
    (kpis.length ? 75 : 0) +
    (children ? 100 : 0);
  const closing = slide?.type === "closing";
  const inset = slide?.type === "image";
  const dense = density > 160 || points.length >= 2;
  const layout = t.layout || "split";
  const photo = closing || (!inset && layout === "photo");
  const panoramic = !closing && !inset && layout === "horizon";
  const fit = slide?.fit || 1;
  const paper = slide?.paper || t.paper;
  const fg = photo
    ? "#ffffff"
    : ratio(t.text, paper) >= 4.5
      ? t.text
      : ratio("#ffffff", paper) > 4.5
        ? "#ffffff"
        : "#111111";
  const typeSize =
    words > 85
      ? 3.7
      : words > 55
        ? 4.5
        : words > 35
          ? 5.5
          : words > 22
            ? 6.8
            : photo
              ? 12
              : 9.3;
  const size = Math.min(
    typeSize,
    dense ? 5.35 : inset ? 5.8 : closing || panoramic || points.length ? 7 : 12,
  );
  const titleSize = size * fit * (slide?.titleScale || 1) + "cqw";
  const bodySize = (dense ? 1.78 : 2.1) * fit * (slide?.bodyScale || 1);
  const name = t.name?.replace(/^Adaptive · /, "");
  const photoSource = src || art(image || t.image);
  const section = slide?.section || t.category;
  const align = slide?.align || (photo && !closing ? "center" : "left");
  const identity = gallery ? name : section || name;
  return (
    <div
      className={[
        "cover",
        closing ? "finale" : inset ? "feature" : layout,
        "motif-" + layout,
        t.font === "serif" && "serif-face",
        slide?.editorial && "editorial",
        !gallery && "designed",
        dense && "dense-cover",
        play && "playing ed-live",
        closing && "end-cover",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        ...tokens(t),
        "--fg": fg,
        "--paper": paper,
        "--ink": slide?.accent || t.accent,
        "--fit": fit,
        "--copy": bodySize + "cqw",
        "--headline": titleSize,
      }}
      data-ink={fg}
      data-paper={photo ? "#121623" : paper}
    >
      <img className="scene" data-visual="photo" alt="" src={photoSource} />
      <div className="tint" />
      <div className="folio">
        <span>✳　{identity}</span>
        <span>✦</span>
      </div>
      {gallery ? (
        <div className="headline" style={{ fontSize: titleSize }}>
          {title}
        </div>
      ) : (
        <div className="ed-body">
          <div
            className="headline ed-lead"
            style={{ textAlign: align }}
            data-check
          >
            <h2 data-copy>{title}</h2>
            <p data-copy>{sub}</p>
            {!!points.length && (
              <div className="cover-points">
                {points.map((line, i) => (
                  <div key={i} data-copy>
                    {line}
                  </div>
                ))}
              </div>
            )}
            {!!kpis.length && (
              <div className="cover-kpis">
                {kpis.map((k, i) => (
                  <div key={i}>
                    <small data-copy>{k.label}</small>
                    <strong
                      data-copy
                      style={{
                        fontSize:
                          Math.min(
                            3.35,
                            24 / Math.max(1, String(k.value).length),
                          ) *
                            fit +
                          "cqw",
                      }}
                    >
                      {k.value}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {children}
          </div>
        </div>
      )}
      <div className="folio foot">
        <span>{gallery ? t.category + "　 /　 Series" : folio}</span>
        <ArrowUpRight />
      </div>
    </div>
  );
}
export function Dialog({ children, close, wide = false }) {
  React.useEffect(() => {
    const f = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  return createPortal(
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <article role="dialog" aria-modal="true" className={wide ? "wide" : ""}>
        <button aria-label="Close" className="exit" onClick={close}>
          <X />
        </button>
        {children}
      </article>
    </div>,
    document.body,
  );
}
export function Library({
  value,
  choose,
  compact = false,
  renderPreview,
  adaptive,
}) {
  const [category, filter] = useState("All"),
    [custom, set] = useState(() => {
      try {
        return JSON.parse(localStorage.brands || "[]") || [];
      } catch {
        return [];
      }
    }),
    [draft, change] = useState(null);
  const items = [
    ...(adaptive ? [adaptive] : []),
    ...(renderPreview && adaptive?.layout !== "meeting" ? [leadership] : []),
    ...custom,
    ...themes.filter((t) => t.category === "Studio"),
    ...themes.filter((t) => t.category !== "Studio"),
  ];
  return (
    <div className={"library " + (compact ? "compact" : "")}>
      <div className="row">
        <h2 className="grow">Templates</h2>
        <button
          className="soft"
          onClick={() =>
            change({
              ...(value || themes[0]),
              name: "My brand",
              category: "Custom",
              palette: Array.isArray((value || themes[0]).palette)
                ? (value || themes[0]).palette
                : themes[0].palette,
            })
          }
        >
          <Plus /> Brand theme
        </button>
      </div>
      {draft && (
        <div className="builder">
          {renderPreview ? renderPreview(draft) : <Cover t={draft} />}
          <div>
            <input
              value={draft.name}
              aria-label="Brand name"
              onChange={(e) => change({ ...draft, name: e.target.value })}
            />
            <div className="row">
              {["paper", "text", "accent"].map((k) => (
                <label key={k}>
                  {k}
                  <input
                    type="color"
                    value={draft[k]}
                    onChange={(e) => change({ ...draft, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <select
              aria-label="Typography"
              value={draft.font}
              onChange={(e) => change({ ...draft, font: e.target.value })}
            >
              <option value="sans">Manrope</option>
              <option value="serif">Instrument Serif</option>
            </select>
            <select
              aria-label="Cover arrangement"
              value={draft.layout}
              onChange={(e) => change({ ...draft, layout: e.target.value })}
            >
              {[...new Set(themes.map((a) => a.layout))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button
              className="primary"
              disabled={!draft.name.trim()}
              onClick={() => {
                const t = {
                  ...draft,
                  palette: [draft.accent, ...draft.palette.slice(1)],
                };
                const next = [t, ...custom.filter((a) => a.name !== t.name)];
                localStorage.brands = JSON.stringify(next);
                set(next);
                change(null);
                filter("All");
                choose(t);
              }}
            >
              {renderPreview ? "Save & preview" : "Save & apply"}
            </button>
            <button onClick={() => change(null)}>Cancel</button>
            <p>Saved in this browser</p>
          </div>
        </div>
      )}
      {renderPreview && (
        <p className="design-hint">
          Preview a design on the selected slide before applying it to the deck.
        </p>
      )}
      <div className="filters">
        {["All", ...new Set(items.map((a) => a.category))].map((x) => (
          <button
            key={x}
            className={x === category ? "active" : ""}
            onClick={() => filter(x)}
          >
            {x}
          </button>
        ))}
      </div>
      <div className="gallery">
        {items
          .filter((x) => category === "All" || x.category === category)
          .map((t) => (
            <button
              key={t.name + t.category}
              aria-label={"Preview " + t.name}
              onClick={() => choose(t)}
            >
              {renderPreview ? (
                <div className="design-card">{renderPreview(t)}</div>
              ) : (
                <Cover t={t} />
              )}
              <div className="row">
                {t.name}
                <span className="grow" />
                {value?.name === t.name ? (
                  <Check />
                ) : (
                  <small>{t.category}</small>
                )}
              </div>
            </button>
          ))}
      </div>
    </div>
  );
}
