import React, { useState } from "react";
import { base, headers } from "./main";
import { guest } from "./local";
import { matchArt } from "./plan";
import { art } from "./Library";
import { Dialog } from "./Library";
export function Export({ save, path, show, p }) {
  const [status, msg] = useState(""),
    [busy, wait] = useState(false);
  async function run(type, native = false) {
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
            (v.type === "image" && !p.settings.corpus.assets[v.asset]))
        )
          throw Error(
            "Slide " +
              (i + 1) +
              " is incomplete. Add the missing content before exporting.",
          );
      }
      await save();
      const { renderDeck, downloadBlob } = await import("./render");
      if (native && type === "pptx") {
        const { editable } = await import("./native");
        await editable(p, async (v) => {
          if (v.editorial) return p.settings.corpus.assets[v.asset] || null;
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
        msg("Generating editable PowerPoint…");
        const r = await fetch(base + path + "/export/" + type, {
          method: "POST",
          headers: headers(),
        });
        if (!r.ok) throw Error((await r.json()).detail);
        downloadBlob(await r.blob(), "AutoDeck." + type);
        msg(JSON.parse(r.headers.get("X-Report") || "[]").join(" "));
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
      <h2>Export deck</h2>
      {p.settings.corpus && !p.settings.quality?.passed && (
        <p role="alert">
          Draft export · unresolved or pending checks. Review the pending checks
          before distributing.
        </p>
      )}
      <>
        <button
          className="primary"
          disabled={busy}
          onClick={() => run("pptx", true)}
        >
          Editable PowerPoint
        </button>
        <p>
          Native text, charts and notes with simplified layouts. No browser
          motion is included.
        </p>
        {!guest() && !p.settings.corpus && (
          <details>
            <summary>Office conversion</summary>
            {["pdf", "zip"].map((x) => (
              <button key={x} disabled={busy} onClick={() => run(x, true)}>
                {x === "zip" ? "PNG" : x.toUpperCase()}
              </button>
            ))}
            <small>Requires LibreOffice on the server.</small>
          </details>
        )}
      </>
      <h3>Preserve the web design</h3>
      <p>
        Rendered slides keep your layout. PowerPoint includes speaker notes.
        {p.slides.every((v) => v.editorial)
          ? "Choose HTML for offline motion and keyboard navigation. PowerPoint uses standard slide transitions. PDF and PNG are still images."
          : "HTML plays offline with keyboard navigation. These formats flatten the slide content."}
      </p>
      <div className="row">
        {["pptx", "pdf", "zip", "html"].map((x) => (
          <button
            className="soft"
            key={x}
            disabled={busy}
            onClick={() => run(x)}
          >
            {x === "zip" ? "PNG" : x.toUpperCase()}
          </button>
        ))}
      </div>
      <p role="status">{status}</p>
    </Dialog>
  );
}
