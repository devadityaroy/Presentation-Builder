import { GeneratePicture } from "./GeneratePicture";
import { Arrange } from "./Arrange";
import { Ask } from "./Ask";
import { Storyboard, StudioInspector, Evidence } from "./Storyboard";
import { Progress } from "./Creation";
import { studio, context, revise, label } from "./studioApi";
import { TemplateBrowser } from "./Previews";
import { firstDirection, placement, pickTemplate } from "./design";
import { choices } from "./Editorial";
import { proof } from "./quality";
import { onDevice } from "./ondevice";
import { prepare, charts, make, insight, matchArt } from "./plan";
import { guest } from "./local";
import { Outline } from "./Outline";
import { Mode, notify } from "./main";
import { Library, themes, Mark, Dialog, art } from "./Library";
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
  Lock,
  LockOpen,
  CheckCircle2,
  Circle,
  Search,
} from "lucide-react";
import { Versions } from "./Versions";
import { Export } from "./Export";
import { Player, Options } from "./Motion";
import { Theme } from "./Theme";
import {
  agendaPosition,
  agendaSlide,
  deckSeconds,
  estimateLabel,
  normaliseProject,
  normaliseSlide,
  QUICK_SLIDES,
  quickSlide,
  replaceInSlides,
  slideSeconds,
} from "./features";
import {
  AuditDialog,
  BriefDialog,
  FindReplace,
  ShortcutsDialog,
} from "./StudioTools";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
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
const TONES = [
  ["", "Theme default"],
  ["#0d1426", "Midnight ink"],
  ["#f8fafc", "Paper white"],
  ["#f4ead8", "Warm sand"],
  ["#eef3f8", "Cool mist"],
  ["#e6f4ee", "Soft sage"],
];
const useStore = create((set) => ({
  p: null,
  past: [],
  future: [],
  load: (p) => {
    if (p) {
      normaliseProject(p);
      syncText(p);
    }
    set({ p, past: [], future: [], dirty: false });
  },
  edit: (fn, verified = false) =>
    set((s) => {
      let p = structuredClone(s.p);
      fn(p);
      normaliseProject(p);
      if (p.settings?.corpus && !verified) {
        delete p.settings.quality;
        p.slides.forEach((v, j) => {
          v.number = j + 1;
          try { v.sourceLine = label(p, v); } catch { v.sourceLine = v.sourceLine || ""; }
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
  useEffect(() => {
    if (!replay) return;
    const t = setTimeout(() => playAgain(0), 1400);
    return () => clearTimeout(t);
  }, [replay]);
  const [view, setView] = useState("stage");
  const [railQuery, setRailQuery] = useState("");
  const [railFilter, setRailFilter] = useState("all");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);
  const [seedColor, setSeedColor] = useState(
    () => localStorage.getItem("autodeck.seed") || "cobalt",
  );
  const shortcutRef = useRef({});
  useEffect(() => {
    document.body.dataset.seed = seedColor;
    localStorage.setItem("autodeck.seed", seedColor);
  }, [seedColor]);
  useEffect(() => {
    const onKey = (e) => {
      const s = shortcutRef.current || {};
      const target = e.target;
      const typing =
        target &&
        typeof target.closest === "function" &&
        target.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']");
      const mod = e.metaKey || e.ctrlKey;
      const key = String(e.key || "").toLowerCase();
      if (key === "escape") {
        if (paletteOpen) {
          e.preventDefault();
          setPaletteOpen(false);
          setCmdQuery("");
          return;
        }
        if (dataOpen) {
          e.preventDefault();
          expand(false);
          return;
        }
      }
      if (mod && key === "k") {
        if (s.blocked && !paletteOpen) return;
        e.preventDefault();
        setPaletteOpen((x) => {
          if (x) setCmdQuery("");
          return !x;
        });
        return;
      }
      if (mod && key === "f") {
        if (s.blocked || typing) return;
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (key === "?" && !typing && !mod && !e.altKey) {
        if (s.blocked) return;
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (mod && key === "d" && !typing) {
        if (s.blocked) return;
        e.preventDefault();
        s.duplicate?.();
        return;
      }
      if (e.altKey && !mod && !typing && ["arrowleft", "arrowright"].includes(key)) {
        if (s.blocked) return;
        e.preventDefault();
        const next = Math.max(
          0,
          Math.min((s.count || 1) - 1, (s.index || 0) + (key === "arrowright" ? 1 : -1)),
        );
        if (next !== s.index) s.choose?.(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, dataOpen]);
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
      let t = setTimeout(() => {
        save().catch(() => {});
      }, 2000);
      return () => clearTimeout(t);
    }
  }, [p, dirty]);
  async function run(action, instruction = "") {
    if (action === "slide" && p.slides[i]?.locked) {
      notify("This slide is locked. Unlock it before regenerating.");
      return;
    }
    if (
      ["deck", "build", "plan", "design", "arrange", "repair"].includes(action) &&
      p.slides.some((s) => s.locked)
    ) {
      notify("Unlock locked slides before running deck-wide changes.");
      return;
    }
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
            imagesOff: p.settings.imagesOff,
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
      <main className="work-loading" role="status">
        <Mark />
        <h2>Preparing your slides…</h2>
      </main>
    );
  const slides = p.slides,
    i = Math.max(0, Math.min(index, slides.length - 1)),
    v = slides[i],
    k = Math.min(sheet, p.data.length - 1),
    d = p.data[k],
    set = (patch) =>
      edit((o) => {
        const slide = o.slides[i];
        if (!slide) return;
        const keys = Object.keys(patch || {});
        const allowLocked = keys.length && keys.every((k) => ["locked", "reviewed"].includes(k));
        if (slide.locked && !allowLocked) return;
        Object.assign(slide, patch);
      }),
    grid = (fn) => {
      pick([]);
      edit((o) => {
        fn(o.data[k]);
        o.slides
          .filter((a) => a.ai && a.d === k && !a.locked)
          .forEach((a) => (a.review = true));
      });
    };
  const choose = (j) => {
    go(j);
    setView("stage");
    const nextD = slides[j]?.d;
    tab(Number.isFinite(nextD) && nextD >= 0 ? nextD : 0);
    pick([]);
    playAgain(0);
  };
  const duplicateCurrent = () => {
    if (!v) return;
    if (v.locked) return notify("Unlock this slide before duplicating it.");
    edit((o) =>
      o.slides.splice(i + 1, 0, {
        ...structuredClone(v),
        origin: crypto.randomUUID(),
        reviewed: false,
      }),
    );
    go(i + 1);
  };
  const toggleLock = () => {
    if (!v) return;
    set({ locked: !v.locked });
    notify(
      v.locked
        ? "Slide unlocked."
        : "Slide locked. Edits and deck-wide tools skip it.",
    );
  };
  const toggleReviewed = () => {
    if (!v) return;
    set({ reviewed: !v.reviewed });
    notify(
      v.reviewed
        ? "Marked as still needing review."
        : "Slide marked as reviewed.",
    );
  };
  const addQuick = (kind, menu) => {
    menu?.removeAttribute("open");
    const next = normaliseSlide(quickSlide(kind, crypto.randomUUID()));
    edit((o) => o.slides.splice(i + 1, 0, next));
    go(i + 1);
    focus("Edit");
  };
  const addAgenda = () => {
    const existing = slides.findIndex((s) => s.agenda);
    if (existing >= 0) {
      if (slides[existing].locked)
        return notify("Unlock the existing agenda slide first.");
      const next = agendaSlide(
        slides,
        slides[existing].origin || "agenda-" + crypto.randomUUID(),
      );
      if (!next) return notify("Add at least two titled slides first.");
      edit((o) => {
        o.slides[existing] = next;
      });
      go(existing);
      notify("Agenda refreshed from the slide titles.");
      return;
    }
    const next = agendaSlide(slides, "agenda-" + crypto.randomUUID());
    if (!next) return notify("Add at least two titled slides first.");
    const at = agendaPosition(slides);
    edit((o) => o.slides.splice(at, 0, next));
    go(at);
    notify("Agenda inserted after the opening.");
  };
  const replaceAcrossDeck = (query, replacement, opts) => {
    const result = replaceInSlides(p.slides, query, replacement, opts);
    if (!result.replaced) {
      notify(
        result.lockedMatches
          ? "Those matches are on locked slides. Unlock them first."
          : "No matches to replace.",
      );
      return;
    }
    edit((o) => {
      o.slides = result.slides;
    });
    notify(
      `Replaced ${result.replaced} ${result.replaced === 1 ? "match" : "matches"} across ${result.changedSlides} ${result.changedSlides === 1 ? "slide" : "slides"}.` +
        (result.lockedMatches
          ? ` Skipped ${result.lockedMatches} inside locked slides.`
          : ""),
    );
  };
  const pngName = () => "Slide-" + String(i + 1).padStart(2, "0") + ".png";
  async function currentPng() {
    const { renderSlide } = await import("./render");
    return renderSlide(p, i);
  }
  async function downloadCurrentPng() {
    if (pngBusy) return;
    setPngBusy(true);
    try {
      const data = await currentPng();
      const { downloadBlob } = await import("./render");
      downloadBlob(await (await fetch(data)).blob(), pngName());
      notify("Slide downloaded as PNG.");
    } catch (e) {
      notify(e.message || "Could not render this slide.");
    } finally {
      setPngBusy(false);
    }
  }
  async function copyCurrentPng() {
    if (pngBusy) return;
    setPngBusy(true);
    let data;
    try {
      data = await currentPng();
      const blob = await (await fetch(data)).blob();
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
        throw Error("Clipboard images are not supported in this browser.");
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      notify("Slide copied to clipboard as PNG.");
    } catch (e) {
      if (data) {
        try {
          const { downloadBlob } = await import("./render");
          downloadBlob(await (await fetch(data)).blob(), pngName());
          notify("Clipboard images are unavailable here — slide downloaded as PNG.");
        } catch (err) {
          notify(err.message || e.message || "Could not copy this slide.");
        }
      } else notify(e.message || "Could not render this slide.");
    } finally {
      setPngBusy(false);
    }
  }
  const health = async (action) => {
    try {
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
    } catch (e) {
      notify(e.message || "Could not update data health.");
    } finally {
      pick([]);
    }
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
  shortcutRef.current = {
    blocked: !!(
      !v ||
      step ||
      panel ||
      dataOpen ||
      paletteOpen ||
      findOpen ||
      shortcutsOpen ||
      briefOpen ||
      auditOpen
    ),
    index: i,
    count: slides.length,
    choose,
    duplicate: duplicateCurrent,
  };
  const reviewCount = slides.filter((s) => s.reviewed).length;
  const deckEstimate = deckSeconds(slides);
  return (
    <div className={v ? "work" : "work planning"}>
      <div className="tools row">
        <button
          aria-label="Back to decks"
          onClick={async () => {
            if (dirty) {
              try { await save(); } catch (err) { notify(err.message); return; }
            }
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
        {v && <>
        <button
          className="soft"
          title="Command Palette (⌘K / Ctrl+K)"
          onClick={() => setPaletteOpen(true)}
        >
          ⌘K Actions
        </button>
        <button
          title="Find & replace across the deck (⌘F)"
          onClick={() => setFindOpen(true)}
        >
          <Search /> Find
        </button>
        <button
          title="Open the executive brief"
          onClick={() => setBriefOpen(true)}
        >
          <FileText /> Brief
        </button>
        <button
          title="Run the instant deck audit"
          onClick={() => setAuditOpen(true)}
        >
          <CheckCircle2 /> Audit
        </button>
        </>}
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
          </>
        )}
      </div>
      {v && panel === "templates" && v.editorial && (
        <Dialog wide close={() => show("")}>
          <TemplateBrowser p={p} i={i} apply={applyDesign} expanded />
        </Dialog>
      )}
      {v && panel === "play" && <Player key={p.id + ":" + i} {...{ p, i, show }} />}
      {v && panel === "share" && <Share {...{ p, save, path, show }} />}
      {v && panel === "export" && <Export {...{ save, path, show, p }} />}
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
              <small title={"Estimated speaking time " + estimateLabel(deckEstimate)}>
                {slides.length}
              </small>
            </div>
            {p.settings.corpus && <Arrange p={p} run={run} />}
            {v.editorial ? (
              <details className="quick-add">
                <summary className="soft add">
                  <Plus /> Add slide
                </summary>
                <div className="quick-add-menu">
                  {QUICK_SLIDES.map((item) => (
                    <button
                      type="button"
                      key={item.key}
                      onClick={(e) =>
                        addQuick(item.key, e.currentTarget.closest("details"))
                      }
                    >
                      <b>{item.label}</b>
                      <small>{item.hint}</small>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.closest("details")?.removeAttribute("open");
                      addAgenda();
                    }}
                  >
                    <b>Agenda</b>
                    <small>Auto-built from slide titles</small>
                  </button>
                </div>
              </details>
            ) : (
              <button
                className="soft add"
                onClick={() => {
                  edit((o) =>
                    o.slides.splice(i + 1, 0, make("New idea")),
                  );
                  go(i + 1);
                  focus("Edit");
                }}
              >
                <Plus /> Add slide
              </button>
            )}
            <div className="rail-filter">
              <input
                aria-label="Filter slides"
                placeholder="Filter slides…"
                value={railQuery}
                onChange={(e) => setRailQuery(e.target.value)}
              />
              <div className="row">
                {[
                  ["all", "All"],
                  ["chart", "Charts"],
                  ["table", "Tables"],
                  ["text", "Text"],
                  ["review", "To review"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={railFilter === key ? "active" : ""}
                    onClick={() => setRailFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="slide-strip">
            {slides
              .map((a, j) => ({ a, j }))
              .filter(({ a }) => {
                const matchFilter =
                  railFilter === "all" ||
                  (railFilter === "chart" && a.type === "chart") ||
                  (railFilter === "table" && a.type === "table") ||
                  (railFilter === "text" &&
                    !["chart", "table"].includes(a.type)) ||
                  (railFilter === "review" && !a.reviewed);
                const q = railQuery.trim().toLowerCase();
                const matchText =
                  !q ||
                  a.title?.toLowerCase().includes(q) ||
                  a.message?.toLowerCase().includes(q);
                return matchFilter && matchText;
              })
              .map(({ a, j }) => (
              <button
                key={j}
                className={
                  "thumb " +
                  (j === i ? "active " : "") +
                  (a.locked ? "locked " : "") +
                  (a.reviewed ? "done" : "")
                }
                draggable={!a.locked}
                onDragStart={() => (drag.current = j)}
                onDragEnd={() => (drag.current = undefined)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (a.locked || !Number.isInteger(drag.current) || slides[drag.current]?.locked) return;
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
                  {j + 1} · {estimateLabel(slideSeconds(a))}{" "}
                  {a.locked ? "🔒 " : ""}
                  {a.reviewed ? "✓ " : ""}
                  {a.review ? "Review · " : ""}
                  {a.title}
                </div>
              </button>
            ))}
            </div>
          </aside>
          <div className="stage">
            <div className="row context">
              <small className="grow">
                Slide {i + 1} / {slides.length}　·　{v.type}　·　
                {estimateLabel(slideSeconds(v))} talk
                {v.kpis?.length ? ` · ${v.kpis.length} KPIs` : ""}
                {v.locked ? " · Locked" : ""}
                {v.reviewed ? " · Reviewed" : ""}
              </small>
              <button
                title="Move slide up"
                disabled={i === 0 || v.locked}
                onClick={() => {
                  edit((o) =>
                    o.slides.splice(i - 1, 0, ...o.slides.splice(i, 1)),
                  );
                  go(i - 1);
                }}
              >
                ↑
              </button>
              <button
                title="Move slide down"
                disabled={i === slides.length - 1 || v.locked}
                onClick={() => {
                  edit((o) =>
                    o.slides.splice(i + 1, 0, ...o.slides.splice(i, 1)),
                  );
                  go(i + 1);
                }}
              >
                ↓
              </button>
              <button
                className={v.reviewed ? "active" : ""}
                title={
                  v.reviewed
                    ? "Marked as reviewed. Click to clear."
                    : "Mark this slide as reviewed"
                }
                onClick={toggleReviewed}
              >
                {v.reviewed ? <CheckCircle2 /> : <Circle />}
                {v.reviewed ? "Reviewed" : "Mark reviewed"}
              </button>
              <button
                className={v.locked ? "active" : ""}
                title={
                  v.locked
                    ? "Unlock this slide to edit it again"
                    : "Lock this slide against edits and bulk tools"
                }
                onClick={toggleLock}
              >
                {v.locked ? <LockOpen /> : <Lock />}
                {v.locked ? "Unlock" : "Lock"}
              </button>
              <button
                title="Copy slide Markdown"
                onClick={async () => {
                  const md = [
                    `## ${v.title}`,
                    v.message,
                    ...(v.bullets || []).map((b) => `- ${b}`),
                  ]
                    .filter(Boolean)
                    .join("\n");
                  if (!navigator.clipboard) return notify("Clipboard access is unavailable in this browser.");
                  await navigator.clipboard.writeText(md);
                  notify("Slide copied as Markdown.");
                }}
              >
                Copy md
              </button>
              <button
                title="Copy this slide to the clipboard as a PNG image"
                disabled={pngBusy}
                onClick={copyCurrentPng}
              >
                {pngBusy ? "Rendering…" : "Copy PNG"}
              </button>
              <button
                title="Flip slide dark/light contrast"
                disabled={v.locked}
                onClick={() =>
                  set({
                    paper:
                      v.paper === "#0d1426"
                        ? "#f8fafc"
                        : v.paper === "#f8fafc"
                          ? undefined
                          : "#0d1426",
                    colors: undefined,
                  })
                }
              >
                Invert
              </button>
              <button onClick={() => setView((x) => (x === "grid" ? "stage" : "grid"))}>
                {view === "grid" ? "Single slide" : "Grid view"}
              </button>
              {v.type === "chart" && v.chart && (
                <button
                  disabled={v.locked}
                  onClick={() => {
                    const order = v.chart.points.every(p=>p.value>0) && v.chart.points.length>1 ? ["bar", "flow", "line", "pie", "donut", "dot"] : ["bar","flow","line","dot"];
                    const cur = v.plot || "bar";
                    const next = order[(order.indexOf(cur) + 1) % order.length];
                    set({ plot: next, plotOverride: true });
                  }}
                >
                  Plot: {v.plot || "auto"}
                </button>
              )}
              {v.type === "table" && v.matrix && (
                <button disabled={v.locked} onClick={() => set({ heat: !v.heat })}>
                  {v.heat ? "Standard table" : "Heat map"}
                </button>
              )}
              {v.editorial && (
                <button onClick={() => playAgain((x) => x + 1)}>
                  <Play /> Replay motion
                </button>
              )}
              <button
                title="Duplicate"
                disabled={v.locked}
                onClick={duplicateCurrent}
              >
                <Copy />
              </button>
              <button
                title="Delete"
                disabled={slides.length === 1 || v.locked}
                onClick={() => {
                  edit((o) => o.slides.splice(i, 1));
                  go(Math.max(0, i - 1));
                }}
              >
                <Trash2 />
              </button>
            </div>
            {view === "grid" ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                  gap: 12,
                  padding: "8px 0",
                }}
              >
                {slides.map((s, idx) => (
                  <button
                    key={s.origin || idx}
                    className={idx === i ? "active" : ""}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      padding: 6,
                      textAlign: "left",
                      borderRadius: 10,
                      border:
                        idx === i
                          ? "2px solid var(--accent, #0ea5e9)"
                          : "1px solid rgba(128,128,128,0.28)",
                      background: "transparent",
                    }}
                    onClick={() => choose(idx)}
                  >
                    <div className="mini" style={{ width: "100%" }}>
                      <Canvas p={p} v={s} mini />
                    </div>
                    <small style={{ fontWeight: 600 }}>
                      {idx + 1}. {s.title}
                    </small>
                  </button>
                ))}
              </div>
            ) : (
              <div onDoubleClick={() => focus("Edit")}>
                <Canvas key={i + "-" + replay} p={p} v={v} play={replay > 0} />
              </div>
            )}
            <Ask key={i} {...{ p, i, v, set }} locked={!!v.locked} />
            <div className="row">
              <h3 className="grow">Speaker notes</h3>
              <small>{estimateLabel(slideSeconds(v))}</small>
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
              placeholder={
                v.locked
                  ? "Unlock this slide to edit speaker notes…"
                  : "Add a presenter cue…"
              }
              disabled={!!v.locked}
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
            {v.locked && (
              <div className="locked-banner" role="status">
                <Lock />
                <span className="grow">
                  This slide is locked. Unlock it to edit again.
                </span>
                <button type="button" onClick={toggleLock}>
                  <LockOpen /> Unlock
                </button>
              </div>
            )}
            <fieldset className="inspector-fields" disabled={!!v.locked}>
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
                <StudioInspector key={v.origin || i} {...{ p, v, set, run, choose }} />
              ) : (
                <Writing key={v.origin || i} {...{ v, req, set, p, save }} />
              )
            ) : (
              <>
                <h3>Slide content</h3>
                {v.editorial && (
                  <div className="tone-picker">
                    <small>Background tone</small>
                    <div className="tone-row">
                      {TONES.map(([color, label]) => (
                        <button
                          type="button"
                          key={label}
                          className={
                            (color ? v.paper === color : !v.paper)
                              ? "active"
                              : ""
                          }
                          style={color ? { background: color } : undefined}
                          title={label}
                          aria-label={"Background: " + label}
                          onClick={() => set({ paper: color || undefined })}
                        >
                          {!color && <span>Auto</span>}
                        </button>
                      ))}
                      <label
                        className="tone-custom"
                        title="Custom background colour"
                      >
                        <input
                          type="color"
                          aria-label="Custom background colour"
                          value={v.paper || "#ffffff"}
                          onChange={(e) => set({ paper: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                )}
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
                        options={["bar", "flow", "line", "pie", "donut", "dot"]}
                        value={placement(style, v).plot}
                        onChange={(plot) =>
                          set({ plot, plotOverride: true, side: undefined })
                        }
                      />
                    )}
                    <details className="deck-tools" open>
                      <summary>Deck intelligence &amp; bulk tools</summary>
                      {(() => {
                        const readyCount = slides.filter(
                          (s) =>
                            s.title?.trim() &&
                            s.message?.trim() &&
                            (s.notes?.trim() || s.bullets?.length),
                        ).length;
                        const pct = Math.round(
                          (readyCount / Math.max(1, slides.length)) * 100,
                        );
                        return (
                          <div className="readiness-meter">
                            <div className="row">
                              <small className="grow">Deck readiness</small>
                              <small>{pct}%</small>
                            </div>
                            <progress value={pct} max={100} />
                          </div>
                        );
                      })()}
                      <small>
                        {slides.length} slides ·{" "}
                        {slides.filter((s) => s.type === "chart").length} charts ·{" "}
                        {slides.filter((s) => s.type === "table").length} tables ·{" "}
                        {p.settings.recordCount?.toLocaleString() || 0} records ·{" "}
                        {(() => {
                          const words = slides
                            .flatMap((s) => [
                              s.title,
                              s.message,
                              ...(s.bullets || []),
                              s.notes,
                            ])
                            .filter(Boolean)
                            .join(" ")
                            .trim()
                            .split(/\s+/).length;
                          return `${words} words (~${Math.max(1, Math.round(words / 135))} min)`;
                        })()}
                      </small>
                      <button
                        onClick={() =>
                          edit((o) => {
                            const next = pickTemplate(
                              {
                                title: o.title,
                                briefing: o.slides.some((s) => s.editorial),
                              },
                              o.settings?.direction || o.title || "",
                            );
                            o.settings.style = {
                              ...next,
                              adaptive: true,
                            };
                          })
                        }
                      >
                        Shuffle matching template
                      </button>
                      <button
                        onClick={() =>
                          edit((o) => {
                            const cycle = ["bar", "dot"];
                            let k = 0;
                            o.slides.forEach((s) => {
                              if (!s.locked && s.type === "chart" && s.chart) {
                                s.plot = /month|date|quarter|year|week/i.test(s.chart.category)
                              ? "line" : s.chart.name === "Records" && s.chart.points.length<=6 && s.chart.points.every(p=>p.value>0)
                                ? "donut" : cycle[k++ % cycle.length];
                                s.plotOverride = true;
                              }
                            });
                          })
                        }
                      >
                        Diversify all chart types
                      </button>
                      <button
                        onClick={() =>
                          edit((o) =>
                            o.slides.forEach((s) => {
                              if (s.locked) return;
                              const bullets = [...(s.bullets || [])];
                              if (
                                s.type === "chart" &&
                                s.chart?.points?.length >= 2 &&
                                bullets.length < 3
                              ) {
                                const pts = s.chart.points;
                                const sorted = [...pts].sort(
                                  (a, b) => Number(b.value) - Number(a.value),
                                );
                                const top = sorted[0],
                                  low = sorted.at(-1);
                                const total = pts.reduce(
                                  (acc, x) => acc + (Number(x.value) || 0),
                                  0,
                                );
                                const note = `Spread: ${top.label} (${top.display || top.value}) vs ${low.label} (${low.display || low.value}); ${pts.length} groups total ${total.toLocaleString(undefined, { maximumFractionDigits: 1 })}.`;
                                if (!bullets.includes(note)) bullets.push(note);
                                s.bullets = bullets;
                              } else if (
                                s.type === "table" &&
                                s.matrix?.length > 2 &&
                                bullets.length < 3
                              ) {
                                const note = `Covers ${s.matrix.length - 1} rows across ${s.matrix[0].length} columns.`;
                                if (!bullets.includes(note)) bullets.push(note);
                                s.bullets = bullets;
                              }
                            }),
                          )
                        }
                      >
                        Enrich slides with data stats
                      </button>
                      <button
                        onClick={() =>
                          edit((o) => {
                            const kpis = o.slides
                              .flatMap((s) => s.kpis || [])
                              .slice(0, 3);
                            const bullets = o.slides
                              .filter((s) => s.type === "chart" || s.type === "table")
                              .slice(0, 3)
                              .map((s) => `${s.title}: ${s.message}`);
                            const summarySlide = normaliseSlide({
                              editorial: true,
                              origin: "summary-" + crypto.randomUUID(),
                              role: "body",
                              type: "essay",
                              section: "Executive Action Plan",
                              title: "Key metrics & recommended next steps",
                              message:
                                "Consolidated priorities and headline indicators across the workbook.",
                              kpis,
                              bullets:
                                bullets.length > 0
                                  ? bullets
                                  : [
                                      "Prioritize top-performing segments identified in the breakdown.",
                                      "Audit low-margin or outlier categories before next review.",
                                    ],
                              notes:
                                "Auto-generated executive action summary from workbook highlights.",
                              d: -1,
                              x: 0,
                              y: [],
                              animation: {},
                              refs: [],
                              evidence: [],
                            });
                            const pos = Math.max(1, o.slides.length - 1);
                            o.slides.splice(pos, 0, summarySlide);
                          })
                        }
                      >
                        Insert action summary slide
                      </button>
                      <button
                        onClick={() =>
                          edit((o) =>
                            o.slides.forEach((s) => {
                              if (!s.locked && !s.notes?.trim())
                                s.notes = [s.title, s.message, ...(s.bullets || [])]
                                  .filter(Boolean)
                                  .join(" — ");
                            }),
                          )
                        }
                      >
                        Auto-fill empty speaker notes
                      </button>
                      <button
                        onClick={() => {
                          edit((o) => {
                            const body = o.slides.filter(
                              (s) => s.type !== "opening" && s.type !== "closing",
                            );
                            const kpis = o.slides
                              .flatMap((s) => s.kpis || [])
                              .slice(0, 3);
                            const bullets = body
                              .slice(0, 3)
                              .map((s) => `${s.title}: ${s.message}`);
                            const anchor = body.at(-1) || o.slides[0];
                            const closing = normaliseSlide({
                              editorial: true,
                              origin: "closing-" + crypto.randomUUID(),
                              role: "closing",
                              type: "closing",
                              section: "Conclusion",
                              title: "Conclusion & key takeaways",
                              keepHeadline: true,
                              message:
                                "Takeaway: " +
                                (anchor?.message ||
                                  "Review the key findings and confirm next actions."),
                              kpis,
                              bullets:
                                bullets.length > 0
                                  ? bullets
                                  : [
                                      "Takeaway: Review key findings and confirm next actions.",
                                    ],
                              notes:
                                "Closing conclusion with the overall takeaway and supporting evidence.",
                              d: -1,
                              x: 0,
                              y: [],
                              animation: {},
                              refs: [],
                              evidence: [],
                              chart: null,
                              asset: null,
                              emphasis: "",
                            });
                            if (o.slides.at(-1)?.type === "closing") {
                              o.slides[o.slides.length - 1] = closing;
                            } else {
                              o.slides.push(closing);
                            }
                          });
                          go(slides.length - (slides.at(-1)?.type === "closing" ? 1 : 0));
                        }}
                      >
                        Add / refresh conclusion slide
                      </button>
                    </details>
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
                              libraryCover: null,
                              hideArtwork: false,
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
                                libraryCover: null,
                                hideArtwork: false,
                                type:
                                  ["opening","closing"].includes(v.type) ? v.type : "image",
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
                                    libraryCover: null,
                                    hideArtwork: false,
                                    type:
                                      ["opening","closing"].includes(v.type)
                                        ? v.type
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
                        {v.asset && (
                          <button
                            onClick={() =>
                              set({
                                asset: null,
                                hideArtwork: true,
                                type: v.type === "image" ? "essay" : v.type,
                              })
                            }
                          >
                            Remove image
                          </button>
                        )}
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
            </fieldset>
          </aside>
        </div>
      )}
      {paletteOpen &&
        createPortal(
          <div
            className="overlay"
            onMouseDown={(e) => {
              if (e.target !== e.currentTarget) return;
              setPaletteOpen(false);
              setCmdQuery("");
            }}
          >
            <article role="dialog" aria-modal="true">
              <button
                aria-label="Close"
                className="exit"
                onClick={() => {
                  setPaletteOpen(false);
                  setCmdQuery("");
                }}
              >
                ×
              </button>
              <h2>Quick Actions (⌘K)</h2>
              <input
                autoFocus
                placeholder="Filter slides or type an action…"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
              />
              <div className="cmd-list">
                {[
                  ["Present deck", () => (v ? show("play") : notify("Build slides before presenting."))],
                  [
                    "Toggle grid view",
                    () => setView((x) => (x === "grid" ? "stage" : "grid")),
                  ],
                  [
                    "Shuffle matching template",
                    () =>
                      edit((o) => {
                        const next = pickTemplate(
                          { ...o.settings, outline: o.slides },
                          o.settings?.direction || o.title || "",
                        );
                        o.settings.style = {
                          ...next,
                          adaptive: true,
                        };
                      }),
                  ],
                  [
                    "Diversify all chart types",
                    () =>
                      edit((o) => {
                        const cycle = ["bar", "dot"];
                        let k = 0;
                        o.slides.forEach((s) => {
                          if (!s.locked && s.type === "chart" && s.chart) {
                            s.plot = /month|date|quarter|year|week/i.test(s.chart.category)
                              ? "line" : s.chart.name === "Records" && s.chart.points.length<=6 && s.chart.points.every(p=>p.value>0)
                                ? "donut" : cycle[k++ % cycle.length];
                            s.plotOverride = true;
                          }
                        });
                      }),
                  ],
                  [
                    "Auto-fill empty speaker notes",
                    () =>
                      edit((o) =>
                        o.slides.forEach((s) => {
                          if (!s.locked && !s.notes?.trim())
                            s.notes = [
                              s.title,
                              s.message,
                              ...(s.bullets || []),
                            ]
                              .filter(Boolean)
                              .join(" — ");
                        }),
                      ),
                  ],
                  ["Find & replace across deck", () => setFindOpen(true)],
                  ["Open the executive brief", () => setBriefOpen(true)],
                  ["Run instant deck audit", () => setAuditOpen(true)],
                  ...(v?.editorial ? [["Add or refresh agenda slide", addAgenda]] : []),
                  ["Download current slide as PNG", downloadCurrentPng],
                  ["Copy current slide PNG to clipboard", copyCurrentPng],
                  ["Keyboard shortcuts", () => setShortcutsOpen(true)],
                  ["Open Export dialog", () => (v ? show("export") : notify("Build slides before exporting."))],
                  ["Open Share dialog", () => (v ? show("share") : notify("Build slides before sharing."))],
                  ["Browse 42 templates", () => (v?.editorial ? show("templates") : notify("Templates are available after slides are built."))],
                  ...slides.map((s, idx) => [
                    `Go to Slide ${idx + 1}: ${s.title || "Untitled"}`,
                    () => choose(idx),
                  ]),
                ]
                  .filter(([itemLabel]) =>
                    itemLabel
                      .toLowerCase()
                      .includes(cmdQuery.trim().toLowerCase()),
                  )
                  .map(([itemLabel, fn], idx) => (
                    <button
                      key={idx}
                      className="soft"
                      onClick={() => {
                        fn();
                        setPaletteOpen(false);
                        setCmdQuery("");
                      }}
                    >
                      {itemLabel}
                    </button>
                  ))}
              </div>
            </article>
          </div>,
          document.body,
        )}
      {findOpen && (
        <FindReplace
          p={p}
          close={() => setFindOpen(false)}
          replace={replaceAcrossDeck}
          focusSlide={choose}
        />
      )}
      {shortcutsOpen && (
        <ShortcutsDialog close={() => setShortcutsOpen(false)} />
      )}
      {briefOpen && <BriefDialog p={p} close={() => setBriefOpen(false)} />}
      {auditOpen && (
        <AuditDialog p={p} close={() => setAuditOpen(false)} jump={choose} />
      )}
      {dataOpen && d && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && expand(false)}>
          <article className="wide" role="dialog" aria-modal="true">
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
