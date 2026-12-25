import React, { useState } from "react";
import { leadership } from "./design";
import themes from "./themes.json";
import { X, ArrowUpRight, Check, Plus, ChevronRight } from "lucide-react";
export { themes };
export function Mark() {
  return (
    <span className="mark">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <g fill="currentColor">
          <path d="M1 31 14 6h7L8 31z" />
          <path d="M12 31 25 6h7L19 31z" />
          <path d="m23 31 8-15 8 15z" />
        </g>
      </svg>
      AutoDeck
    </span>
  );
}
export const art = (k) => "/art/" + (/^[a-z]+$/.test(k) ? k : "peak") + ".jpg";
export function tokens(t) {
  return {
    "--paper": t.paper,
    "--fg": t.text,
    "--ink": t.accent,
    "--face": t.font === "serif" ? "Instrument Serif" : "Manrope Variable",
    "--weight": t.font === "serif" ? 400 : 800,
  };
}
export function Cover({ t, title = t.title, sub = "", image, play = false }) {
  const words = title.length;
  return (
    <div
      className={"cover " + t.layout + (play ? " playing" : "")}
      style={tokens(t)}
    >
      <img className="scene" alt="" src={art(image || t.image)} />
      <div className="tint" />
      <div className="folio">
        <span>✳　{t.name}</span>
        <span>✦</span>
      </div>
      <div
        className="headline"
        style={{
          fontSize:
            (words > 74
              ? 4.5
              : words > 44
                ? 5.8
                : words > 23
                  ? 7.4
                  : t.layout === "photo"
                    ? 12
                    : 9.3) + "cqw",
        }}
      >
        {title}
        {sub && <div>{sub}</div>}
      </div>
      <div className="folio foot">
        <span>{t.category}　 /　 Series</span>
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
  return (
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
    </div>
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
    [custom, set] = useState(() => JSON.parse(localStorage.brands || "[]")),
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
            change({ ...value, name: "My brand", category: "Custom" })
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
