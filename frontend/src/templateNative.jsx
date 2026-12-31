import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { getFontEmbedCSS, toCanvas } from "html-to-image";
import { Canvas } from "./Canvas";
import { visiblePixels } from "./render";

// Preserve the preview's photo masks, rules and folio as a single artwork layer.
// All user copy (including individual KPI labels and values) remains editable.
export async function templateSlide(slide, p, v) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-5000px;top:0;width:1440px;height:810px;pointer-events:none";
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<Canvas p={p} v={v} />));
    const page = host.firstElementChild;
    if (!page.classList.contains("designed")) return false;
    await Promise.all(
      [...page.querySelectorAll("img")].map((img) => img.decode()),
    );
    await document.fonts.ready;
    const bounds = page.getBoundingClientRect();
    const boxes = [];
    for (const el of page.querySelectorAll("[data-copy]")) {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const title = el.tagName === "H2";
      const serif = title && p.settings.style?.font === "serif";
      // Office may substitute a wider typeface. Fit inside the measured box.
      const scale = 960 / bounds.width;
      const size = parseFloat(style.fontSize) * scale;
      const color = style.color
        .match(/\d+/g)
        .slice(0, 3)
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join("");
      if (el.textContent)
        boxes.push({
          value: el.textContent,
          options: {
            x: ((rect.left - bounds.left) * scale) / 72,
            y: ((rect.top - bounds.top) * scale) / 72,
            w: (rect.width * scale) / 72,
            h: (rect.height * scale) / 72,
            margin: 0,
            paraSpaceAfter: 0,
            paraSpaceBefore: 0,
            bold: parseFloat(style.fontWeight) >= 650,
            color,
            fontFace: serif ? "Georgia" : "Arial",
            fontSize: size * (serif ? 0.82 : title ? 0.92 : 0.96),
            charSpacing: title ? -size * 0.035 : 0,
            align:
              style.textAlign === "center"
                ? "center"
                : style.textAlign === "right"
                  ? "right"
                  : "left",
            valign: "middle",
            fit: "shrink",
            wrap: true,
            objectName: title
              ? "Headline"
              : el.tagName === "P"
                ? "Summary"
                : "Detail",
          },
        });
      el.style.color = "transparent";
      el.style.textShadow = "none";
    }
    const fonts = await getFontEmbedCSS(page);
    const canvas = await toCanvas(page, {
      pixelRatio: 1,
      fontEmbedCSS: fonts,
      width: 1440,
      height: 810,
    });
    if (!visiblePixels(canvas))
      throw Error(
        "Template artwork could not be rendered. Try exporting again.",
      );
    slide.addImage({
      data: canvas.toDataURL("image/png"),
      x: 0,
      y: 0,
      w: 960 / 72,
      h: 7.5,
      objectName: "Template photograph and details",
      altText: v.title,
    });
    for (const box of boxes) slide.addText(box.value, box.options);
    slide.addNotes([v.notes, v.sourceLine].filter(Boolean).join("\n"));
    return true;
  } finally {
    root.unmount();
    host.remove();
  }
}
