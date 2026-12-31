import React, { useState, useRef, useEffect } from "react";
import { ArrowUp, WandSparkles } from "lucide-react";
import { requestChanges, scopedCopy } from "./requests";
import { studio } from "./studioApi";
import { Dialog } from "./Library";
import { Canvas } from "./Canvas";
export function Ask({ v, p, i, set, locked = false }) {
  const [text, change] = useState(""),
    [ai, toggle] = useState(false),
    [error, warn] = useState(""),
    [pending, busy] = useState(false),
    [draft, preview] = useState(null);
  const ref = useRef();
  useEffect(() => () => ref.current?.abort(), []);
  const samples = v.editorial
    ? [
        v.chart ? "Use a dot plot" : "Make the title bigger",
        v.chart ? "Move the chart to the left" : "Center the text",
        "Use a dark background",
      ]
    : ["Shorten the message", "Clear notes"];
  async function ask(e) {
    e.preventDefault();
    if (locked) return warn("Unlock this slide before asking for changes.");
    if (!text.trim() || pending) return;
    warn("");
    busy(true);
    try {
      let next;
      if (ai) {
        const c = (ref.current = new AbortController());
        const result = await studio(
          "edit-copy",
          {
            instruction: text,
            provider: ai === "ai" ? "" : ai,
            copy: {
              title: v.title,
              message: v.message,
              bullets: v.bullets,
              notes: v.notes,
            },
            facts: p.settings.knowledge.facts
              .filter((f) => v.evidence.includes(f.id))
              .map((f) => f.claim),
          },
          null,
          c.signal,
        );
        next = scopedCopy(v, result, text);
      } else next = requestChanges(v, text);
      if (JSON.stringify(next) === JSON.stringify(v))
        throw Error("That setting is already in use. Try a different change.");
      preview({ ...next, number: i + 1 });
    } catch (e) {
      if (e.name !== "AbortError") warn(e.message);
    } finally {
      busy(false);
    }
  }
  return (
    <div className="ask">
      <form onSubmit={ask}>
        <WandSparkles />
        <textarea
          aria-label="Ask for a slide change"
          rows="1"
          disabled={locked}
          placeholder={
            ai
              ? "Describe the rewrite you want…"
              : "Ask for a change, e.g. “Change the title to Quarterly review”"
          }
          value={text}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(e);
            }
          }}
        />
        {pending ? (
          <button type="button" onClick={() => ref.current.abort()}>
            Cancel
          </button>
        ) : (
          <button
            type="submit"
            aria-label="Preview change"
            className="primary"
            disabled={locked || !text.trim()}
          >
            <ArrowUp />
          </button>
        )}
      </form>
      <div className="row">
        <details>
          <summary>Examples</summary>
          {samples.map((t) => (
            <button
              type="button"
              key={t}
              disabled={locked}
              onClick={() => {
                toggle(false);
                change(t);
              }}
            >
              {t}
            </button>
          ))}
          <p>
            Try “Set title to …”, “Set message to …”, “Add bullet: …” or “Set
            notes to …”. Enter one request per line with Shift+Enter.
          </p>
        </details>
        <span className="grow" />
        {v.editorial && (
          <select
            aria-label="Edit method"
            value={ai || "offline"}
            disabled={locked}
            onChange={(e) => {
              toggle(e.target.value === "offline" ? false : e.target.value);
              warn("");
            }}
          >
            <option value="offline">Quick edits · No AI</option>
            <option value="ai">Local AI rewrite</option>
            <option value="nvidia">Rewrite with NVIDIA</option>
            <option value="gemini">Rewrite with Gemini</option>
          </select>
        )}
      </div>
      {ai && ai !== "ai" && (
        <small>
          Preview sends this slide’s text, notes, linked claims and request to{" "}
          {ai === "nvidia" ? "NVIDIA" : "Gemini"}.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {draft && (
        <Dialog wide close={() => preview(null)}>
          <div className="design-detail">
            <h2>Review slide {i + 1}</h2>
            <div className="design-proof">
              <Canvas p={p} v={draft} />
            </div>
            {draft.notes !== v.notes && (
              <p>Speaker notes · {draft.notes || "Cleared"}</p>
            )}
            <div className="row preview-nav">
              <small className="grow">
                Only this slide will change. You can undo the edit.
              </small>
              <button onClick={() => preview(null)}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  set(draft);
                  preview(null);
                  change("");
                }}
              >
                Apply change
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
