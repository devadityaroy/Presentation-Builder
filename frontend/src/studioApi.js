// Deliberately same-origin. Model requests cannot be redirected by a deck or an upload.
export async function studio(path, body, onEvent, signal) {
  const form = body instanceof FormData;
  const res = await fetch("/api/studio/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-Studio": "local",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
    signal,
    redirect: "error",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Error(
      typeof err.detail === "string"
        ? err.detail
        : "Local studio unavailable. Start the AutoDeck API and Ollama.",
    );
  }
  if (!onEvent) return res.json();
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let line = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    line += value;
    const parts = line.split("\n");
    line = parts.pop();
    for (const part of parts) {
      if (!part.trim()) continue;
      const evt = JSON.parse(part);
      if (evt.error) throw Error(evt.error);
      if (evt.result) return evt.result;
      onEvent(evt);
    }
  }
  throw Error("Local planning was interrupted. Your sources are unchanged.");
}
export const direction = (p) =>
  p.settings.style.name + " · " + p.settings.style.font;
export const context = (p) => ({
  corpus: p.settings.corpus,
  knowledge: p.settings.knowledge,
  style: direction(p),
});
export function revise(p, i, instruction, signal) {
  return studio(
    "revise",
    {
      ...context(p),
      arc: p.settings.arc,
      v: p.slides[i],
      instruction,
      neighbors: [p.slides[i - 1]?.title, p.slides[i + 1]?.title],
    },
    null,
    signal,
  );
}
export function sources(p, v) {
  const ids = new Set(v.refs);
  return p.settings.corpus.units.filter((u) => ids.has(u.id));
}
export function label(p, v) {
  const a = sources(p, v),
    files = [...new Set(a.map((x) => x.file))];
  if (files.length !== 1) return files.join("  /  ");
  const groups = new Map();
  for (const unit of a) {
    const m = unit.location.match(/^(.+) · row (\d+)/);
    if (!m) continue;
    if (!groups.has(m[1])) groups.set(m[1], new Set());
    groups.get(m[1]).add(Number(m[2]));
  }
  const parts = [...groups].map(([sheet, rows]) => {
    const numbers = [...rows].sort((x, y) => x - y);
    const lo = numbers[0],
      hi = numbers.at(-1);
    return (
      sheet +
      " · " +
      (rows.size === 1
        ? "row " + lo
        : rows.size === hi - lo + 1
          ? "rows " + lo + "–" + hi
          : rows.size + " matching rows")
    );
  });
  return (
    files[0] +
    (parts.length
      ? " / " + parts.join(" / ")
      : a.length === 1
        ? " / " + a[0].location
        : "")
  );
}
