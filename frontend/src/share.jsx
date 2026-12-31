import React, { useState } from "react";
import { Dialog, art } from "./Library";
import { previewLink } from "./share.js";
import { base, headers } from "./main";
import { guest } from "./local";
import { matchArt } from "./plan";

export function Share({ p, save, path, show }) {
  const [copied, set] = useState(false);
  const [status, msg] = useState("");
  const [busy, wait] = useState(false);
  const [{ url, compact, problem }, setLink] = useState({});
  React.useEffect(() => {
    let active = true;
    setLink({});
    previewLink(p).then(
      (link) => {
        if (active) setLink(link);
      },
      (error) => {
        if (active) setLink({ problem: error.message });
      },
    );
    return () => {
      active = false;
    };
  }, [p]);

  async function download(type, native = false) {
    wait(true);
    msg("Saving…");
    try {
      if (!p.slides.length) throw Error("Build the slides before exporting.");
      for (const [i, v] of p.slides.entries()) {
        if (
          v.editorial &&
          (!v.title?.trim() ||
            !v.message?.trim() ||
            (v.type === "chart" && !v.chart?.points?.length) ||
            (v.type === "table" &&
              (!v.matrix?.[0]?.length ||
                v.matrix.length < 2 ||
                v.matrix.some((row) => row.length !== v.matrix[0].length))) ||
            ((v.type === "image" ||
              v.type === "opening" ||
              v.type === "closing") &&
              v.asset &&
              !p.settings?.corpus?.assets?.[v.asset]))
        )
          throw Error(
            "Slide " +
              (i + 1) +
              " is incomplete. Add the missing content before exporting.",
          );
      }
      if (save) await save();
      const { renderDeck, downloadBlob } = await import("./render");
      if (native && type === "pptx") {
        const { editable } = await import("./native");
        await editable(p, async (v) => {
          if (v.editorial) return p.settings?.corpus?.assets?.[v.asset] || null;
          const image = await fetch(
            art(
              v.image ||
                matchArt(v.title + " " + v.message) ||
                p.settings.style?.image,
            ),
          );
          if (!image.ok) return null;
          const file = await image.blob();
          return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(file);
          });
        });
        msg(
          "Verified " +
            p.slides.length +
            " PowerPoint slides. Download prepared.",
        );
      } else if (native) {
        msg("Generating file…");
        const r = await fetch(base + path + "/export/" + type, {
          method: "POST",
          headers: headers(),
        });
        if (!r.ok) {
          let detail = "Export failed.";
          try {
            detail = (await r.json()).detail || detail;
          } catch {}
          throw Error(detail);
        }
        downloadBlob(await r.blob(), "AutoDeck." + type);
        let report = "Download prepared.";
        try {
          const x = JSON.parse(r.headers.get("X-Report") || "[]");
          if (Array.isArray(x) && x.length) report = x.join(" ");
        } catch {}
        msg(report);
      } else {
        await renderDeck(p, type, msg);
        msg("Download prepared.");
      }
    } catch (e) {
      msg(e.message || "Could not create this file.");
    } finally {
      wait(false);
    }
  }

  return (
    <Dialog close={() => show("")}>
      <h2>Share & download</h2>
      <p>
        The link contains slide text, visible KPI values, and the chart/table
        values shown on slides. Displayed images are included when they are
        embedded. Notes and unused columns are excluded. Imported masters use a
        simplified design.
      </p>
      <p>
        Anyone with the link and access to this site can read the snapshot. It
        cannot be revoked. For a local app, use HTML to send a copy to another
        computer.
      </p>
      {compact && (
        <p>This link uses smaller photos. Download HTML for full resolution.</p>
      )}
      {!url ? (
        <p>{problem || "Preparing preview…"}</p>
      ) : (
        <>
          <input
            aria-label="View link"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <div className="row">
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  set(true);
                  setTimeout(() => set(false), 1500);
                } catch {
                  msg(
                    "Could not copy the link. You can still copy it manually.",
                  );
                }
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a target="_blank" rel="noopener noreferrer" href={url}>
              Open preview ↗
            </a>
          </div>
        </>
      )}

      <h3>Download</h3>
      <p>Download the deck as PowerPoint, PDF, PNG images, or HTML.</p>
      <div className="row">
        <button
          className="soft"
          disabled={busy}
          onClick={() => download("pptx", true)}
        >
          PPTX (editable)
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={() => download("pptx")}
        >
          PPTX (visual)
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={() => download("pdf")}
        >
          PDF
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={() => download("zip")}
        >
          PNG
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={() => download("html")}
        >
          HTML
        </button>
      </div>
      {!guest() && !p.settings.corpus && (
        <details>
          <summary>Server Office conversion</summary>
          <div className="row">
            {["pdf", "zip"].map((x) => (
              <button key={x} disabled={busy} onClick={() => download(x, true)}>
                {x === "zip" ? "PNG" : x.toUpperCase()} (server)
              </button>
            ))}
          </div>
          <small>Requires LibreOffice on the server.</small>
        </details>
      )}
      <p role="status">{status}</p>
    </Dialog>
  );
}
