import { onDevice } from "./ondevice";
import React, { useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { Cover, Library, themes, Dialog } from "./Library";
import { make, charts, matchArt } from "./plan";
import { guest } from "./local";
import { notify } from "./main";
export function Outline({ p, edit, req, save }) {
  const a = p.settings.outline || [],
    [modal, show] = useState(false),
    [busy, wait] = useState(false);
  const update = (f) => edit((o) => f(o.settings.outline));
  const reorder = (i, j) => update((s) => s.splice(j, 0, ...s.splice(i, 1)));
  const style = p.settings.style || themes[0];
  async function ai() {
    wait(true);
    try {
      await save();
      if (guest()) {
        const result = await onDevice(
          p.settings.source,
          Math.max(1, a.length - 1),
          "Explain the topic in logical order",
        );
        update((o) => o.splice(1, o.length - 1, ...result));
        return;
      }
      let slides = [];
      if (p.data.length)
        slides = (await req("/plan", { ai: true, tone: "simple" })).slice(1);
      if (p.settings.source)
        slides.push(
          ...(await req("/write", {
            text: p.settings.source,
            count: Math.max(1, a.length - 1),
            instruction: "Write an outline with concise slides.",
          })),
        );
      if (slides.length) update((o) => o.splice(1, o.length - 1, ...slides));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="outline">
      <div className="row">
        <h1 className="grow">Review your outline</h1>
        <small>{a.length} slides</small>
      </div>
      <p>
        Adjust the order, headline and main point before designing your slides.
      </p>
      <div className="draft">
        <div>
          {a.map((v, i) => (
            <article key={i}>
              <div className="row">
                <small>{String(i + 1).padStart(2, "0")}</small>
                <select
                  aria-label="Layout"
                  value={v.type}
                  onChange={(e) => update((s) => (s[i].type = e.target.value))}
                >
                  {[
                    ...new Set([
                      v.type,
                      "title",
                      "text",
                      "image",
                      "diagram",
                      "comparison",
                      "conclusion",
                      ...(v.y.length
                        ? ["bar", "line", "area", "pie", "donut", "kpi"]
                        : []),
                    ]),
                  ].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <span className="grow" />
                <button
                  aria-label="Move up"
                  disabled={!i}
                  onClick={() => reorder(i, i - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  aria-label="Move down"
                  disabled={i === a.length - 1}
                  onClick={() => reorder(i, i + 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  aria-label="Remove slide"
                  disabled={a.length === 1}
                  onClick={() => update((s) => s.splice(i, 1))}
                >
                  <Trash2 />
                </button>
              </div>
              <input
                aria-label="Headline"
                value={v.title}
                onChange={(e) => update((s) => (s[i].title = e.target.value))}
              />
              <textarea
                aria-label="Main idea"
                value={[v.message, ...v.bullets].join("\n")}
                placeholder="Add the main point or subtitle"
                onChange={(e) =>
                  update((s) => {
                    let [m, ...bs] = e.target.value.split("\n");
                    Object.assign(s[i], { message: m, bullets: bs });
                  })
                }
              />
            </article>
          ))}
          <button onClick={() => update((s) => s.push(make("New idea")))}>
            <Plus /> Add idea
          </button>
        </div>
        <aside>
          <Cover
            t={style}
            title={a[0]?.title}
            image={matchArt(a[0]?.title + " " + a[0]?.message)}
          />
          <button onClick={() => show(true)}>
            {p.theme.layouts && !p.settings.style
              ? "Imported theme"
              : style.name}{" "}
            · Change theme
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              edit((o) => {
                o.slides = o.settings.outline.map((v) => ({
                  ...v,
                  notes:
                    v.notes || [v.title, v.message, ...v.bullets].join(" "),
                }));
                o.settings.outline = null;
              });
              window.scrollTo(0, 0);
            }}
          >
            Build slides <ArrowRight />
          </button>
          {!guest() && (
            <>
              <button disabled={busy} onClick={ai}>
                <Sparkles />
                {busy ? "Writing…" : "Rewrite with AI"}
              </button>
              <p>Uses Ollama on this machine with the report data.</p>
            </>
          )}
          {guest() &&
            p.settings.source &&
            !p.data.length &&
            globalThis.LanguageModel && (
              <button onClick={ai} disabled={busy}>
                <Sparkles />
                {busy ? "Writing…" : "Rewrite with device AI"}
              </button>
            )}
          {guest() && (
            <p>
              Local draft · Saved on this device. Check the text and add any
              missing evidence.
            </p>
          )}
        </aside>
      </div>
      {modal && (
        <Dialog wide close={() => show(false)}>
          <Library
            value={style}
            choose={(t) => {
              edit((o) => (o.settings.style = t));
              show(false);
            }}
          />
        </Dialog>
      )}
    </main>
  );
}
