import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  Trash2,
  BookOpen,
  RotateCw,
} from "lucide-react";
import { Dialog } from "./Library";
import { choices, Editorial } from "./Editorial";
import { sources } from "./studioApi";
import "./storyboard.css";
import { Arrange, FieldIndex } from "./Arrange";

function Passages({ p, items }) {
  const [offset, go] = useState(0);
  const start = offset < items.length ? offset : 0;
  return (
    <>
      <div className="passages">
        {items.slice(start, start + 30).map((u) => (
          <div key={u.id}>
            <small>
              #{u.id}　{u.file} · {u.location}
            </small>
            <p>{u.text}</p>
            {u.asset && (
              <img alt={u.location} src={p.settings.corpus.assets[u.asset]} />
            )}
          </div>
        ))}
      </div>
      {items.length > 30 && (
        <div className="row">
          <button disabled={!start} onClick={() => go(start - 30)}>
            Previous
          </button>
          <small>
            {start + 1}–{Math.min(start + 30, items.length)}
          </small>
          <button
            disabled={start + 30 >= items.length}
            onClick={() => go(start + 30)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
export function Evidence({ p, v, set }) {
  const [query, search] = useState(""),
    [all, show] = useState(false);
  const { corpus, knowledge } = p.settings;
  const filtered = all
    ? corpus.units.filter((u) =>
        (u.file + " " + u.location + " " + u.text)
          .toLowerCase()
          .includes(query.toLowerCase()),
      )
    : [];
  const [page, go] = useState(0);
  return (
    <>
      {v?.originalCopy && (
        <details>
          <summary>Before {v.editor} edits</summary>
          <b>{v.originalCopy.title}</b>
          <p>{v.originalCopy.message}</p>
        </details>
      )}
      {v && (
        <details>
          <summary>{v.refs.length} source passages</summary>
          <Passages p={p} items={sources(p, v)} />
        </details>
      )}
      <FieldIndex fields={p.settings.fieldIndex} />
      <button onClick={() => show(true)}>
        <BookOpen />
        Source index
      </button>
      {all && (
        <Dialog wide close={() => show(false)}>
          <div className="evidence-view">
            <div>
              <h2>Evidence</h2>
              <small>{knowledge.facts.length} linked claims</small>
              {knowledge.facts.map((f) => (
                <div key={f.id} className="claim">
                  <small>
                    {f.essential ? "Essential · " : ""}
                    {f.kind}　#{f.sources.slice(0, 4).join(", #")}
                    {f.sources.length > 4
                      ? " and " + (f.sources.length - 4) + " more"
                      : ""}
                  </small>
                  <label>
                    {v && set && (
                      <input
                        type="checkbox"
                        checked={v.evidence.includes(f.id)}
                        onChange={(e) => {
                          const evidence = e.target.checked
                            ? [...v.evidence, f.id]
                            : v.evidence.filter((id) => id !== f.id);
                          const refs = [
                            ...new Set([
                              ...knowledge.facts
                                .filter((x) => evidence.includes(x.id))
                                .flatMap((x) => x.sources),
                              ...(v.chart?.points.flatMap((x) => x.refs) || []),
                            ]),
                          ];
                          set({ evidence, refs });
                        }}
                      />
                    )}{" "}
                    {f.claim}
                  </label>
                </div>
              ))}
            </div>
            <div>
              <h2>Original passages</h2>
              <input
                type="search"
                placeholder="Search by file, location or text"
                value={query}
                onChange={(e) => {
                  go(0);
                  search(e.target.value);
                }}
              />
              <div className="row">
                <small className="grow">{filtered.length} passages</small>
                <button disabled={!page} onClick={() => go(page - 1)}>
                  Previous
                </button>
                <button
                  disabled={(page + 1) * 30 >= filtered.length}
                  onClick={() => go(page + 1)}
                >
                  Next
                </button>
              </div>
              <Passages
                p={p}
                items={filtered.slice(page * 30, (page + 1) * 30)}
              />
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function Storyboard({ p, edit, run }) {
  const { outline, knowledge, arc, corpus } = p.settings;
  const o = knowledge.overview;
  const offline = p.settings.engine === "analysis";
  const [instruction, change] = useState(
    offline ? p.settings.focus || "" : p.settings.direction || "",
  );
  const update = (fn) =>
    edit((x) => {
      fn(x.settings.outline);
      x.settings.outline.forEach((v, i) => (v.number = i + 1));
    });
  const reorder = (i, j) => update((a) => a.splice(j, 0, ...a.splice(i, 1)));
  return (
    <main className="outline story">
      <small>
        {corpus.files.length} {corpus.files.length === 1 ? "source" : "sources"}{" "}
        　 /　 {corpus.units.length} passages　 /　 {knowledge.facts.length}{" "}
        linked claims
      </small>
      <h1>Review the storyboard</h1>
      {offline && (
        <div className="analysis-badge">
          {p.settings.timetable && "Timetable analysis · "}
          {p.settings.recordCount > 0
            ? p.settings.recordCount.toLocaleString() + " records analyzed · "
            : ""}
          {p.settings.fieldIndex?.length
            ? p.settings.fieldIndex.length + " fields · "
            : ""}
          {p.settings.protectedCopy
            ? "Calculated text preserved locally"
            : p.settings.provider
              ? (p.settings.provider === "nvidia" ? "NVIDIA" : "Gemini") +
                " · " +
                p.settings.editedCount +
                " accepted edit" +
                (p.settings.editedCount === 1 ? "" : "s")
              : "Local analysis"}
          {p.settings.providerIssue && (
            <p role="alert">
              {p.settings.providerIssue} Unedited slides retain the local draft.
            </p>
          )}
          {p.settings.reason && (
            <p>
              Local AI was unavailable or its response failed validation. Used
              source analysis instead. {p.settings.reason}
            </p>
          )}
        </div>
      )}
      {p.settings.imageIssue && <p role="alert">{p.settings.imageIssue}</p>}
      {p.settings.artworkNotice && <p>{p.settings.artworkNotice}</p>}

      {p.settings.lengthNotice && (
        <p role="status">{p.settings.lengthNotice}</p>
      )}
      {p.settings.coverage?.length > 0 && (
        <details className="coverage">
          <summary>Workbook coverage</summary>
          {p.settings.coverage.map((c, i) => (
            <p key={i}>
              {c.file} · {c.sheet} — {c.rows.toLocaleString()}{" "}
              {c.grids
                ? c.rows === 1
                  ? "schedule grid"
                  : "schedule grids"
                : c.role === "records"
                  ? "records"
                  : c.role + " rows"}
              {c.hidden && " · hidden sheet, indexed separately"}
              {c.excluded ? " · " + c.excluded + " summary rows excluded" : ""}
            </p>
          ))}
          {p.settings.checks?.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </details>
      )}
      {p.settings.unmatched?.length > 0 && (
        <p role="alert">
          Could not place {p.settings.unmatched.join(", ")}. Choose topics in
          Arrange &amp; resize.
        </p>
      )}
      <p>{o.argument}</p>
      <div className="draft">
        <div>
          {outline.map((v, i) => {
            const patch = (x) => update((a) => Object.assign(a[i], x));
            return (
              <article key={v.origin ?? i}>
                <div className="draft-preview" aria-hidden="true">
                  <Editorial p={p} v={v} />
                </div>
                <div className="row">
                  <small>{String(i + 1).padStart(2, "0")}</small>
                  <select
                    aria-label="Layout"
                    value={v.type}
                    onChange={(e) => patch({ type: e.target.value })}
                  >
                    {choices(v).map((t) => (
                      <option key={t}>{t}</option>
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
                    disabled={i === outline.length - 1}
                    onClick={() => reorder(i, i + 1)}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    aria-label="Remove slide"
                    disabled={outline.length === 1}
                    onClick={() => update((a) => a.splice(i, 1))}
                  >
                    <Trash2 />
                  </button>
                </div>
                <input
                  aria-label="Headline"
                  value={v.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
                <textarea
                  aria-label="Message"
                  value={v.message}
                  onChange={(e) => patch({ message: e.target.value })}
                />
                <details>
                  <summary>Purpose &amp; visual plan</summary>
                  <p>{v.purpose}</p>
                  <p>{v.rationale}</p>
                  {v.type === "table" && v.matrix && (
                    <div className="story-table">
                      <table>
                        <tbody>
                          {v.matrix.map((row, i) => (
                            <tr key={i}>
                              {row.map((cell, j) => (
                                <td key={j}>{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {v.type === "chart" && v.chart && (
                    <b>
                      {v.chart.name} by {v.chart.category}
                    </b>
                  )}
                  {v.asset && (
                    <img alt={v.title} src={corpus.assets[v.asset]} />
                  )}
                  <p>{v.bridge}</p>
                  <label>
                    Supporting points
                    <textarea
                      value={v.bullets.join("\n")}
                      onChange={(e) =>
                        patch({ bullets: e.target.value.split("\n") })
                      }
                    />
                  </label>
                </details>
                <Evidence p={p} v={v} set={patch} />
              </article>
            );
          })}
        </div>
        <aside>
          <button className="primary" onClick={() => run("build")}>
            Build &amp; inspect {outline.length} {outline.length === 1 ? "slide" : "slides"} <ArrowRight />
          </button>
          <Arrange p={p} run={run} />
          <FieldIndex fields={p.settings.fieldIndex} />
          {p.settings.artwork && <small>{p.settings.artwork}</small>}
          <h3>Narrative</h3>
          <small>Audience</small>
          <p>{o.audience}</p>
          <small>Takeaway</small>
          <p>{arc.takeaway}</p>
          <details>
            <summary>Story arc</summary>
            {[arc.opening, ...arc.sequence, arc.closing].map((a, i) => (
              <p key={i}>{a}</p>
            ))}
          </details>
          <details>
            <summary>Source analysis</summary>
            {["purpose", "relationships", "conflicts", "gaps", "repeated"].map(
              (k) => (
                <div key={k}>
                  <b>{k}</b>
                  <p>
                    {Array.isArray(o[k])
                      ? o[k].join(" ") || "None identified"
                      : o[k]}
                  </p>
                </div>
              ),
            )}
            {corpus.warnings.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
          </details>
          {offline ? (
            p.settings.recordCount > 0 ? (
              <AnalysisFocus {...{ instruction, change, p }} />
            ) : null
          ) : (
            <textarea
              aria-label="Narrative direction"
              value={instruction}
              onChange={(e) => change(e.target.value)}
              placeholder="Refine the narrative or audience…"
            />
          )}
          <button onClick={() => run("plan", instruction)}>
            <RotateCw />
            Replan storyboard
          </button>
        </aside>
      </div>
    </main>
  );
}
function AnalysisFocus({ instruction, change, p }) {
  const fields = [...new Set(p.settings.focusOptions?.slice(2) || [])];
  return (
    <label>
      Analysis focus
      <select
        aria-label="Analysis focus"
        value={instruction}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">Main findings</option>
        <option>Composition</option>
        {fields.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function StudioInspector({ p, v, set, run, choose }) {
  const offline = p.settings.engine === "analysis";
  const [instruction, change] = useState(offline ? p.settings.focus || "" : "");
  const q = p.settings.quality;
  return (
    <>
      <h3>{offline ? "Source analysis" : "Local direction"}</h3>
      <p>{v.purpose}</p>
      {p.settings.provider && !p.settings.protectedCopy && (
        <small>
          {p.settings.provider.toUpperCase()} ·{" "}
          {p.settings.providerIssue ||
            "Regenerating this deck sends the summaries and draft again."}
        </small>
      )}
      {offline ? (
        p.settings.recordCount > 0 ? (
          <AnalysisFocus {...{ instruction, change, p }} />
        ) : null
      ) : (
        <textarea
          aria-label="Creative direction"
          value={instruction}
          onChange={(e) => change(e.target.value)}
          placeholder="What should change?"
        />
      )}
      <button
        className="primary"
        disabled={!v.evidence.length}
        onClick={() => run("slide", instruction)}
      >
        {offline ? "Restore & recompose slide" : "Regenerate slide"}
      </button>
      <button onClick={() => run("deck", instruction)}>Regenerate deck</button>
      <h3>
        {!q ? "Checks pending" : q.passed ? "Checks passed" : "Review needed"}
      </h3>
      {q && (
        <>
          <small>
            {q.renders} renders · {q.corrections} adjustments
          </small>
          {q.issues.map((x, j) => (
            <p key={j}>{x}</p>
          ))}
          {p.slides.map(
            (s, j) =>
              s.audit?.issues.length > 0 && (
                <button className="issue" key={j} onClick={() => choose(j)}>
                  Slide {j + 1} · {s.audit.issues.join(" · ")}
                </button>
              ),
          )}
        </>
      )}
      <button onClick={() => run("check")}>Recheck deck</button>
      {p.settings?.engine !== "analysis" && (
        <button onClick={() => run("repair")}>Repair &amp; recheck</button>
      )}
      <Evidence {...{ p, v, set }} />
    </>
  );
}
