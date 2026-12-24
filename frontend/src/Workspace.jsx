import { GeneratePicture } from "./GeneratePicture";
import { Arrange } from "./Arrange";
import { Ask } from "./Ask";
import { Storyboard, StudioInspector, Evidence } from "./Storyboard";
import { Progress } from "./Creation";
import { studio, context, revise, label } from "./studioApi";
import { TemplateBrowser } from "./Previews";
import { firstDirection } from "./design";
import { Dialog } from "./Library";
import { placement } from "./design";
import { choices } from "./Editorial";
import { proof } from "./quality";
import { onDevice } from "./ondevice";
import { prepare, charts, make, insight, matchArt } from "./plan";
import { guest } from "./local";
import { Outline } from "./Outline";
import { Mode, notify } from "./main";
import { Library, themes, Mark, art } from "./Library";
import { Share } from "./share.jsx";
import {
  ArrowLeft,
  Copy,
  Trash2,
  Plus,
  Play,
  Share2,
  Download,
  Database,
  Layout,
  Palette,
  Sparkles,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Versions } from "./Versions";
import { Export } from "./Export";
import { Player, Options } from "./Motion";
import { Theme } from "./Theme";
import React, { useState, useEffect, useRef } from "react";
import { create } from "zustand";
import { api, headers, base } from "./main";
import { Canvas, colors, types, number } from "./Canvas";
import { FileText, UploadCloud, Undo, Redo } from "lucide-react";
// Recompute only untouched local summaries. Leave human edits intact.
function syncText(p) {
  for (const v of [...p.slides, ...(p.settings.outline || [])]) {
    if (v.linked && v.title === v.generatedTitle && p.data[v.d]) {
      const prev = v.title;
      v.title = v.generatedTitle =
        insight(v, p.data[v.d]) || "No recorded values";
      if (prev !== v.title) {
        v.review = true;
        v.notes = v.notes.replace(prev, v.title);
      }
    }
    if (!v.auto || v.auto !== v.message || v.ai) continue;
    const d = p.data[v.d],
      j = v.y[0];
    if (!d || j == null || !d.cols[j]) continue;
    const values = d.rows
      .slice((v.start || 1) - 1, +v.end || undefined)
      .filter(
        (r) =>
          !["total", "grand total"].includes(
            String(r[0]).trim().toLowerCase(),
          ) && String(r[j]).trim() !== "",
      )
      .map((r) => number(r[j]));
    const stat = v.stat || (/ mean is /.test(v.auto) ? "mean" : "total");
    const val =
      values.reduce((a, b) => a + b, 0) /
      (stat === "mean" ? values.length || 1 : 1);
    v.stat = stat;
    v.auto = v.message = values.length
      ? d.cols[j] + " " + stat + " is " + Number(val.toFixed(3)) + "."
      : "";
  }
}
const useStore = create((set) => ({
  p: null,
  past: [],
  future: [],
  load: (p) => {
    if (p) syncText(p);
    set({ p, past: [], future: [], dirty: false });
  },
  edit: (fn, verified = false) =>
    set((s) => {
      let p = structuredClone(s.p);
      fn(p);
      if (p.settings.corpus && !verified) {
        delete p.settings.quality;
        p.slides.forEach((v, j) => {
          v.number = j + 1;
          v.sourceLine = label(p, v);
          delete v.audit;
        });
      }
      syncText(p);
      return { p, past: [...s.past.slice(-24), s.p], future: [], dirty: true };
    }),
  move: (from, to) =>
    set((s) =>
      s[from].length
        ? {
            p: s[from].at(-1),
            [from]: s[from].slice(0, -1),
            [to]: [...s[to], s.p],
            dirty: true,
          }
        : s,
    ),
}));
export function Select({ label, value, options, onChange }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((x, i) => (
          <option key={i} value={Array.isArray(x) ? x[0] : x}>
            {Array.isArray(x) ? x[1] : x}
          </option>
        ))}
      </select>
    </label>
  );
}
export default function Workspace({ id, close, seed, design = false }) {
  const { p, load, edit, move, dirty } = useStore();
  const [step, progress] = useState(null),
    controller = useRef();
  const [section, focus] = useState(design ? "Design" : "Edit"),
    [problem, fail] = useState(""),
    [dataOpen, expand] = useState(false);
  const [replay, playAgain] = useState(0);
  const [rowPage, setPage] = useState(0);
  const [index, go] = useState(0),
    [sheet, tab] = useState(0),
    [status, msg] = useState("Saved"),
    [selected, pick] = useState([]),
    [panel, show] = useState(design ? "templates" : ""),
    [ai, setAI] = useState(false),
    [tone, setTone] = useState("simple");
  const path = "/projects/" + id,
    req = (x, b, m) => api(path + x, b, m);
  const drag = useRef(),
    queue = useRef(Promise.resolve());
  useEffect(() => {
    async function init() {
      let o = await req("");
      if (seed) {
        o = await prepare(o, seed);
        await req("/save", o);
      }
      if (!o.slides.length && !o.settings.outline)
        o.settings.outline = [
          make(o.title, "title"),
          ...o.data.flatMap(charts),
        ];
      load(o);
    }
    init().catch((e) => fail(e.message));
    return () => load(null);
  }, []);
  async function save() {
    let snap = useStore.getState().p;
    msg("Saving…");
    queue.current = queue.current
      .catch(() => {})
      .then(() => req("/save", snap));
    try {
      await queue.current;
      if (useStore.getState().p === snap) {
        useStore.setState({ dirty: false });
        msg("Saved");
      }
    } catch (e) {
      msg("Save failed");
      throw e;
    }
  }
  useEffect(() => {
    if (dirty) {
      let t = setTimeout(save, 2000);
      return () => clearTimeout(t);
    }
  }, [p, dirty]);
  async function run(action, instruction = "") {
    const c = (controller.current = new AbortController());
    progress({ stage: "Plan narrative", detail: "Preparing a local revision" });
    try {
      await save();
      let next = structuredClone(p);
      if (action === "arrange") {
        const outline = structuredClone(instruction.outline);
        outline.forEach((v, i) => {
          v.number = i + 1;
          v.bridge = outline[i + 1]?.title || "";
        });
        const selected = new Set(outline.flatMap((v) => v.evidence));
        if (next.settings.engine === "analysis")
          for (const f of next.settings.knowledge.facts)
            f.essential = selected.has(f.id);
        Object.assign(next.settings, {
          outline,
          reserve: instruction.reserve,
          target: outline.length,
          unmatched: [],
          arc: {
            opening: outline[0].message,
            sequence: outline.slice(1, -1).map((v) => v.title),
            closing: outline.at(-1).title,
            takeaway: outline.at(-1).message,
          },
        });
        if (!p.slides.length) {
          edit((o) => Object.assign(o, next));
          await save();
          return;
        }
        next.slides = structuredClone(outline);
        go(0);
      }
      if (action === "design") {
        next.settings.style = instruction;
        next.slides.forEach((v) => {
          delete v.colors;
          delete v.paper;
          delete v.accent;
          delete v.side;
          delete v.align;
          delete v.plotOverride;
        });
      }
      if (action === "plan" || action === "deck") {
        const result = await studio(
          "replan",
          {
            ...context(p),
            engine: p.settings.engine,
            provider: p.settings.provider,
            count: p.settings.target,
            focus: instruction,
            instruction: [p.settings.direction, instruction]
              .filter(Boolean)
              .join(" "),
          },
          progress,
          c.signal,
        );
        Object.assign(next.settings, result);
        if (next.settings.engine !== "analysis")
          next.settings.direction = instruction || p.settings.direction;
        if (action === "plan") {
          edit((o) => Object.assign(o, next));
          return;
        }
      }
      if (action === "build" || action === "deck") {
        next.slides = structuredClone(next.settings.outline);
        if (
          (action === "deck" && !next.settings.briefing) ||
          !next.settings.adaptive
        ) {
          const fresh = firstDirection(
            next.slides,
            (p.settings.adaptive?.edition ?? -1) + 1,
          );
          if (!p.settings.adaptive || p.settings.style.adaptive)
            next.settings.style = fresh;
          next.settings.adaptive = fresh;
        }
        go(0);
      }
      if (action === "slide") {
        progress({
          stage: "Storyboard",
          detail: "Rewriting slide " + (i + 1) + " with its original evidence",
        });
        if (p.settings.engine === "analysis") {
          const slide = next.slides[i];
          if (!slide.baseline)
            throw Error(
              "Select a generated slide to restore its source calculation.",
            );
          const original = p.settings.outline.find(
            (x) => x.origin === slide.origin,
          );
          if (original) Object.assign(slide, structuredClone(original));
          Object.assign(slide, structuredClone(slide.baseline));
          if (slide.type === "chart") {
            slide.plot =
              placement(style, p.slides[i]).plot === "bar" ? "dot" : "bar";
            slide.plotOverride = true;
            delete slide.side;
          } else slide.alternate = !p.slides[i].alternate;
        } else next.slides[i] = await revise(p, i, instruction, c.signal);
        next.slides[i].motion = p.slides[i].motion;
      }
      const checked = await proof(next, progress, c.signal, {
        repair: !["check", "design", "arrange"].includes(action),
        restyle: ["design", "arrange"].includes(action),
        only: action === "slide" ? i : -1,
      });
      c.signal.throwIfAborted();
      edit((o) => Object.assign(o, checked), true);
      await save();
      if (!checked.settings.quality.passed) focus("AI");
      window.scrollTo(0, 0);
    } catch (e) {
      if (e.name !== "AbortError") notify(e.message);
    } finally {
      progress(null);
    }
  }
  if (step)
    return <Progress step={step} cancel={() => controller.current.abort()} />;
  if (problem)
    return (
      <main className="empty">
        <h2>Couldn’t prepare this deck</h2>
        <p>{problem}</p>
        <button onClick={close}>My decks</button>
      </main>
    );
  if (!p || p.id !== id)
    return (
      <main className="empty">
        <Mark />
        <h2>Preparing your slides…</h2>
      </main>
    );
  const slides = p.slides,
    i = Math.max(0, Math.min(index, slides.length - 1)),
    v = slides[i],
    k = Math.min(sheet, p.data.length - 1),
    d = p.data[k],
    set = (patch) => edit((o) => Object.assign(o.slides[i], patch)),
    grid = (fn) => {
      pick([]);
      edit((o) => {
        fn(o.data[k]);
        o.slides
          .filter((a) => a.ai && a.d === k)
          .forEach((a) => (a.review = true));
      });
    };
  const choose = (j) => {
    go(j);
    tab(slides[j]?.d || 0);
    pick([]);
  };
  const health = async (action) => {
    if (dirty && action === "fix") {
      pick([]);
      await health("scan");
      return alert(
        "Data changed. Review the updated issues and select fixes again.",
      );
    }
    await save();
    load(await req("/health/" + d.id + "/" + action, selected));
    pick([]);
  };
  const page = Math.min(
    rowPage,
    Math.max(0, Math.ceil((d?.rows.length || 0) / 100) - 1),
  );
  const source = p.data[v?.d] || d;
  const style = p.settings.style || themes[0];
  const changeStyle = (t) =>
    edit((o) => {
      o.settings.style = t;
      o.slides.forEach((a) => delete a.colors);
    });
  const applyDesign = (t) => {
    show("");
    run("design", t);
  };
  const isChart = v && types.slice(1, 9).includes(v.type);
  const layouts = v?.editorial
    ? choices(v)
    : source
      ? types
      : ["title", "image", "diagram", "comparison", "text", "conclusion"];
  return (
    <div className="work">
      <div className="tools row">
        <button
          aria-label="Back to decks"
          onClick={async () => {
            if (dirty) await save();
            close();
          }}
        >
          <ArrowLeft />
          <Mark />
        </button>
        <b className="projectName">{p.title}</b>
        <small>{dirty && status === "Saved" ? "Editing" : status}</small>
        <span className="grow" />
        <button aria-label="Undo" onClick={() => move("past", "future")}>
          <Undo />
        </button>
        <button aria-label="Redo" onClick={() => move("future", "past")}>
          <Redo />
        </button>
        <button onClick={save}>Save</button>
        <Mode />
        {d && (
          <button onClick={() => expand(!dataOpen)}>
            <Database />
            Data
          </button>
        )}
        {v?.editorial && (
          <button
            className={p.settings.quality?.passed ? "qa-pass" : "qa-flag"}
            onClick={() => focus("AI")}
          >
            {!p.settings.quality
              ? "Check draft"
              : p.settings.quality.passed
                ? "Checks passed"
                : "Review needed"}
          </button>
        )}
        <Versions
          {...{ req, path, save, d: guest() ? null : d, load, show, panel }}
        />
        {v && (
          <>
            {v.editorial && (
              <button
                className="style-action"
                onClick={() => show("templates")}
              >
                <Palette /> Templates
              </button>
            )}
            {panel === "templates" && v.editorial && (
              <Dialog wide close={() => show("")}>
                <TemplateBrowser p={p} i={i} apply={applyDesign} expanded />
              </Dialog>
            )}
            <button onClick={() => show("share")}>
              <Share2 />
              Share
            </button>
            <button className="black" onClick={() => show("play")}>
              <Play />
              Present
            </button>
            <button className="primary" onClick={() => show("export")}>
              <Download />
              Export
            </button>
            {panel === "play" && <Player {...{ p, i, show }} />}
            {panel === "share" && <Share {...{ p, show }} />}
            {panel === "export" && <Export {...{ save, path, show, p }} />}
          </>
        )}
      </div>
      {!v ? (
        p.settings.corpus ? (
          <Storyboard {...{ p, edit, run }} />
        ) : (
          <Outline {...{ p, edit, req, save }} />
        )
      ) : (
        <div className="studio">
          <aside className="rail">
            <div className="row">
              <h3 className="grow">Slides</h3>
              <small>{slides.length}</small>
            </div>
            {p.settings.corpus && <Arrange p={p} run={run} />}
            <button
              className="soft add"
              onClick={() => {
                edit((o) =>
                  o.slides.splice(
                    i + 1,
                    0,
                    v.editorial
                      ? {
                          ...make("New idea", "essay"),
                          origin: crypto.randomUUID(),
                          editorial: true,
                          d: -1,
                          refs: [],
                          evidence: [],
                          role: "body",
                          purpose: "",
                          bridge: "",
                        }
                      : make("New idea"),
                  ),
                );
                go(i + 1);
                focus("Edit");
              }}
            >
              <Plus /> Add slide
            </button>
            {slides.map((a, j) => (
              <button
                key={j}
                className={"thumb " + (j === i ? "active" : "")}
                draggable
                onDragStart={() => (drag.current = j)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  edit((o) =>
                    o.slides.splice(j, 0, ...o.slides.splice(drag.current, 1)),
                  );
                  go(j);
                }}
                onClick={() => choose(j)}
              >
                <div className="mini">
                  <Canvas p={p} v={a} mini />
                </div>
                <div className="num">
                  {j + 1}　{a.review ? "Review · " : ""}
                  {a.title}
                </div>
              </button>
            ))}
          </aside>
          <div className="stage">
            <div className="row context">
              <small className="grow">
                Slide {i + 1} / {slides.length}　·　{v.type}
              </small>
              {v.editorial && (
                <button onClick={() => playAgain((x) => x + 1)}>
                  <Play /> Replay motion
                </button>
              )}
              <button
                title="Duplicate"
                onClick={() => {
                  edit((o) =>
                    o.slides.splice(i + 1, 0, {
                      ...structuredClone(v),
                      origin: crypto.randomUUID(),
                    }),
                  );
                  go(i + 1);
                }}
              >
                <Copy />
              </button>
              <button
                title="Delete"
                disabled={slides.length === 1}
                onClick={() => {
                  edit((o) => o.slides.splice(i, 1));
                  go(Math.max(0, i - 1));
                }}
              >
                <Trash2 />
              </button>
            </div>
            <div onDoubleClick={() => focus("Edit")}>
              <Canvas key={i + "-" + replay} p={p} v={v} play={replay > 0} />
            </div>
            <Ask key={i} {...{ p, i, v, set }} />
            <div className="row">
              <h3 className="grow">Speaker notes</h3>
              <button
                aria-label="Previous"
                disabled={!i}
                onClick={() => choose(i - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next"
                disabled={i === slides.length - 1}
                onClick={() => choose(i + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <textarea
              placeholder="Add a presenter cue…"
              value={v.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>
          <aside className="inspector">
            <div className="tabs">
              {[Layout, Palette, Sparkles, Clapperboard].map((Icon, j) => {
                const name = ["Edit", "Design", "AI", "Motion"][j];
                return (
                  <button
                    key={j}
                    className={section === name ? "active" : ""}
                    onClick={() => focus(name)}
                  >
                    <Icon />
                    {name === "AI" && p.settings.engine === "analysis"
                      ? "Review"
                      : name}
                  </button>
                );
              })}
            </div>
            {section === "Design" ? (
              <>
                {v.editorial ? (
                  <>
                    <button className="soft" onClick={() => show("templates")}>
                      View all templates
                    </button>
                    <TemplateBrowser p={p} i={i} apply={applyDesign} />
                  </>
                ) : (
                  <Library
                    compact
                    value={style}
                    choose={changeStyle}
                    renderPreview={(t) => (
                      <Canvas
                        p={{ ...p, settings: { ...p.settings, style: t } }}
                        v={v}
                        mini
                      />
                    )}
                  />
                )}
                {p.theme.layouts && (
                  <>
                    <button onClick={() => changeStyle(null)}>
                      Use imported master
                    </button>
                    <Theme p={p} edit={edit} />
                  </>
                )}
              </>
            ) : section === "Motion" ? (
              <Options {...{ v, set, p, edit, show }} />
            ) : section === "AI" ? (
              v.editorial ? (
                <StudioInspector {...{ p, v, set, run, choose }} />
              ) : (
                <Writing {...{ v, req, set, p, save }} />
              )
            ) : (
              <>
                <h3>Slide content</h3>
                {v.editorial && <Evidence {...{ p, v, set }} />}
                <Select
                  label="Layout"
                  options={layouts}
                  value={v.type}
                  onChange={(type) =>
                    set({
                      type,
                      y: !v.y.length && source?.cols.length > 1 ? [1] : v.y,
                      bullets:
                        type === "diagram" && !v.bullets.length
                          ? ["Start", "Process", "Outcome"]
                          : v.bullets,
                    })
                  }
                />
                <label>
                  Headline
                  <textarea
                    aria-label="Headline"
                    value={v.title}
                    onChange={(e) => set({ title: e.target.value })}
                  />
                </label>
                <label>
                  Key message
                  <textarea
                    value={v.message}
                    onChange={(e) => set({ message: e.target.value })}
                  />
                </label>
                {!isChart && v.type !== "title" && (
                  <label>
                    {v.type === "diagram"
                      ? "Stages · one per line"
                      : "Supporting points"}
                    <textarea
                      rows={4}
                      value={v.bullets.join("\n")}
                      onChange={(e) =>
                        set({ bullets: e.target.value.split("\n") })
                      }
                    />
                  </label>
                )}
                {v.editorial && (
                  <>
                    {v.type === "chart" && (
                      <Select
                        label="Plot"
                        options={["bar", "dot", "flow"]}
                        value={placement(style, v).plot}
                        onChange={(plot) =>
                          set({ plot, plotOverride: true, side: undefined })
                        }
                      />
                    )}
                    {v.type === "essay" && v.bullets.length > 0 && (
                      <button onClick={() => set({ alternate: !v.alternate })}>
                        Switch columns
                      </button>
                    )}
                    {p.settings.corpus.series.length > 0 && (
                      <Select
                        label="Source chart"
                        value={v.chart?.id || ""}
                        options={[
                          ["", "No chart"],
                          ...p.settings.corpus.series.map((s) => [
                            s.id,
                            s.name +
                              " / " +
                              s.category +
                              " · " +
                              s.points[0].label +
                              " – " +
                              s.points.at(-1).label,
                          ]),
                        ]}
                        onChange={(id) => {
                          const chart = p.settings.corpus.series.find(
                            (s) => s.id === id,
                          );
                          const refs = p.settings.knowledge.facts
                            .filter((f) => v.evidence.includes(f.id))
                            .flatMap((f) => f.sources);
                          set({
                            chart: chart || null,
                            metric: chart?.id,
                            refs: [
                              ...new Set([
                                ...refs,
                                ...(chart?.points.flatMap((x) => x.refs) || []),
                              ]),
                            ],
                            type: chart ? "chart" : "essay",
                          });
                        }}
                      />
                    )}
                    {[
                      "opening",
                      "closing",
                      "image",
                      "essay",
                      "statement",
                    ].includes(v.type) && (
                      <GeneratePicture
                        key={p.id + "-" + i + "-" + v.origin}
                        preferred={p.settings.provider}
                        apply={(data) => {
                          const asset = "illustration-" + crypto.randomUUID();
                          edit((o) => {
                            o.settings.corpus.assets[asset] = data;
                            Object.assign(o.slides[i], {
                              asset,
                              type: ["opening", "closing"].includes(v.type)
                                ? v.type
                                : "image",
                            });
                          });
                        }}
                      />
                    )}
                    <label>
                      Add a picture
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={async (e) => {
                          const file = e.target.files[0];
                          e.target.value = "";
                          if (!file) return;
                          try {
                            if (file.size > 20000000)
                              throw Error("Choose an image under 20 MB.");
                            const img = await createImageBitmap(file);
                            const canvas = document.createElement("canvas"),
                              scale = Math.min(
                                1,
                                1600 / Math.max(img.width, img.height),
                              );
                            canvas.width = Math.max(
                              1,
                              Math.round(img.width * scale),
                            );
                            canvas.height = Math.max(
                              1,
                              Math.round(img.height * scale),
                            );
                            const ctx = canvas.getContext("2d");
                            ctx.fillStyle = "white";
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            ctx.drawImage(
                              img,
                              0,
                              0,
                              canvas.width,
                              canvas.height,
                            );
                            img.close();
                            const asset = "upload-" + crypto.randomUUID(),
                              data = canvas.toDataURL("image/jpeg", 0.89);
                            edit((o) => {
                              o.settings.corpus.assets[asset] = data;
                              Object.assign(o.slides[i], {
                                asset,
                                type:
                                  v.type === "opening" ? "opening" : "image",
                              });
                            });
                          } catch (err) {
                            notify(err.message);
                          }
                        }}
                      />
                    </label>
                    {Object.keys(p.settings.corpus.assets).length > 0 && (
                      <>
                        <h3>Project pictures</h3>
                        <div className="photos">
                          {Object.entries(p.settings.corpus.assets).map(
                            ([asset, src]) => (
                              <button
                                key={asset}
                                onClick={() =>
                                  set({
                                    asset,
                                    type:
                                      v.type === "opening"
                                        ? "opening"
                                        : "image",
                                    refs: [
                                      ...new Set([
                                        ...v.refs,
                                        ...p.settings.corpus.units
                                          .filter((u) => u.asset === asset)
                                          .map((u) => u.id),
                                      ]),
                                    ],
                                  })
                                }
                              >
                                <img src={src} alt={asset} />
                              </button>
                            ),
                          )}
                        </div>
                        <button
                          onClick={() =>
                            set({
                              asset: null,
                              type: v.type === "image" ? "essay" : v.type,
                            })
                          }
                        >
                          Remove image
                        </button>
                      </>
                    )}
                  </>
                )}
                {!v.editorial && ["image", "title"].includes(v.type) && (
                  <>
                    <h3>Image</h3>
                    <div className="photos">
                      {[...new Set(themes.map((x) => x.image))].map((key) => (
                        <button key={key} onClick={() => set({ image: key })}>
                          <img alt={key} src={art(key)} />
                        </button>
                      ))}
                    </div>
                    <button onClick={() => set({ image: undefined })}>
                      Match automatically
                    </button>
                  </>
                )}
                {isChart && source && (
                  <>
                    <h3>Data source</h3>
                    <Select
                      label="Source"
                      options={p.data.map((a, j) => [j, a.name])}
                      value={v.d}
                      onChange={(x) => {
                        tab(+x);
                        set({ d: +x, x: 0, y: [1] });
                      }}
                    />
                    <Select
                      label="Category"
                      options={source.cols.map((a, j) => [j, a])}
                      value={v.x}
                      onChange={(x) => set({ x: +x })}
                    />
                    {source.cols.map((x, j) => (
                      <label key={j}>
                        <input
                          type="checkbox"
                          checked={v.y.includes(j)}
                          onChange={() =>
                            set({
                              y: v.y.includes(j)
                                ? v.y.filter((a) => a !== j)
                                : [...v.y, j],
                            })
                          }
                        />
                        {x}
                      </label>
                    ))}
                    <Select
                      label="Format"
                      options={["number", "currency", "percent"]}
                      value={v.format || "number"}
                      onChange={(format) => set({ format })}
                    />
                    {["labels", "legend", "grid"].map((x) => (
                      <label key={x}>
                        <input
                          type="checkbox"
                          checked={v[x] ?? x !== "labels"}
                          onChange={(e) => set({ [x]: e.target.checked })}
                        />
                        {x}
                      </label>
                    ))}
                    {(
                      v.colors ||
                      p.settings.style?.palette ||
                      p.theme.palette ||
                      colors
                    ).map((x, j, all) => (
                      <input
                        key={j}
                        type="color"
                        value={x}
                        aria-label={"Color " + j}
                        onChange={(e) =>
                          set({
                            colors: all.map((a, l) =>
                              l === j ? e.target.value : a,
                            ),
                          })
                        }
                      />
                    ))}

                    {["axisX", "axisY", "start", "end"].map((key, j) => (
                      <label key={key}>
                        {["X label", "Y label", "First row", "Last row"][j]}
                        <input
                          type={j > 1 ? "number" : "text"}
                          min="1"
                          value={v[key] || ""}
                          onChange={(e) => set({ [key]: e.target.value })}
                        />
                      </label>
                    ))}
                    <button onClick={() => expand(true)}>
                      Edit spreadsheet
                    </button>
                  </>
                )}
              </>
            )}
          </aside>
        </div>
      )}
      {dataOpen && d && (
        <div className="overlay">
          <article className="wide">
            <button className="exit" onClick={() => expand(false)}>
              Close
            </button>
            <section className="data">
              <div className="row">
                {p.data.map((x, j) => (
                  <button
                    key={j}
                    className={j === k ? "active" : ""}
                    onClick={() => {
                      tab(j);
                      pick([]);
                    }}
                  >
                    {x.name}
                  </button>
                ))}
                <button
                  onClick={() => grid((a) => a.rows.push(a.cols.map(() => "")))}
                >
                  ＋ Row
                </button>
                <button
                  onClick={() =>
                    grid((a) => {
                      a.cols.push("Column " + (a.cols.length + 1));
                      a.rows.forEach((r) => r.push(""));
                    })
                  }
                >
                  ＋ Column
                </button>
              </div>
              {d.rows.length > 100 && (
                <div className="row">
                  <button disabled={!page} onClick={() => setPage(page - 1)}>
                    Previous rows
                  </button>{" "}
                  {page * 100 + 1}–{Math.min(page * 100 + 100, d.rows.length)}{" "}
                  of {d.rows.length}
                  <button
                    disabled={(page + 1) * 100 >= d.rows.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next rows
                  </button>
                </div>
              )}
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      {d.cols.map((x, j) => (
                        <th key={j}>
                          <input
                            value={x}
                            onChange={(e) =>
                              grid((a) => (a.cols[j] = e.target.value))
                            }
                          />
                          <small>{d.meta[j]?.type}</small>
                          <button
                            onClick={() =>
                              grid((a) =>
                                a.rows.sort((r, s) =>
                                  String(r[j]).localeCompare(
                                    String(s[j]),
                                    undefined,
                                    { numeric: true },
                                  ),
                                ),
                              )
                            }
                          >
                            ↑
                          </button>
                          <button
                            disabled={d.cols.length === 1}
                            onClick={() =>
                              edit((o) => {
                                let a = o.data[k];
                                a.cols.splice(j, 1);
                                a.rows.forEach((r) => r.splice(j, 1));
                                o.slides
                                  .filter((b) => b.d === k)
                                  .forEach((b) => {
                                    b.y = b.y
                                      .filter((n) => n !== j)
                                      .map((n) => (n > j ? n - 1 : n));
                                    b.x =
                                      b.x === j ? 0 : b.x > j ? b.x - 1 : b.x;
                                  });
                              })
                            }
                          >
                            ×
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows
                      .slice(page * 100, page * 100 + 100)
                      .map((r, offset) => [r, page * 100 + offset])
                      .map(([r, n]) => (
                        <tr key={n}>
                          <td>
                            <button
                              onClick={() => grid((a) => a.rows.splice(n, 1))}
                            >
                              {n + 1} ×
                            </button>
                          </td>
                          {r.map((x, j) => (
                            <td
                              key={j}
                              className={
                                d.issues.some(
                                  (a) =>
                                    (a.row === n || a.row === -1) &&
                                    (a.column === j || a.column === -1),
                                )
                                  ? "warn"
                                  : ""
                              }
                            >
                              <input
                                value={x}
                                onChange={(e) =>
                                  grid((a) => (a.rows[n][j] = e.target.value))
                                }
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {!guest() && (
                <>
                  <h3>Data health · {d.issues.length} issues</h3>
                  {["error", "warning", "info"].map((x) => (
                    <small key={x}>
                      {d.issues.filter((a) => a.severity === x).length} {x}　
                    </small>
                  ))}
                  <button onClick={() => health("scan")}>Recheck</button>
                  <button onClick={() => health("fix")}>Fix selected</button>
                  <button
                    onClick={() =>
                      confirm("Restore original sheet?") && health("undo")
                    }
                  >
                    Undo fixes
                  </button>
                  <div className="scroll">
                    {d.issues.map((a) => (
                      <label key={a.id}>
                        <input
                          type="checkbox"
                          disabled={!a.drop && a.value === undefined}
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            pick(
                              e.target.checked
                                ? [...selected, a.id]
                                : selected.filter((x) => x !== a.id),
                            )
                          }
                        />{" "}
                        {a.row + 1 || "All"} · {d.cols[a.column] || "Row"} ·{" "}
                        {a.description} — {a.fix}
                      </label>
                    ))}
                  </div>
                </>
              )}
            </section>
          </article>
        </div>
      )}
    </div>
  );
}
function Writing({ p, v, req, set, save }) {
  const [instruction, type] = useState("Make this more concise"),
    [busy, wait] = useState(false);
  const text = [v.title, v.message, ...v.bullets].filter(Boolean).join(". ");
  const data = types.slice(1, 9).includes(v.type);
  return (
    <>
      <h3>Writing assistant</h3>
      <p>Local edits</p>
      <button
        onClick={() =>
          set({
            message: v.message.split(/(?<=[.!?])\s/)[0],
            bullets: v.bullets.slice(0, 3),
          })
        }
      >
        Shorten
      </button>
      {!data && (
        <button
          onClick={() =>
            set({
              type: "diagram",
              bullets: [v.message, ...v.bullets]
                .filter(Boolean)
                .join(". ")
                .split(/[.!?]\s+|, | → /)
                .slice(0, 4)
                .map((x) => x.slice(0, 55)),
              message: "",
            })
          }
        >
          Turn points into a diagram
        </button>
      )}
      <button onClick={() => set({ notes: text })}>
        Draft notes from slide
      </button>
      {guest() && (!globalThis.LanguageModel || data) ? (
        <p>
          Local edits run in this browser. Choose Local AI when starting a new
          deck for full-source planning.
        </p>
      ) : (
        <>
          <h3>AI rewrite</h3>
          <textarea
            value={instruction}
            onChange={(e) => type(e.target.value)}
          />
          <p>
            {guest()
              ? "Uses your browser’s installed model."
              : "Edit this slide with your local Ollama model."}
          </p>
          <button
            disabled={busy}
            className="primary"
            onClick={async () => {
              wait(true);
              try {
                await save();
                const a = guest()
                  ? (await onDevice(text, 1, instruction))[0]
                  : data
                    ? await req("/regenerate", { ...v, ai: true })
                    : (await req("/write", { text, instruction, count: 1 }))[0];
                set({
                  title: a.title,
                  message: a.message,
                  bullets: a.bullets,
                  notes: a.notes,
                  ai: true,
                });
              } finally {
                wait(false);
              }
            }}
          >
            {busy ? "Writing…" : "Rewrite slide"}
          </button>
        </>
      )}
    </>
  );
}
