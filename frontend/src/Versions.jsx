import React, { useState } from "react";
import { createPortal } from "react-dom";
import { base, headers } from "./main";
import { Select } from "./Workspace";
export function Versions({ req, path, save, d, load, show, panel }) {
  const [versions, list] = useState([]),
    [tables, set] = useState([]),
    [i, go] = useState(0),
    [compare, toggle] = useState(true);
  React.useEffect(() => {
    if (!["history", "refresh"].includes(panel)) return;
    const onKey = (e) => {
      if (e.key === "Escape") show("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, show]);
  const t = tables[i];
  async function match(f) {
    await save();
    let body = new FormData();
    body.append("file", f);
    const r = await fetch(base + path + "/match/" + d.id, {
      method: "POST",
      headers: headers(),
      body,
    });
    if (!r.ok) throw Error((await r.json()).detail);
    set(await r.json());
    go(0);
  }
  return (
    <>
      <button
        onClick={async () => {
          list(await req("/history"));
          show("history");
        }}
      >
        History
      </button>
      {d && (
        <button
          onClick={() => {
            set([]);
            show("refresh");
          }}
        >
          Refresh with new data
        </button>
      )}
      {["history", "refresh"].includes(panel) &&
        createPortal(
          <div
            className="overlay"
            onMouseDown={(e) => e.target === e.currentTarget && show("")}
          >
            <article role="dialog" aria-modal="true">
              {panel === "history" ? (
                <>
                  <h2>Version history</h2>
                  {!versions.length && "Save your project to create a version."}
                  {versions.map((x) => (
                    <div key={x.id} className="row">
                      <span className="grow">
                        {new Date(x.date).toLocaleString()}
                      </span>
                      <button
                        className="soft"
                        onClick={async () => {
                          await save();
                          load(await req("/restore/" + x.id, {}));
                          show("");
                        }}
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <h2>Refresh {d.name}</h2>
                  <input
                    type="file"
                    accept=".xlsx,.csv,.xls"
                    onChange={(e) => match(e.target.files[0])}
                  />
                  {t && (
                    <>
                      <Select
                        label="Sheet"
                        value={i}
                        options={tables.map((a, j) => [j, a.name])}
                        onChange={(x) => go(+x)}
                      />
                      {d.cols.map((c, j) => (
                        <Select
                          key={j}
                          label={c}
                          value={t.mapping[j]}
                          options={[
                            [-1, "Leave blank"],
                            ...t.cols.map((x, k) => [k, x]),
                          ]}
                          onChange={(x) => {
                            let a = structuredClone(tables);
                            a[i].mapping[j] = +x;
                            set(a);
                          }}
                        />
                      ))}
                      <label>
                        <input
                          type="checkbox"
                          checked={compare}
                          onChange={() => toggle(!compare)}
                        />
                        Compare with previous month
                      </label>
                      <button
                        className="primary"
                        onClick={async () => {
                          load(
                            await req("/refresh/" + d.id, { ...t, compare }),
                          );
                          show("");
                        }}
                      >
                        Apply mapping
                      </button>
                    </>
                  )}
                </>
              )}
              <button className="soft" onClick={() => show("")}>
                Close
              </button>
            </article>
          </div>,
          document.body,
        )}
    </>
  );
}
