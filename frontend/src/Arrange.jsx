import React, { useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, ArrowDown, ListOrdered, Pin } from "lucide-react";
import { Dialog } from "./Library";
import { studio } from "./studioApi";

export function FieldIndex({ fields }) {
  const [open, show] = useState(false),
    [q, search] = useState("");
  if (!fields?.length) return null;
  const results = fields.filter((f) =>
    [
      f.file,
      f.table,
      f.section,
      f.field.replaceAll("_", " "),
      f.field,
      f.summary,
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  return (
    <>
      <button onClick={() => show(true)}>Explore {fields.length} fields</button>
      {open &&
        createPortal(
          <Dialog wide close={() => show(false)}>
            <h2>Workbook fields</h2>
            <input
              autoFocus
              type="search"
              placeholder="Find a field, section or result"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <p>
              {results.length} of {fields.length} fields
            </p>
            <div className="plan-list">
              {results.map((f, i) => (
                <div className="field-result" key={i}>
                  <small>
                    {f.file} · {f.section}
                  </small>
                  <h3>{f.field.replaceAll("_", " ")}</h3>
                  <div>{f.summary}</div>
                  <small>
                    {f.missing} missing · {f.distinct} distinct
                  </small>
                </div>
              ))}
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
export function Arrange({ p, run }) {
  const [open, show] = useState(false);
  return (
    <>
      <button className="soft add" onClick={() => show(true)}>
        <ListOrdered /> Arrange &amp; resize
      </button>
      {open &&
        createPortal(
          <Plan
            p={p}
            close={() => show(false)}
            apply={(draft) => {
              show(false);
              run("arrange", draft);
            }}
          />,
          document.body,
        )}
    </>
  );
}
function Plan({ p, close, apply }) {
  const [draft, change] = useState({
    outline: p.slides.length ? p.slides : p.settings.outline,
    reserve: p.settings.reserve || [],
  });
  const { outline, reserve } = draft;
  const [size, setSize] = useState(outline.length),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const topics = [...outline, ...reserve];
  async function resize() {
    if (!Number.isInteger(+size) || +size < 1 || +size > 150) {
      fail("Choose a whole number from 1 to 150.");
      return;
    }
    wait(true);
    fail("");
    try {
      change(
        await studio("resize", { slides: outline, reserve, count: +size }),
      );
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function swap(i, j) {
    const all = topics.slice();
    [all[i], all[j]] = [all[j], all[i]];
    if (j >= outline.length) {
      all[i] = { ...all[i], pinned: all[j].pinned };
      all[j] = { ...all[j], pinned: false };
    }
    change({
      outline: all.slice(0, outline.length),
      reserve: all.slice(outline.length),
    });
  }
  return (
    <Dialog wide close={close}>
      <h2>Arrange &amp; resize</h2>
      <p>
        Pin slides to keep them when shortening. Swap topics by number. Unused
        slides stay available in this project.
      </p>
      <div className="row plan-controls">
        <label>
          Slides{" "}
          <input
            aria-label="New slide count"
            type="number"
            min="1"
            max="150"
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
        <button
          className="soft"
          disabled={busy || +size === outline.length}
          onClick={resize}
        >
          {busy ? "Resizing…" : "Resize"}
        </button>
        <small className="grow">{reserve.length} unused · No AI</small>
        <button
          className="primary"
          disabled={busy || +size !== outline.length}
          onClick={() => apply(draft)}
        >
          Apply plan
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy} className="plan-list">
        {outline.map((v, i) => (
          <div key={i} className="plan-entry">
            <div className="row">
              <b>{String(i + 1).padStart(2, "0")}</b>
              <select
                aria-label={"Topic for slide " + (i + 1)}
                value={i}
                onChange={(e) => swap(i, +e.target.value)}
              >
                {["In this deck", "Available topics"].map((name, j) => (
                  <optgroup key={name} label={name}>
                    {(j ? reserve : outline).map((s, k) => (
                      <option key={k} value={j ? k + outline.length : k}>
                        {j ? "" : k + 1 + ". "}
                        {s.title}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button
                aria-label={"Keep slide " + (i + 1)}
                title="Keep when shortening"
                aria-pressed={!!v.pinned}
                onClick={() =>
                  change({
                    ...draft,
                    outline: outline.map((a, j) =>
                      j === i ? { ...a, pinned: !a.pinned } : a,
                    ),
                  })
                }
              >
                <Pin />
              </button>
              <button
                aria-label="Move earlier"
                disabled={!i}
                onClick={() => swap(i, i - 1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label="Move later"
                disabled={i === outline.length - 1}
                onClick={() => swap(i, i + 1)}
              >
                <ArrowDown />
              </button>
            </div>
            <p>{v.message}</p>
          </div>
        ))}
      </fieldset>
    </Dialog>
  );
}
