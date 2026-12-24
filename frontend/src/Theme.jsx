import React from "react";
import { Select } from "./Workspace";
export function Theme({ p, edit }) {
  const t = p.theme;
  return t.layouts ? (
    <details>
      <summary>
        Template · {t.major} / {t.minor}
      </summary>
      {Object.entries(t.slots).map(([k, c]) => (
        <span
          key={k}
          title={k}
          style={{
            display: "inline-block",
            width: 30,
            height: 30,
            background: c,
          }}
        />
      ))}
      {Object.entries(t.mapping).map(([k, n]) => (
        <Select
          key={k}
          label={k}
          options={t.layouts.map((a, j) => [j, a.name])}
          value={p.settings[k] ?? n}
          onChange={(x) => edit((o) => (o.settings[k] = +x))}
        />
      ))}
    </details>
  ) : null;
}
