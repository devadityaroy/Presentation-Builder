import { carry } from "./transition";
import { flushSync, createPortal } from "react-dom";
import React, { useState, useEffect } from "react";
import { motion, useReducedMotion, animate } from "framer-motion";
import { Canvas } from "./Canvas";
import { Select } from "./Workspace";
import { formatClock, rehearsalSummary, slideSeconds } from "./features";
import { ShortcutsDialog } from "./StudioTools";
export function Counter({ value, fmt, duration, delay }) {
  const [n, set] = useState(0);
  useEffect(() => {
    const anim = animate(0, value, { duration, delay, onUpdate: set });
    return () => anim.stop();
  }, [value, duration, delay]);
  return fmt(Math.round(n * 100) / 100);
}
export function Options({ v, set, p, edit, show }) {
  const [el, pick] = useState("title"),
    a = v.animation[el] || { type: "fade", duration: 0.6, delay: 0, order: 0 };
  if (v.editorial)
    return (
      <>
        <h3>Presenter motion</h3>
        <p>
          Guided motion carries a chart into the next slide. Sequences build in
          order. Choose restrained for shorter transitions.
        </p>
        <Select
          label="Slide motion"
          value={v.motion || "guided"}
          options={["guided", "restrained", "none"]}
          onChange={(motion) => set({ motion })}
        />
        <Select
          label="Deck transition"
          value={p.settings.transition || "guided"}
          options={["guided", "slide", "morph", "zoom", "flip", "cube", "tilt3d", "none"]}
          onChange={(transition) =>
            edit((o) => (o.settings.transition = transition))
          }
        />
        <button onClick={() => show("play")}>Preview animation</button>
        <p>Browser only. Reduced motion overrides playback.</p>
      </>
    );
  const patch = (x) =>
    set({ animation: { ...v.animation, [el]: { ...a, ...x } } });
  return (
    <>
      <h3>Animation</h3>
      <Select
        label="Transition"
        value={p.settings.transition || "fade"}
        options={["fade", "slide", "zoom", "morph", "parallax"]}
        onChange={(x) => edit((o) => (o.settings.transition = x))}
      />
      {["Subtle", "Dynamic", "None"].map((x, i) => (
        <button
          key={x}
          onClick={() =>
            set({
              animation: Object.fromEntries(
                ["title", "message", "chart", "bullet"].map((key, j) => [
                  key,
                  {
                    type: ["fade", "wipe", "none"][i],
                    duration: i === 1 ? 0.9 : 0.45,
                    order: j,
                    delay: 0,
                  },
                ]),
              ),
            })
          }
        >
          {x}
        </button>
      ))}
      <Select
        label="Element"
        options={["title", "message", "chart", "bullet"]}
        value={el}
        onChange={pick}
      />
      <Select
        label="Entrance"
        options={["fade", "wipe", "appear", "none"]}
        value={a.type}
        onChange={(type) => patch({ type })}
      />
      {["duration", "delay", "order"].map((x) => (
        <label key={x}>
          {x}
          <input
            type="number"
            min="0"
            step=".1"
            value={a[x]}
            onChange={(e) => patch({ [x]: +e.target.value })}
          />
        </label>
      ))}
      <button onClick={() => show("play")}>Preview animation</button>
    </>
  );
}
export function Player({ p, i, show }) {
  const [n, set] = useState(i),
    [key, replay] = useState(0),
    [auto, setAuto] = useState(false),
    [speed, setSpeed] = useState(6),
    [laser, setLaser] = useState(false),
    [notesOpen, setNotesOpen] = useState(false),
    [blackout, setBlackout] = useState(false),
    [overview, setOverview] = useState(false),
    [presenter, setPresenter] = useState(false),
    [reportOpen, setReportOpen] = useState(false),
    [shortcuts, setShortcuts] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [timings, setTimings] = useState(() => p.slides.map(() => 0)),
    [timerMins, setTimerMins] = useState(5),
    [countdown, setCountdown] = useState(0),
    [timerRun, setTimerRun] = useState(false),
    [timerDone, setTimerDone] = useState(false),
    [spot, setSpot] = useState({ x: -100, y: -100 }),
    reduce = useReducedMotion();
  const frame = React.useRef(),
    stop = React.useRef(),
    current = React.useRef(i),
    countdownRef = React.useRef(countdown);
  countdownRef.current = countdown;
  const clear = () => {
    stop.current?.();
    stop.current = null;
  };
  useEffect(() => clear, []);
  useEffect(() => {
    const id = setInterval(() => setElapsed((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (blackout || reportOpen) return;
    const id = setInterval(() => {
      setTimings((list) => {
        const next = [...list];
        const at = current.current;
        next[at] = (next[at] || 0) + 1;
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [blackout, reportOpen]);
  const moveRef = React.useRef(() => {});
  useEffect(() => {
    moveRef.current = move;
  });
  useEffect(() => {
    if (!auto || blackout || reportOpen || overview) return;
    const id = setInterval(() => {
      if (current.current < p.slides.length - 1) moveRef.current(1);
      else setAuto(false);
    }, speed * 1000);
    return () => clearInterval(id);
  }, [auto, speed, p.slides.length, blackout, reportOpen, overview]);
  useEffect(() => {
    if (!timerRun) return;
    if (countdown <= 0) {
      setTimerRun(false);
      return;
    }
    const id = setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(0);
        setTimerRun(false);
        setTimerDone(true);
      } else setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [timerRun, countdown]);
  const move = (d) => {
    const prev = current.current,
      next = Math.max(0, Math.min(p.slides.length - 1, prev + d));
    if (next === prev) return;
    clear();
    current.current = next;
    const jump = () => flushSync(() => set(next));
    const a = p.slides[prev],
      b = p.slides[next];
    const fx = p.settings.transition;
    if (reduce || a.motion === "none" || b.motion === "none" || fx === "none")
      return jump();
    if (a.editorial && b.editorial && ["guided", "morph"].includes(fx)) {
      stop.current = carry(
        frame.current,
        jump,
        Math.sign(d),
        b.motion === "restrained",
      );
      return;
    }
    if (fx === "morph" && document.startViewTransition)
      document.startViewTransition(jump);
    else jump();
  };
  const jumpTo = (idx) => {
    clear();
    current.current = idx;
    set(idx);
  };
  useEffect(() => {
    const fn = (e) => {
      const tag = e.target?.tagName;
      const typing =
        ["INPUT", "TEXTAREA", "SELECT"].includes(tag) ||
        e.target?.isContentEditable;
      if (e.key === "Escape") {
        e.preventDefault();
        if (shortcuts) return setShortcuts(false);
        if (reportOpen) return setReportOpen(false);
        if (overview) return setOverview(false);
        if (notesOpen) return setNotesOpen(false);
        if (blackout) return setBlackout(false);
        if (presenter) return setPresenter(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
          return;
        }
        show("");
        return;
      }
      if (typing || shortcuts) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const lower = String(e.key || "").toLowerCase();
      if (e.key === "Home") { e.preventDefault(); jumpTo(0); }
      if (e.key === "End") { e.preventDefault(); jumpTo(p.slides.length - 1); }
      if (e.key === " " && tag !== "BUTTON") {
        e.preventDefault();
        move(1);
      }
      if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
      if (lower === "n") setNotesOpen((x) => !x);
      if (lower === "l") setLaser((x) => !x);
      if (lower === "b") setBlackout((x) => !x);
      if (lower === "g") setOverview((x) => !x);
      if (lower === "p") setPresenter((x) => !x);
      if (lower === "r") setReportOpen((x) => !x);
      if (lower === "t") {
        if (countdownRef.current > 0) setTimerRun((x) => !x);
        else {
          setTimerDone(false);
          setCountdown(timerMins * 60);
          setTimerRun(true);
        }
      }
      if (e.key === "?") setShortcuts((x) => !x);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [reduce, p, shortcuts, reportOpen, presenter, timerMins, overview, notesOpen, blackout]);
  const activeSlide = p.slides[n];
  const nextSlide = p.slides[n + 1] || null;
  const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const secs = String(elapsed % 60).padStart(2, "0");
  const summary = rehearsalSummary(p.slides, timings);
  const target = slideSeconds(activeSlide);
  const reportMarkdown = () => {
    const lines = [
      "# " + (p.title || "Presentation") + " — Rehearsal report",
      "",
      "Total: " +
        formatClock(summary.totalActual) +
        " actual vs " +
        formatClock(summary.totalTarget) +
        " target (" +
        (summary.delta >= 0 ? "+" : "-") +
        formatClock(Math.abs(summary.delta)) +
        "). " +
        summary.overCount +
        " slow, " +
        summary.fastCount +
        " rushed.",
      "",
      "| # | Slide | Actual | Target | Delta | Status |",
      "|---|---|---|---|---|---|",
      ...summary.rows.map(
        (r) =>
          "| " +
          (r.index + 1) +
          " | " +
          r.title +
          " | " +
          formatClock(r.actual) +
          " | " +
          formatClock(r.target) +
          " | " +
          (r.delta >= 0 ? "+" : "-") +
          formatClock(Math.abs(r.delta)) +
          " | " +
          r.status +
          " |",
      ),
    ];
    return lines.join("\n") + "\n";
  };
  function downloadReport() {
    const url = URL.createObjectURL(
      new Blob([reportMarkdown()], { type: "text/markdown" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "AutoDeck-rehearsal.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const content = (
    <div
      ref={frame}
      className={
        "player fx-" +
        (reduce ? "none" : p.settings.transition) +
        (notesOpen ? " with-notes" : "") +
        (presenter ? " with-presenter" : "")
      }
      style={{
        perspective: "1400px",
        ...(laser ? { cursor: "none" } : {}),
      }}
      onMouseMove={(e) => {
        if (laser) setSpot({ x: e.clientX, y: e.clientY });
      }}
    >
      {blackout ? (
        <div
          className="player-stage"
          onClick={() => setBlackout(false)}
          style={{
            aspectRatio: "16/9",
            background: "#05060a",
            borderRadius: 18,
            color: "#8b92a8",
            cursor: "pointer",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 22 }}>Screen paused</strong>
          <small>Press B or click to resume</small>
        </div>
      ) : (
        <motion.div
          className="player-stage"
          key={n + "-" + key}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformStyle: "preserve-3d" }}
          initial={
            reduce || ["morph", "none", "guided"].includes(p.settings.transition)
              ? false
              : {
                  opacity: 0,
                  x:
                    p.settings.transition === "slide"
                      ? 80
                      : p.settings.transition === "parallax"
                        ? 130
                        : p.settings.transition === "cube"
                          ? 120
                          : 0,
                  z: p.settings.transition === "cube" ? -140 : 0,
                  scale:
                    p.settings.transition === "zoom"
                      ? 0.82
                      : p.settings.transition === "flip" ||
                          p.settings.transition === "tilt3d"
                        ? 0.9
                        : 1,
                  rotateY:
                    p.settings.transition === "flip"
                      ? 65
                      : p.settings.transition === "cube"
                        ? 42
                        : p.settings.transition === "tilt3d"
                          ? -14
                          : 0,
                  rotateX: p.settings.transition === "tilt3d" ? 16 : 0,
                }
          }
          animate={{
            opacity: 1,
            x: 0,
            z: 0,
            scale: 1,
            rotateY: 0,
            rotateX: 0,
          }}
        >
          <Canvas p={p} v={activeSlide} play={!reduce} />
        </motion.div>
      )}
      {overview && (
        <div className="player-overview">
          {p.slides.map((s, idx) => (
            <button
              key={s.origin || idx}
              className={idx === n ? "active" : ""}
              onClick={() => {
                jumpTo(idx);
                setOverview(false);
              }}
            >
              <span>{idx + 1}. {s.title}</span>
            </button>
          ))}
        </div>
      )}
      {notesOpen && (
        <div className="player-notes">
          <strong>Presenter cue:</strong>{" "}
          {activeSlide?.notes || activeSlide?.message || "No speaker notes."}
        </div>
      )}
      {timerDone && countdown === 0 && (
        <button
          type="button"
          className="player-countdown done"
          onClick={() => setTimerDone(false)}
          title="Dismiss"
        >
          <small>Countdown</small>
          <strong>Time’s up</strong>
        </button>
      )}
      {!timerDone && countdown > 0 && (
        <div
          className={"player-countdown" + (countdown <= 30 ? " urgent" : "")}
          role="timer"
          aria-label="Countdown timer"
        >
          <small>Countdown</small>
          <strong>{formatClock(countdown)}</strong>
          {!timerRun && <span>Paused</span>}
        </div>
      )}
      {presenter && (
        <aside className="player-presenter" aria-label="Presenter view">
          <div className="row">
            <strong className="grow">Presenter view</strong>
            <button type="button" onClick={() => setPresenter(false)}>
              Close
            </button>
          </div>
          <div className="presenter-block">
            <small>
              Now · Slide {n + 1} of {p.slides.length}
            </small>
            <h3>{activeSlide?.title || "Untitled"}</h3>
            <p>{activeSlide?.message}</p>
            <div className="presenter-cue">
              <b>Speaker notes</b>
              <p>
                {activeSlide?.notes?.trim() ||
                  "No speaker notes yet. Add a cue from the workspace."}
              </p>
            </div>
          </div>
          <div className="presenter-next">
            <small>
              {nextSlide
                ? "Up next · Slide " + (n + 2)
                : "Up next · End of deck"}
            </small>
            {nextSlide ? (
              <>
                <div className="presenter-next-frame">
                  <Canvas p={p} v={nextSlide} mini />
                </div>
                <b>{nextSlide.title}</b>
                <p>{nextSlide.message}</p>
              </>
            ) : (
              <p>This is the final slide. Pause, then invite questions.</p>
            )}
          </div>
          <div className="presenter-meta">
            <span>
              <small>Elapsed</small>
              <b>{mins}:{secs}</b>
            </span>
            <span>
              <small>Slide target</small>
              <b>{formatClock(target)}</b>
            </span>
            <span>
              <small>Countdown</small>
              <b>{countdown > 0 ? formatClock(countdown) : "Off"}</b>
            </span>
          </div>
          <div className="presenter-nav row">
            <button
              type="button"
              disabled={n === 0}
              onClick={() => move(-1)}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="grow"
              disabled={n >= p.slides.length - 1}
              onClick={() => move(1)}
            >
              Next →
            </button>
          </div>
        </aside>
      )}
      {reportOpen && (
        <div
          className="player-report"
          role="dialog"
          aria-modal="true"
          aria-label="Rehearsal report"
        >
          <div className="player-report-card">
            <div className="row">
              <h3 className="grow">Rehearsal report</h3>
              <button type="button" onClick={() => setReportOpen(false)}>
                Close
              </button>
            </div>
            <div className="report-stats">
              <span>
                <small>Actual</small>
                <b>{formatClock(summary.totalActual)}</b>
              </span>
              <span>
                <small>Target</small>
                <b>{formatClock(summary.totalTarget)}</b>
              </span>
              <span>
                <small>Difference</small>
                <b>
                  {summary.delta >= 0 ? "+" : "−"}
                  {formatClock(Math.abs(summary.delta))}
                </b>
              </span>
              <span>
                <small>Pacing</small>
                <b>
                  {summary.overCount} slow · {summary.fastCount} rushed · {summary.unvisitedCount || 0} not visited
                </b>
              </span>
            </div>
            <div className="report-rows">
              {summary.rows.map((r) => (
                <button
                  type="button"
                  key={r.index}
                  className={"report-row " + r.status}
                  onClick={() => {
                    jumpTo(r.index);
                    setReportOpen(false);
                  }}
                  title="Jump to this slide"
                >
                  <span className="report-index">{r.index + 1}</span>
                  <span className="grow">{r.title}</span>
                  <span className="report-time">
                    {formatClock(r.actual)} / {formatClock(r.target)}
                  </span>
                  <small>
                    {r.status === "over"
                      ? "Slow"
                      : r.status === "fast"
                        ? "Fast"
                        : r.status === "unvisited"
                          ? "Not visited"
                          : "On pace"}
                  </small>
                </button>
              ))}
            </div>
            <div className="row">
              <button type="button" onClick={downloadReport}>
                Download .md
              </button>
              <button
                type="button"
                onClick={() => setTimings(p.slides.map(() => 0))}
              >
                Reset timings
              </button>
              <span className="grow" />
              <button type="button" onClick={() => setReportOpen(false)}>
                Keep rehearsing
              </button>
            </div>
          </div>
        </div>
      )}
      <progress value={n + 1} max={p.slides.length} />
      <div className="player-dock">
        <button type="button" onClick={() => move(-1)}>←</button>
        <span className="player-count">
          {n + 1} / {p.slides.length} · {mins}:{secs}
        </span>
        <button type="button" onClick={() => move(1)}>→</button>
        <button
          type="button"
          className={auto ? "active" : ""}
          onClick={() => setAuto((x) => !x)}
        >
          {auto ? "Pause auto" : "Auto-play"}
        </button>
        <select
          aria-label="Auto-play seconds per slide"
          title="Seconds per slide"
          value={speed}
          onChange={(e) => setSpeed(+e.target.value)}
        >
          {[3, 6, 10, 15].map((s) => (
            <option key={s} value={s}>{s}s / slide</option>
          ))}
        </select>
        <button
          type="button"
          className={laser ? "active" : ""}
          onClick={() => setLaser((x) => !x)}
        >
          {laser ? "Laser on" : "Laser"}
        </button>
        <button
          type="button"
          className={notesOpen ? "active" : ""}
          onClick={() => setNotesOpen((x) => !x)}
        >
          {notesOpen ? "Hide notes" : "Notes"}
        </button>
        <button
          type="button"
          className={presenter ? "active" : ""}
          onClick={() => setPresenter((x) => !x)}
          title="Presenter view (P)"
        >
          Presenter
        </button>
        <button
          type="button"
          className={reportOpen ? "active" : ""}
          onClick={() => setReportOpen((x) => !x)}
          title="Rehearsal report (R)"
        >
          Rehearsal
        </button>
        <select
          aria-label="Countdown minutes"
          title="Countdown length"
          value={timerMins}
          onChange={(e) => {
            const m = +e.target.value;
            setTimerMins(m);
            setTimerDone(false);
            setTimerRun(false);
            setCountdown(m * 60);
          }}
        >
          {[3, 5, 10, 15, 20].map((m) => (
            <option key={m} value={m}>{m} min</option>
          ))}
        </select>
        <button
          type="button"
          className={timerRun ? "active" : ""}
          onClick={() => {
            if (countdownRef.current > 0) setTimerRun((x) => !x);
            else {
              setTimerDone(false);
              setCountdown(timerMins * 60);
              setTimerRun(true);
            }
          }}
          title="Countdown timer (T)"
        >
          {timerRun
            ? "Pause timer"
            : countdown > 0
              ? "Resume timer"
              : "Start timer"}
        </button>
        <button
          type="button"
          className={blackout ? "active" : ""}
          onClick={() => setBlackout((x) => !x)}
        >
          {blackout ? "Resume" : "Blackout"}
        </button>
        <button
          type="button"
          className={overview ? "active" : ""}
          onClick={() => setOverview((x) => !x)}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => {
            clear();
            replay(key + 1);
          }}
        >
          Replay
        </button>
        <button
          type="button"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          Full screen
        </button>
        <button
          type="button"
          onClick={() => setShortcuts((x) => !x)}
          title="Keyboard shortcuts (?)"
        >
          Keys
        </button>
        <button
          type="button"
          onClick={() => {
            if (document.fullscreenElement) document.exitFullscreen();
            show("");
          }}
        >
          Exit
        </button>
      </div>
      {shortcuts && (
        <ShortcutsDialog
          close={() => setShortcuts(false)}
          where="present"
        />
      )}
      {laser && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: spot.x - 8,
            top: spot.y - 8,
            width: 16,
            height: 16,
            borderRadius: "50%",
            background: "#ff2e4c",
            boxShadow: "0 0 14px 4px rgba(255,46,76,0.75)",
            pointerEvents: "none",
            zIndex: 999,
          }}
        />
      )}
    </div>
  );
  return createPortal(content, document.body);
}
