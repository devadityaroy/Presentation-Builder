import { DeckPoster } from "./Previews";
import { firstDirection } from "./design";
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
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import "./studio.css";
import { themes, Mark, Dialog, Cover, Library } from "./Library";
import { guest, local } from "./local";
import Workspace from "./Workspace";
import { Player } from "./Motion";
import { decode } from "./share.js";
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
  if (res.status === 401 && sessionStorage.token) logout();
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
document.body.classList.toggle("dark", localStorage.display === "dark");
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
  const report = engine === "classic";
  const box = useRef(),
    input = useRef();
  const refresh = () => api("/projects").then(setList);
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
        form.append(
          "images",
          images === "auto"
            ? ["gemini", "nvidia"].includes(engine)
              ? engine
              : "local"
            : images,
        );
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
          result.briefing || result.register
            ? {
                name: "Leadership",
                category: "Adaptive",
                adaptive: true,
                edition: 0,
                title: result.outline[0].title,
                layout: "split",
                font: "sans",
                paper: "#ffffff",
                text: "#070b30",
                accent: "#007979",
                palette: ["#007979", "#047e97", "#db6828"],
                reason:
                  "A consistent navy and teal presentation with summaries, photographs and editable evidence.",
              }
            : firstDirection(result.outline);
        next.settings = {
          ...result,
          style: style || adaptive,
          adaptive,
          direction,
          transition: "guided",
        };
        await api("/projects/" + draft.id + "/save", next);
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
          <button className="black" onClick={() => start(true)}>
            <Plus /> Blank deck
          </button>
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
          {!list.length && (
            <section className="empty">
              <FolderOpen />
              <h2>Create your first deck</h2>
              <button onClick={() => move("Create")}>
                Plan a presentation <ArrowRight />
              </button>
            </section>
          )}
          <div className="cards">
            {list
              .filter((a) =>
                a.title.toLowerCase().includes(search.toLowerCase()),
              )
              .map((a, j) => (
                <article key={a.id}>
                  <button className="open" onClick={() => open({ id: a.id })}>
                    <DeckPoster item={a} />
                    <b>{a.title}</b>
                  </button>
                  <div className="row">
                    <small className="grow">
                      {a.count} slides ·{" "}
                      {new Date(a.updated).toLocaleDateString()}
                    </small>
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
                </article>
              ))}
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
