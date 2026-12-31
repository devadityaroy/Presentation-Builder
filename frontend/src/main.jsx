import { DeckPoster } from "./Previews";
import { firstDirection, leadership, pickTemplate, artworkMode } from "./design";
import { Creation, Progress } from "./Creation";
import { studio } from "./studioApi";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Sun,
  Moon,
  Plus,
  Paperclip,
  Link2,
  Sparkles,
  Palette,
  ChevronDown,
  Search,
  X,
  Copy,
  Trash2,
  PenLine,
  Upload,
  LayoutTemplate,
  FolderOpen,
  FileText,
  Presentation,
  LibraryBig,
  Check,
  Database,
  Star,
  Download,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import "./studio.css";
import "@fontsource-variable/inter";
import "./creation.css";
import { themes, Mark, Dialog, Cover, Library } from "./Library";
import { guest, local } from "./local";
import Workspace from "./Workspace";
import { Player } from "./Motion";
import { decode } from "./share.js";
import {
  backupBundle,
  deckBackupName,
  parseBackup,
  readLibraryPrefs,
  sortDecks,
  writeLibraryPrefs,
} from "./features";
export const hosted = import.meta.env.VITE_STATIC === "1";
export const base = (import.meta.env.VITE_API_URL || "") + "/api";
export const headers = () => ({
  Authorization: "Bearer " + sessionStorage.token,
});
export function logout() {
  sessionStorage.clear();
  location.reload();
}
export async function api(path, body, method = body ? "POST" : "GET") {
  if (guest() && path.startsWith("/projects")) return local(path, body, method);
  const res = await fetch(base + path, {
    method,
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && sessionStorage.token) {
    sessionStorage.clear();
    if (path.startsWith("/projects")) {
      notify("Session expired — opened in browser guest storage.");
      return local(path, body, method);
    }
    location.reload();
  }
  if (!res.ok) throw Error((await res.json()).detail || "Please retry");
  return res.json();
}
export const notify = (message) =>
  window.dispatchEvent(new CustomEvent("notice", { detail: message }));
window.onunhandledrejection = (e) =>
  notify(e.reason?.message || "Please try again.");
function Toast() {
  const [text, set] = useState("");
  useEffect(() => {
    let t;
    function on(e) {
      set(e.detail);
      clearTimeout(t);
      t = setTimeout(() => set(""), 5500);
    }
    window.addEventListener("notice", on);
    return () => window.removeEventListener("notice", on);
  }, []);
  return text ? (
    <div className="toast" role="status">
      {String(text)}
      <button onClick={() => set("")}>
        <X />
      </button>
    </div>
  ) : null;
}
function Auth({ close }) {
  const [reg, set] = useState(false);
  return (
    <Dialog close={close}>
      <Mark />
      <h2>{reg ? "Create an account" : "Welcome back"}</h2>
      <p>
        Use a local server account for project storage and Excel refresh. Guest
        projects stay in this browser.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          sessionStorage.token = (
            await api(
              "/auth/" + (reg ? "register" : "login"),
              Object.fromEntries(new FormData(e.target)),
            )
          ).token;
          location.reload();
        }}
      >
        {reg && <input required name="name" placeholder="Full name" />}
        <input name="email" required type="email" placeholder="Email address" />
        <input
          name="password"
          type="password"
          minLength={8}
          required
          placeholder="Password · 8+ characters"
        />
        <button className="primary">
          {reg ? "Register" : "Sign in"}
          <ArrowRight />
        </button>
        <button type="button" onClick={() => set(!reg)}>
          {reg ? "Already a member? Sign in" : "Create an account"}
        </button>
      </form>
    </Dialog>
  );
}
export function Mode() {
  const [dark, set] = useState(document.body.classList.contains("dark"));
  return (
    <button
      className="mode"
      aria-label="Toggle color mode"
      onClick={() => {
        localStorage.display = document.body.classList.toggle("dark")
          ? "dark"
          : "light";
        set(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
document.body.classList.toggle("dark", localStorage.display !== "light");
function App() {
  const [page, nav] = useState("Create"),
    [dialog, show] = useState(""),
    [style, theme] = useState(null),
    [images, setImages] = useState("auto"),
    [text, type] = useState(""),
    [files, attach] = useState([]),
    [editor, open] = useState(null),
    [list, setList] = useState([]),
    [search, find] = useState(""),
    [target, select] = useState(null),
    [count, size] = useState(6),
    [busy, wait] = useState(false),
    [share, view] = useState(null);
  const [engine, setEngine] = useState(hosted ? "classic" : "auto"),
    [slideCount, setSlideCount] = useState(""),
    [direction, setDirection] = useState(""),
    [step, progress] = useState(null),
    controller = useRef();
  const initialPrefs = useRef(null);
  if (!initialPrefs.current)
    initialPrefs.current = readLibraryPrefs(
      typeof localStorage === "undefined" ? null : localStorage,
    );
  const [favorites, setFavorites] = useState(
      () => initialPrefs.current.favorites,
    ),
    [sortBy, setSortBy] = useState(() => initialPrefs.current.sort),
    [backupBusy, setBackupBusy] = useState("");
  const backupInput = useRef();
  useEffect(() => {
    writeLibraryPrefs(localStorage, { favorites, sort: sortBy });
  }, [favorites, sortBy]);
  const report = engine === "classic";
  const box = useRef(),
    input = useRef();
  const refresh = () => api("/projects").then(setList);
  const toggleFavorite = (id) => {
    const key = String(id);
    setFavorites((old) =>
      old.includes(key) ? old.filter((x) => x !== key) : [...old, key],
    );
  };
  function saveBackup(projects, title, all = false) {
    const blob = new Blob(
      [JSON.stringify(backupBundle(projects), null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = deckBackupName(title, all);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function backupDeck(a) {
    try {
      const deck = await api("/projects/" + a.id);
      saveBackup([deck], deck.title || a.title);
      notify("Deck backup downloaded.");
    } catch (e) {
      notify(e.message || "Could not create that backup.");
    }
  }
  async function backupAll() {
    if (!list.length) return notify("Create a deck before backing up.");
    if (backupBusy) return;
    setBackupBusy("Packing backup…");
    try {
      const decks = await Promise.all(
        list.map((a) => api("/projects/" + a.id)),
      );
      saveBackup(decks, "all", true);
      notify(`Backed up ${decks.length} ${decks.length === 1 ? "deck" : "decks"}.`);
    } catch (e) {
      notify(e.message || "Could not back up your decks.");
    } finally {
      setBackupBusy("");
    }
  }
  async function restoreBackup(file) {
    if (!file || backupBusy) return;
    setBackupBusy("Restoring backup…");
    try {
      const decks = parseBackup(await file.text());
      let restored = 0;
      for (const deck of decks) {
        const created = await api("/projects", {
          title: deck.title || "Restored deck",
        });
        await api("/projects/" + created.id + "/import", deck);
        restored++;
      }
      await refresh();
      notify(
        `Restored ${restored} ${restored === 1 ? "deck" : "decks"} from backup.`,
      );
    } catch (e) {
      notify(e.message || "Could not restore that backup.");
    } finally {
      setBackupBusy("");
    }
  }
  useEffect(() => {
    const renderLink = () => {
      if (location.hash.startsWith("#view=")) {
        try {
          view(decode(location.hash.slice(6)));
        } catch {
          notify("This link is incomplete.");
        }
      } else view(null);
    };
    renderLink();
    window.addEventListener("hashchange", renderLink);
    return () => window.removeEventListener("hashchange", renderLink);
  }, []);
  useEffect(() => {
    if (page === "My decks" && !editor)
      refresh().catch((e) => notify(e.message));
  }, [page, editor]);
  const move = (x) => {
    nav(x);
    window.scrollTo(0, 0);
  };
  const choose = (t) => {
    theme(t);
    show("");
    move("Create");
    setTimeout(() => box.current?.focus(), 80);
  };
  async function start(blank = false) {
    if (busy) return;
    if (!blank && !files.length && !text.trim()) {
      box.current.focus();
      return notify("Add a topic, notes or a file first.");
    }
    wait(true);
    try {
      const title = blank
        ? "Untitled deck"
        : text
            .trim()
            .split(/[\n.!?]/)[0]
            .slice(0, 80) ||
          files[0]?.name.replace(/\.[^.]+$/, "") ||
          "Untitled deck";
      if (!blank && !report) {
        controller.current = new AbortController();
        progress({
          stage: "Index sources",
          detail: "Reading the complete source collection",
        });
        const form = new FormData();
        for (const f of files) form.append("files", f);
        form.append("engine", engine);
        form.append("images", artworkMode(engine, images));
        form.append("text", text);
        form.append("direction", direction);
        if (slideCount !== "") {
          if (
            !Number.isInteger(+slideCount) ||
            +slideCount < 1 ||
            +slideCount > 150
          )
            throw Error("Choose between 1 and 150 slides.");
          form.append("count", slideCount);
        }
        form.append(
          "style",
          "Adapt hierarchy, composition and plot to the source and narrative.",
        );
        const result = await studio(
          "create",
          form,
          progress,
          controller.current.signal,
        );
        const draft = await api("/projects", {
          title: result.outline[0].title,
        });
        const next = await api("/projects/" + draft.id);
        const adaptive =
          result.briefing || result.register || engine === "gemini"
            ? pickTemplate(result, direction + "\n" + text)
            : firstDirection(result.outline);
        next.settings = {
          ...result,
          style: style || adaptive,
          adaptive,
          direction,
          transition: "guided",
        };
        await api("/projects/" + draft.id + "/save", next);
        window.scrollTo(0, 0);
        open({ id: draft.id });
        return;
      }
      const p = await api("/projects", { title });
      open({
        id: p.id,
        seed: {
          text: blank ? "" : text,
          files: blank ? [] : files,
          count,
          style: style || themes[0],
          blank,
        },
      });
    } catch (e) {
      if (e.name !== "AbortError") notify(e.message);
    } finally {
      progress(null);
      wait(false);
    }
  }
  if (step)
    return <Progress step={step} cancel={() => controller.current.abort()} />;
  if (share)
    return (
      <Player
        p={share}
        i={0}
        show={() => {
          history.replaceState(null, "", location.pathname);
          view(null);
        }}
      />
    );
  if (editor)
    return (
      <Workspace
        {...editor}
        close={() => {
          open(null);
          attach([]);
          type("");
          move("My decks");
        }}
      />
    );
  const add = (items) => {
    if ([...items].some((f) => f.size > 20971520))
      return notify("Each file must be under 20 MB.");
    attach([...files, ...items]);
  };
  return (
    <div className={"site " + (page === "Create" ? "home" : "")}>
      <header>
        <button onClick={() => move("Create")}>
          <Mark />
        </button>
        <nav>
          {["Create", "My decks", "Templates"].map((x, i) => (
            <button
              key={x}
              className={page === x ? "current" : ""}
              onClick={() => move(x)}
            >
              {x}
            </button>
          ))}
        </nav>
        <div className="row">
          <Mode />
          {!hosted && (
            <button onClick={() => (guest() ? show("account") : logout())}>
              {guest() ? "Sign in" : "Sign out"}
            </button>
          )}

        </div>
      </header>
      {page === "Create" && (
        <Creation
          {...{
            text,
            type,
            files,
            add,
            attach,
            style,
            choose,
            box,
            input,
            show,
            start,
            move,
            report,
            engine,
            setEngine,
            images,
            setImages,
            direction,
            setDirection,
            slideCount,
            setSlideCount,
          }}
        />
      )}
      {page === "Templates" && (
        <main>
          <Library value={style || themes[0]} choose={choose} />
        </main>
      )}
      {page === "My decks" && (
        <main>
          <div className="row">
            <h1 className="grow">My decks</h1>
            <input
              className="search"
              type="search"
              placeholder="Search decks"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
            <button className="primary" onClick={() => move("Create")}>
              <Plus />
              Create
            </button>
          </div>
          <p>
            {guest()
              ? "Stored in this browser on this device."
              : "Saved to your account."}
          </p>
          {(
            <div className="deck-toolbar row">
              <label className="deck-sort">
                Sort
                <select
                  aria-label="Sort decks"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="recent">Recently updated</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="slides">Most slides</option>
                </select>
              </label>
              {favorites.length > 0 && (
                <small>
                  <Star /> {favorites.length} pinned
                </small>
              )}
              <span className="grow" />
              <button
                type="button"
                className="soft"
                disabled={!!backupBusy || !list.length}
                onClick={backupAll}
              >
                <Download /> Back up all
              </button>
              <button
                type="button"
                className="soft"
                disabled={!!backupBusy}
                onClick={() => backupInput.current?.click()}
              >
                <Upload /> Restore backup
              </button>
              <input
                ref={backupInput}
                hidden
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  restoreBackup(file);
                }}
              />
              {backupBusy && <small role="status">{backupBusy}</small>}
            </div>
          )}
          {!list.length && (
            <section className="empty">
              <FolderOpen />
              <h2>Create your first deck</h2>
              <button onClick={() => move("Create")}>
                Plan a presentation <ArrowRight />
              </button>
            </section>
          )}
          {list.length > 0 &&
            !list.filter((a) =>
              a.title.toLowerCase().includes(search.toLowerCase()),
            ).length && (
              <section className="empty">
                <FolderOpen />
                <h2>No decks match “{search}”</h2>
                <p>Try a different name or clear the search.</p>
                <button className="soft" onClick={() => find("")}>Clear search</button>
              </section>
            )}
          <div className="cards">
            {sortDecks(
              list.filter((a) =>
                a.title.toLowerCase().includes(search.toLowerCase()),
              ),
              sortBy,
              favorites,
            ).map((a) => {
              const pinned = favorites.includes(String(a.id));
              return (
                <article key={a.id} className={pinned ? "pinned" : ""}>
                  <button className="open" onClick={() => open({ id: a.id })}>
                    <DeckPoster item={a} />
                    <b>{a.title}</b>
                  </button>
                  <div className="card-foot">
                    <small>
                      {a.count} slides ·{" "}
                      {new Date(a.updated).toLocaleDateString()}
                    </small>
                    <div className="card-actions">
                      <button
                        type="button"
                        className={"fav" + (pinned ? " active" : "")}
                        title={pinned ? "Unpin deck" : "Pin deck to top"}
                        aria-label={pinned ? "Unpin deck" : "Pin deck to top"}
                        aria-pressed={pinned}
                        onClick={() => toggleFavorite(a.id)}
                      >
                        <Star />
                      </button>
                      <button
                        type="button"
                        title="Download deck backup"
                        aria-label={"Back up " + a.title}
                        onClick={() => backupDeck(a)}
                      >
                        <Download />
                      </button>
                      {[PenLine, Copy, Trash2].map((Icon, i) => (
                        <button
                          key={i}
                          title={["Rename", "Duplicate", "Delete"][i]}
                          onClick={() => {
                            show(["Rename", "Duplicate", "Delete"][i]);
                            select(a);
                          }}
                        >
                          <Icon />
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </main>
      )}
      {dialog === "account" && <Auth close={() => show("")} />}
      {dialog === "templates" && (
        <Dialog wide close={() => show("")}>
          <Library value={style || themes[0]} choose={choose} />
        </Dialog>
      )}
      {dialog === "url" && (
        <Dialog close={() => show("")}>
          <h2>Import a web page</h2>
          <p>
            {guest()
              ? "An article import contacts the public website. Cloud editing is optional."
              : "Use a public HTTPS article without a sign-in."}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim())
                attach([
                  ...files,
                  new File([text], "Notes.txt", { type: "text/plain" }),
                ]);
              type(e.target.url.value);
              show("");
            }}
          >
            <input
              name="url"
              type="url"
              pattern="https://.*"
              required
              placeholder="https://…"
            />
            <button className="primary">Use this link</button>
          </form>
        </Dialog>
      )}
      {target &&
        dialog &&
        ["Rename", "Duplicate", "Delete"].includes(dialog) && (
          <Dialog close={() => show("")}>
            <h2>{dialog} deck</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api(
                  "/projects/" +
                    target.id +
                    (dialog === "Duplicate" ? "/duplicate" : ""),
                  { title: e.target.titleField?.value },
                  dialog === "Rename"
                    ? "PUT"
                    : dialog === "Delete"
                      ? "DELETE"
                      : "POST",
                );
                show("");
                refresh();
              }}
            >
              {dialog === "Rename" ? (
                <input name="titleField" required defaultValue={target.title} />
              ) : (
                <p>{target.title}</p>
              )}
              <button className="primary">{dialog}</button>
            </form>
          </Dialog>
        )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <>
    <App />
    <Toast />
  </>,
);
