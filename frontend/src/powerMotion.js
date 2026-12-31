// Validate the package that will actually be downloaded, including each
// slide's relationships. A zip header alone cannot establish a usable export.
function xmlDocument(xml) {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror"))
    throw Error("Invalid PowerPoint XML. Export stopped.");
  return document;
}
const nodes = (root, name) => [...root.getElementsByTagNameNS("*", name)];

export async function validatePackage(zip, slides, rendered = false, imagesOff = false) {
  const read = async (path) => {
    const part = zip.file(path);
    if (!part) throw Error("PowerPoint is missing " + path);
    return xmlDocument(await part.async("string"));
  };
  const manifest = await read("ppt/presentation.xml");
  if (!slides.length || nodes(manifest, "sldId").length !== slides.length)
    throw Error("PowerPoint slide count mismatch. Export stopped.");
  let pictureCount = 0;
  for (const [i, v] of slides.entries()) {
    const name = "slide" + (i + 1) + ".xml";
    const doc = await read("ppt/slides/" + name);
    const content = nodes(doc, "t")
      .map((t) => t.textContent)
      .join("")
      .replace(/\s/g, "");
    const pictures = nodes(doc, "blip");
    pictureCount += pictures.length;
    const charts = nodes(doc, "chart");
    const fail = (why) => {
      throw Error(
        "Slide " +
          (i + 1) +
          " " +
          why +
          ". Check the slide before exporting again.",
      );
    };
    if (!content && !pictures.length && !charts.length) fail("is empty");
    if (!imagesOff && !v.hideArtwork && ["title","opening","image"].includes(v.type) && !pictures.length)
      fail("is missing its photograph");
    if (rendered && !pictures.length) fail("has no rendered image");
    if (!rendered && v.editorial) {
      if (
        !v.title?.trim() ||
        !v.message?.trim() ||
        ![v.title, v.message].every((t) =>
          content.includes(t.replace(/\s/g, "")),
        )
      )
        fail("is missing text");
      if (
        v.type === "table" &&
        (!nodes(doc, "tbl").length ||
          !v.matrix
            ?.flat()
            .every((x) => content.includes(String(x).replace(/\s/g, ""))))
      )
        fail("is missing table cells");
      if (v.type === "chart" && !charts.length) fail("is missing its chart");
      if (
        v.asset &&
        ["opening", "closing", "image"].includes(v.type) &&
        !pictures.length
      )
        fail("is missing artwork");
    }
    if (!pictures.length && !charts.length) continue;
    const rels = nodes(
      await read("ppt/slides/_rels/" + name + ".rels"),
      "Relationship",
    );
    for (const node of [...pictures, ...charts]) {
      const id = node.getAttribute("r:embed") || node.getAttribute("r:id");
      const target = rels
        .find((r) => r.getAttribute("Id") === id)
        ?.getAttribute("Target");
      if (!target) fail("has a broken media link");
      const path = new URL(
        target,
        "https://local.invalid/ppt/slides/",
      ).pathname.slice(1);
      const entry = zip.file(path);
      if (!entry || !(await entry.async("uint8array")).length)
        fail("has missing media");
      if (node.localName === "chart" && !nodes(await read(path), "pt").length)
        fail("has an empty chart");
    }
  }
  if (!pictureCount && !imagesOff && !slides.some(v => v.hideArtwork))
    throw Error("No pictures were embedded. Check the deck artwork before exporting.");
}

// PowerPoint has no equivalent of the browser's measured object travel.
// Add standard DrawingML transitions to both native and rendered decks.
export async function savePowerPoint(
  deck,
  project,
  filename,
  rendered = false,
) {
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(
    await deck.write({ outputType: "arraybuffer" }),
  );
  for (const [i, v] of project.slides.entries()) {
    if (
      !v.editorial ||
      project.settings.transition === "none" ||
      !i ||
      v.motion === "none" ||
      project.slides[i - 1].motion === "none"
    )
      continue;
    const path = "ppt/slides/slide" + (i + 1) + ".xml",
      xml = await zip.file(path).async("string");
    if (xml.includes("<p:transition")) continue;
    const effect =
      project.settings.transition === "slide"
        ? '<p:push dir="l"/>'
        : v.type === "chart" || v.type === "table"
          ? '<p:wipe dir="r"/>'
          : v.type === "comparison" || v.type === "process"
            ? '<p:push dir="l"/>'
            : v.type === "image"
              ? '<p:cover dir="r"/>'
              : "<p:fade/>";
    const transition =
      '<p:transition spd="' +
      (v.motion === "restrained" ? "fast" : "med") +
      '">' +
      effect +
      "</p:transition>";
    zip.file(
      path,
      xml.replace(/(<\/p:clrMapOvr>|<p:clrMapOvr\s*\/>)/, "$1" + transition),
    );
  }
  await validatePackage(zip, project.slides, rendered, project.settings.imagesOff);
  const file = await zip.generateAsync({
    compression: "DEFLATE",
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
