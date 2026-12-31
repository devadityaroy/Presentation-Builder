// Resolve artwork in one place for preview, the player, sharing and both PPTX paths.
const artKeys = new Set([
  "abstract",
  "art",
  "books",
  "city",
  "desert",
  "facade",
  "field",
  "fireworks",
  "flower",
  "forest",
  "glass",
  "lab",
  "leaf",
  "office",
  "orange",
  "peak",
  "sea",
  "sky",
  "space",
  "team",
  "tech",
  "wave",
]);
export const art = (key) =>
  "/art/" + (artKeys.has(key) ? key : "art") + ".jpg";

export function photoSource(p, v) {
  const { style, corpus, imagesOff } = p.settings;
  const supplied = corpus?.assets?.[v.asset];
  const opening = v.type === "opening";
  if (!opening && !["image", "closing"].includes(v.type)) return null;
  if (supplied) {
    const library =
      v.libraryCover === v.asset || v.asset === "illustration-template";
    if (
      opening &&
      library &&
      style?.image &&
      (!style.adaptive || v.asset === "illustration-template")
    )
      return art(style.image);
    return supplied;
  }
  if (imagesOff || v.hideArtwork) return null;
  if (opening || v.type === "image") return art(style?.image);
  if (v.type === "closing") {
    const slides = p.slides.length ? p.slides : p.settings.outline || [];
    if (!slides.some((s) => s.type === "opening")) return art(style?.image);
    if (
      slides.length >= 4 &&
      !slides.some((s) => s.type === "image") &&
      style?.image
    )
      return art(style.image);
  }
  return null;
}

// If a deck is trimmed down to just a chart or a table, keep its visual identity
// without covering cells, removing the exhibit or adding a slide.
export function headerArt(p, v) {
  const slides = p.slides.length ? p.slides : p.settings.outline || [];
  if (
    p.settings.imagesOff ||
    v.hideArtwork ||
    (slides.indexOf(v) + 1 || v.number) !== 1
  )
    return null;
  if (
    slides.some((s) =>
      ["title", "opening", "closing", "image"].includes(s.type),
    )
  )
    return null;
  return art(p.settings.style?.image);
}

export async function embedPhoto(source) {
  if (!source || source.startsWith("data:")) return source;
  const response = await fetch(source);
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/")
  )
    throw Error(
      "The template photo could not load. Reload the deck and try again.",
    );
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () =>
      reject(new Error("Could not embed the template photo."));
    reader.readAsDataURL(blob);
  });
}
