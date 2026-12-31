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
            ((v.type === "image" || v.type === "opening" || v.type === "closing") && v.asset && !p.settings?.corpus?.assets?.[v.asset]))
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
        msg("Generating editable PowerPoint…");
        const r = await fetch(base + path + "/export/" + type, {
          method: "POST",
          headers: headers(),
        });
        if (!r.ok) {
          let detail = "Export failed.";
          try { detail = (await r.json()).detail || detail; } catch {}
          throw Error(detail);
        }
        downloadBlob(await r.blob(), "AutoDeck." + type);
        let report = "Download prepared.";
        try { const x = JSON.parse(r.headers.get("X-Report") || "[]"); if (Array.isArray(x) && x.length) report = x.join(" "); } catch {}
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
          Template photography with editable text, charts, tables and notes.
          PowerPoint may substitute fonts. Choose PPTX below for an exact visual copy.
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
          ? "Choose HTML for offline motion and keyboard navigation. PowerPoint uses standard slide transitions. PDF and PNG are still images; PDF + notes adds a printable notes page after every slide."
          : "HTML plays offline with keyboard navigation. These formats flatten the slide content. PDF + notes adds a printable notes page after every slide."}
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
        <button
          className="soft"
          disabled={busy}
          title="PDF with each slide followed by a speaker-notes page"
          onClick={() => run("pdf-notes")}
        >
          PDF + notes
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              await save();
              const { downloadBlob } = await import("./render");
              const { buildBrief } = await import("./features");
              downloadBlob(
                new Blob([buildBrief(p).markdown], { type: "text/markdown" }),
                "AutoDeck-brief.md",
              );
              msg("Executive brief & speaker notes exported.");
            } catch (e) {
              msg(e.message || "Could not export the brief.");
            } finally {
              wait(false);
            }
          }}
        >
          Brief (.md)
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              await save();
              const { downloadBlob } = await import("./render");
              const script = p.slides
              .map((s, idx) => {
                const kpiLine = s.kpis?.length
                  ? "KPIs: " +
                    s.kpis.map((k) => `${k.label}: ${k.value}`).join(" | ") +
                    "\n"
                  : "";
                const bullets = s.bullets?.length
                  ? s.bullets.map((b) => `  * ${b}`).join("\n") + "\n"
                  : "";
                return (
                  `[SLIDE ${idx + 1}] ${s.title}\n` +
                  `${s.message}\n` +
                  kpiLine +
                  bullets +
                  `TALK TRACK: ${s.notes || s.message}\n`
                );
              })
              .join("\n" + "=".repeat(50) + "\n\n");
            downloadBlob(
              new Blob(
                [`${p.title || "Presentation"} — Speaker Script\n\n${script}`],
                { type: "text/plain" },
              ),
              "AutoDeck-speaker-script.txt",
            );
              msg("Speaker script exported.");
            } catch (e) {
              msg(e.message || "Could not export the script.");
            } finally {
              wait(false);
            }
          }}
        >
          Script (.txt)
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              await save();
              const { downloadBlob } = await import("./render");
              const payload = {
              title: p.title,
              recordCount: p.settings.recordCount || 0,
              slides: p.slides.map((s, idx) => ({
                index: idx + 1,
                type: s.type,
                title: s.title,
                message: s.message,
                kpis: s.kpis || [],
                bullets: s.bullets || [],
                chart: s.chart || null,
                table: s.matrix || null,
                notes: s.notes || "",
              })),
            };
            downloadBlob(
              new Blob([JSON.stringify(payload, null, 2)], {
                type: "application/json",
              }),
              "AutoDeck-data.json",
            );
              msg("Structured deck JSON exported.");
            } catch (e) {
              msg(e.message || "Could not export JSON.");
            } finally {
              wait(false);
            }
          }}
        >
          Data (.json)
        </button>
        <button
          className="soft"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              await save();
              const { downloadBlob } = await import("./render");
              const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
              const lines = [];
            p.slides.forEach((s, idx) => {
              if (s.matrix?.length) {
                lines.push(esc(`Slide ${idx + 1}: ${s.title}`));
                s.matrix.forEach((r) => lines.push(r.map(esc).join(",")));
                lines.push("");
              } else if (s.chart?.points?.length) {
                lines.push(esc(`Slide ${idx + 1}: ${s.title}`));
                lines.push([esc(s.chart.category || "Group"), esc(s.chart.name || "Value")].join(","));
                s.chart.points.forEach((pt) =>
                  lines.push([esc(pt.label), esc(pt.display ?? pt.value)].join(",")),
                );
                lines.push("");
              }
            });
            downloadBlob(
              new Blob([lines.join("\n") || "Slide,Title\n"], {
                type: "text/csv",
              }),
              "AutoDeck-tables.csv",
            );
              msg("Deck tables & chart data exported as CSV.");
            } catch (e) {
              msg(e.message || "Could not export CSV.");
            } finally {
              wait(false);
            }
          }}
        >
          Tables (.csv)
        </button>
      </div>
      <p role="status">{status}</p>
    </Dialog>
  );
}
