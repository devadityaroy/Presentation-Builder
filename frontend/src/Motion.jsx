import { carry } from "./transition";
import { flushSync } from "react-dom";
import React, { useState, useEffect } from "react";
import { motion, useReducedMotion, animate } from "framer-motion";
import { Canvas } from "./Canvas";
import { Select } from "./Workspace";
export function Counter({ value, fmt, duration, delay }) {
  const [n, set] = useState(0);
  useEffect(() => {
    const anim = animate(0, value, { duration, delay, onUpdate: set });
    return () => anim.stop();
  }, [value]);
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
          options={["guided", "slide", "morph", "none"]}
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
    reduce = useReducedMotion();
  const frame = React.useRef(),
    stop = React.useRef(),
    current = React.useRef(i);
  const clear = () => {
    stop.current?.();
    stop.current = null;
  };
  useEffect(() => clear, []);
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
  useEffect(() => {
    const fn = (e) => {
      if (e.key === "Home") move(-p.slides.length);
      if (e.key === "End") move(p.slides.length);
      if (e.key === " " && e.target.tagName !== "BUTTON") {
        e.preventDefault();
        move(1);
      }
      if (e.key === "Escape") {
        if (document.fullscreenElement) document.exitFullscreen();
        show("");
      }
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [reduce, p]);
  return (
    <div
      ref={frame}
      className={"player fx-" + (reduce ? "none" : p.settings.transition)}
    >
      <motion.div
        key={n + "-" + key}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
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
                      : 0,
                scale: p.settings.transition === "zoom" ? 0.8 : 1,
              }
        }
        animate={{ opacity: 1, x: 0, scale: 1 }}
      >
        <Canvas p={p} v={p.slides[n]} play={!reduce} />
      </motion.div>
      <progress value={n + 1} max={p.slides.length} />
      <div>
        <button onClick={() => move(-1)}>←</button> {n + 1} / {p.slides.length}{" "}
        <button onClick={() => move(1)}>→</button>
        <button
          onClick={() => {
            clear();
            replay(key + 1);
          }}
        >
          Replay
        </button>
        <button
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          Full screen
        </button>
        <button
          onClick={() => {
            if (document.fullscreenElement) document.exitFullscreen();
            show("");
          }}
        >
          Exit
        </button>
      </div>
    </div>
  );
}
