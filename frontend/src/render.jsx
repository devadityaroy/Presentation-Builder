import { embedPhoto } from "./artwork.js";
import { savePowerPoint } from "./powerMotion.js";
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Canvas } from "./Canvas";
import { toCanvas, getFontEmbedCSS } from "html-to-image";

export function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function visiblePixels(canvas) {
  const sample = document.createElement("canvas");
  sample.width = 240;
  sample.height = 135;
  const ctx = sample.getContext("2d");
  ctx.drawImage(canvas, 0, 0, 240, 135);
  const rgba = ctx.getImageData(0, 0, 240, 135).data;
  let changed = 0;
  for (let i = 4; i < rgba.length; i += 4) {
    if (
      rgba[i + 3] > 32 &&
      Math.max(...[0, 1, 2].map((j) => Math.abs(rgba[i + j] - rgba[j]))) > 22 &&
      ++changed > 40
    )
      return true;
  }
  return false;
}
async function capture(p, progress, live = false) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-5000px;top:0;width:1440px;height:810px;overflow:hidden";
  document.body.appendChild(host);
  const root = createRoot(host),
    images = [];
  try {
    await document.fonts.ready;
    let fonts;
    for (let i = 0; i < p.slides.length; i++) {
      progress("Rendering " + (i + 1) + " / " + p.slides.length);
      flushSync(() => root.render(<Canvas p={p} v={p.slides[i]} key={i} />));
      await Promise.all(
        Array.from(host.querySelectorAll("img"), (el) => el.decode()),
      );
      if (!live) {
        // html-to-image can miss container-query units; resolve them for a fixed 1440×810 capture host.
        host.querySelectorAll("[style]").forEach((el) => {
          const css = el.getAttribute("style");
          if (css && /cq[wh]/.test(css)) {
            el.setAttribute(
              "style",
              css
                .replace(/([\d.]+)cqw/g, (_, n) => parseFloat(n) * 14.4 + "px")
                .replace(/([\d.]+)cqh/g, (_, n) => parseFloat(n) * 8.1 + "px"),
            );
          }
        });
      }
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      await document.fonts.ready;
      fonts ??= await getFontEmbedCSS(host);
      if (live) {
        for (const img of host.querySelectorAll("img")) {
          img.src = await embedPhoto(img.getAttribute("src"));
        }
        images.push(host.firstChild.outerHTML);
        continue;
      }
      let page;
      for (let attempt = 0; attempt < 3; attempt++) {
        const canvas = await toCanvas(host.firstChild, {
          pixelRatio: 1,
          fontEmbedCSS: fonts,
          width: 1440,
          height: 810,
          backgroundColor: getComputedStyle(host.firstChild).backgroundColor,
        });
        if (visiblePixels(canvas)) {
          page = canvas.toDataURL("image/png");
          break;
        }
        // Some browsers delay foreignObject image and font decoding.
        await new Promise((resolve) =>
          setTimeout(resolve, 200 * (attempt + 1)),
        );
      }
      if (!page)
        throw Error(
          "Slide " +
            (i + 1) +
            " rendered blank. Try Editable PowerPoint or open the deck in Chrome.",
        );
      images.push(page);
    }
    if (live) {
      const { player } = await import("./offlinePlayer.js");
      return player(p, images, fonts);
    }
  } finally {
    root.unmount();
    host.remove();
  }
  return images;
}
export async function renderSlide(p, index) {
  const slide = p.slides[index];
  if (!slide) throw Error("That slide is unavailable.");
  const images = await capture(
    {
      ...p,
      previewCount: p.slides.length,
      slides: [{ ...slide, number: index + 1 }],
    },
    () => {},
    false,
  );
  if (!images[0]) throw Error("Could not render this slide.");
  return images[0];
}
export async function renderDeck(p, fmt, progress) {
  if (fmt === "html" && p.slides.every((v) => v.editorial)) {
    downloadBlob(
      new Blob([await capture(p, progress, true)], { type: "text/html" }),
      "AutoDeck.html",
    );
    return;
  }
  const pages = await capture(p, progress);
  if (fmt === "html") {
    const source =
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AutoDeck</title><style>body{margin:0;background:#121212;color:white;text-align:center;font:16px system-ui}img{max-width:100%;width:100%;height:91vh;object-fit:contain}button{cursor:pointer;border:none;border-radius:8px;padding:8px 20px;margin:8px}img:not([hidden]){animation:enter .35s ease}@keyframes enter{from{opacity:0;transform:scale(.98)}}@media(prefers-reduced-motion:reduce){img{animation:none!important}}</style>' +
      pages
        .map(
          (img, i) =>
            "<img " +
            (i ? "hidden " : "") +
            'alt="Slide ' +
            (i + 1) +
            '" src="' +
            img +
            '">',
        )
        .join("") +
      '<div><button onclick="step(-1)">Previous</button><span></span><button onclick="step(1)">Next</button></div><script>let n=0;function step(x){let a=document.images;n=Math.max(0,Math.min(a.length-1,n+x));Array.from(a).forEach((img,i)=>img.hidden=i!==n);document.querySelector("span").textContent=(n+1)+" / "+a.length}onkeydown=e=>step(e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0);step(0)</script></html>';
    downloadBlob(new Blob([source], { type: "text/html" }), "AutoDeck.html");
  } else if (fmt === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "pt",
      format: [960, 540],
    });
    pages.forEach((img, i) => {
      if (i) pdf.addPage();
      pdf.addImage(img, "PNG", 0, 0, 960, 540, undefined, "FAST");
    });
    pdf.save("AutoDeck.pdf");
  } else if (fmt === "pdf-notes") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "pt",
      format: [960, 540],
    });
    const darkPage = () => {
      pdf.setFillColor(18, 21, 30);
      pdf.rect(0, 0, 960, 540, "F");
    };
    pages.forEach((img, i) => {
      if (i) pdf.addPage([960, 540], "landscape");
      pdf.addImage(img, "PNG", 0, 0, 960, 540, undefined, "FAST");
      pdf.addPage([960, 540], "landscape");
      darkPage();
      const v = p.slides[i] || {};
      pdf.setTextColor(160, 170, 195);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(
        "SLIDE " + (i + 1) + " OF " + pages.length + "  ·  SPEAKER NOTES",
        48,
        52,
      );
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(25);
      const title = pdf.splitTextToSize(String(v.title || "Untitled"), 864);
      pdf.text(title, 48, 88);
      let y = 88 + title.length * 30 + 12;
      pdf.setFont("helvetica", "normal");
      if (v.message) {
        pdf.setFontSize(12);
        pdf.setTextColor(180, 190, 210);
        const msg = pdf.splitTextToSize(String(v.message), 864);
        pdf.text(msg, 48, y);
        y += msg.length * 17 + 18;
      }
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(16);
      const notes = String(v.notes || "No speaker notes for this slide.");
      const lines = pdf.splitTextToSize(notes, 864);
      for (let line of lines) {
        if (y > 500) {
          pdf.addPage([960, 540], "landscape");
          darkPage();
          pdf.setTextColor(160, 170, 195);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(11);
          pdf.text(
            "SLIDE " + (i + 1) + "  ·  SPEAKER NOTES (CONTINUED)",
            48,
            52,
          );
          pdf.setTextColor(255, 255, 255);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(16);
          y = 92;
        }
        pdf.text(line, 48, y);
        y += 24;
      }
    });
    pdf.save("AutoDeck-notes.pdf");
  } else if (fmt === "zip") {
    const { default: Zip } = await import("jszip"),
      zip = new Zip();
    pages.forEach((img, i) =>
      zip.file(
        "Slide-" + String(i + 1).padStart(2, "0") + ".png",
        img.split(",")[1],
        { base64: true },
      ),
    );
    downloadBlob(await zip.generateAsync({ type: "blob" }), "AutoDeck-PNG.zip");
  } else {
    const { default: PowerPoint } = await import("pptxgenjs"),
      deck = new PowerPoint();
    deck.layout = "LAYOUT_WIDE";
    pages.forEach((img, i) => {
      const slide = deck.addSlide();
      slide.addImage({ data: img, x: 0, y: 0, w: 13.333333, h: 7.5 });
      slide.addNotes(
        [p.slides[i].notes, p.slides[i].sourceLine].filter(Boolean).join("\n"),
      );
    });
    await savePowerPoint(deck, p, "AutoDeck.pptx", true);
  }
}
