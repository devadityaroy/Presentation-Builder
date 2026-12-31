import React, { useEffect, useRef, useState } from "react";
import { Canvas } from "./Canvas";
import { api } from "./main";
import { Dialog, Library } from "./Library";
import { ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import { compose } from "./design";

// Older projects have no stored preview. Render their real first slide on demand.
export function DeckPoster({ item }) {
  const host = useRef(null);
  const [project, setProject] = useState(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        api("/projects/" + item.id)
          .then((p) => {
            if (!active) return;
            const v = p.slides[0] || p.settings.outline?.[0];
            if (!v) return fail(true);
            const assets = p.settings.corpus?.assets;
            setProject({
              slides: [v],
              previewCount: p.slides.length || p.settings.outline.length,
              theme: p.theme,
              data: v.editorial ? [] : p.data,
              settings: {
                style: p.settings.style,
                imagesOff: p.settings.imagesOff,
                knowledge: {
                  overview: {
                    subject: p.settings.knowledge?.overview?.subject,
                  },
                },
                corpus: { assets: { [v.asset]: assets?.[v.asset] } },
              },
            });
          })
          .catch(() => active && fail(true));
      },
      { rootMargin: "250px" },
    );
    io.observe(host.current);
    return () => {
      active = false;
      io.disconnect();
    };
  }, [item.id, item.updated]);
  return (
    <div className="deck-poster" ref={host}>
      {project ? (
        <Canvas p={project} v={project.slides[0]} mini />
      ) : (
        <span>{failed ? item.title : "Loading preview…"}</span>
      )}
    </div>
  );
}

export function TemplateBrowser({ p, i, apply, expanded = false }) {
  const [candidate, preview] = useState(null),
    [index, go] = useState(i);
  const style = p.settings.style;
  const adaptive = p.settings.adaptive || compose(p.slides);
  const card = (t, j = i) => {
    const v = {
      ...p.slides[j],
      number: j + 1,
      fit: 1,
      paper: null,
      accent: null,
      side: null,
      align: null,
      plotOverride: false,
    };
    return (
      <Canvas p={{ ...p, settings: { ...p.settings, style: t } }} v={v} mini />
    );
  };
  function select(t) {
    go(i);
    preview(t);
  }
  const gallery = (
    <Library
      compact={!expanded}
      value={style}
      choose={select}
      renderPreview={card}
      adaptive={adaptive}
    />
  );
  const controls = (t) => (
    <div className="row preview-nav">
      <button
        aria-label="Previous preview"
        disabled={!index}
        onClick={() => go(index - 1)}
      >
        <ChevronLeft />
      </button>
      <span>
        Slide {index + 1} / {p.slides.length}
      </span>
      <button
        aria-label="Next preview"
        disabled={index === p.slides.length - 1}
        onClick={() => go(index + 1)}
      >
        <ChevronRight />
      </button>
      <span className="grow" />
      <button onClick={() => preview(null)}>Cancel</button>
      <button
        className="primary"
        onClick={() => {
          preview(null);
          apply(t);
        }}
      >
        Apply to deck
      </button>
    </div>
  );
  const detail = candidate && (
    <div className="design-detail">
      <h2>{candidate.name}</h2>
      <p>
        {candidate.reason ||
          "Preview your slides in this design. Applying it runs the layout checks again."}
      </p>
      <div className="design-proof">{card(candidate, index)}</div>
      {controls(candidate)}
    </div>
  );
  return (
    <>
      {expanded ? (
        detail || gallery
      ) : (
        <>
          {gallery}
          {candidate && (
            <Dialog wide close={() => preview(null)}>
              {detail}
            </Dialog>
          )}
        </>
      )}
    </>
  );
}
