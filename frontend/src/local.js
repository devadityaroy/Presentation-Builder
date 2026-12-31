// Guest decks live in IndexedDB. A signed-in session always uses the existing API.
export const guest = () => !sessionStorage.token;
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open("AutoDeckStudio", 1);
  r.onupgradeneeded = () =>
    r.result.createObjectStore("projects", { keyPath: "id" });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function store(method, ...args) {
  const con = await db;
  return new Promise((resolve, reject) => {
    const t = con.transaction("projects", "readwrite"),
      r = t.objectStore("projects")[method](...args);
    t.oncomplete = () => resolve(r.result);
    t.onabort = () => reject(t.error);
  });
}
export async function local(path, body, method) {
  const [, , id, op, vid] = path.split("/");
  if (!id && method === "GET")
    return (await store("getAll"))
      .map(({ id, title, status, updated, slides, settings }) => ({
        id,
        title,
        status,
        updated,
        count: slides.length,
        style: settings.style,
      }))
      .sort((a, b) => b.updated.localeCompare(a.updated));
  if (method === "DELETE" && !op) return store("delete", id);
  let p = id
    ? await store("get", id)
    : {
        id: crypto.randomUUID(),
        settings: {},
        title: body.title,
        data: [],
        theme: {},
        slides: [],
        status: "draft",
        files: [],
        history: [],
      };
  if (!p) throw Error("This deck is unavailable in this browser.");
  if (op === "import") {
    const restored = {
      id,
      title: body.title || "Restored deck",
      settings: body.settings || {},
      slides: Array.isArray(body.slides) ? body.slides : [],
      data: Array.isArray(body.data) ? body.data : [],
      theme: body.theme || {},
      files: [],
      status: body.slides?.length ? "ready" : "draft",
      history: [],
      updated: new Date().toISOString(),
    };
    await store("put", restored);
    const { history: _, ...result } = restored;
    return result;
  }
  let { history, ...current } = p;
  if (op === "history") return history.map(({ id, date }) => ({ id, date }));
  if (method === "GET") return current;
  if (op === "duplicate") {
    p.id = crypto.randomUUID();
    p.title += " copy";
    p.history = [];
  }
  if (method === "PUT") p.title = body.title;
  if (op === "save" || op === "restore") {
    const next =
      op === "restore" ? history.find((x) => x.id === vid).current : body;
    history.unshift({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      current,
    });
    p = {
      ...next,
      id,
      history: history.slice(0, 15),
      status: next.slides.length && (!next.settings.corpus||next.settings.quality?.passed) ? "ready" : "draft",
    };
  }
  p.updated = new Date().toISOString();
  await store("put", p);
  const { history: _, ...result } = p;
  return result;
}
