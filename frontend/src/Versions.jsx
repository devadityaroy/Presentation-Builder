import React, { useState } from "react";
import { base, headers } from "./main";
import { Select } from "./Workspace";
export function Versions({ req, path, save, d, load, show, panel }) {
  const [versions, list] = useState([]),
    [tables, set] = useState([]),
    [i, go] = useState(0),
    [compare, toggle] = useState(true);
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
      {["history", "refresh"].includes(panel) && (
        <div className="overlay">
          <article>
            {panel === "history" ? (
              <>
                <h2>Version history</h2>
                {!versions.length && "Save your project to create a version."}
                {versions.map((x) => (
                  <div key={x.id}>
                    {new Date(x.date).toLocaleString()}{" "}
                    <button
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
                        load(await req("/refresh/" + d.id, { ...t, compare }));
                        show("");
                      }}
                    >
                      Apply mapping
                    </button>
                  </>
                )}
              </>
            )}
            <button onClick={() => show("")}>Close</button>
          </article>
        </div>
      )}
    </>
  );
}
