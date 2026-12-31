// Process explicit edits offline. Unknown requests fail visibly and atomically.
const colors = {
  blue: "#2455cf",
  teal: "#00776d",
  red: "#bd2c31",
  green: "#147448",
  orange: "#c44b16",
  purple: "#6637ca",
  navy: "#11203c",
  black: "#101117",
  white: "#ffffff",
  dark: "#101525",
  light: "#fafafd",
  pink: "#c52971",
  yellow: "#f0c03a",
};
const textFields = {
  title: "title",
  headline: "title",
  subtitle: "message",
  message: "message",
  "key message": "message",
  "speaker notes": "notes",
  notes: "notes",
  bullet: "bullets",
  "bullet point": "bullets",
};
function unquote(s) {
  return s.trim().replace(/^["“](.*)["”]$/s, "$1");
}
function apply(v, raw) {
  const s = raw
    .trim()
    .replace(/^(?:please\s+|can you\s+|could you\s+)+/i, "")
    .replace(/[.?!]$/, "");
  let m = raw
    .trim()
    .match(
      /^(?:(?:please |can you |could you ))?(?:(?:set|update|change|rewrite|rename|make|add|replace|edit)\s+)?(?:the |this |a )?(?:slide )?(key message|speaker notes|headline|title|subtitle|message|notes|bullet point|bullet)\s*(?:to |as |with |:|=)\s*(.+)$/i,
    );
  if (m) {
    const k = textFields[m[1].toLowerCase()],
      value = unquote(m[2]);
    if (!value) throw Error("Enter replacement text.");
    if (k === "bullets") v.bullets = [...v.bullets, value];
    else v[k] = value;
    return;
  }
  m = s.match(/^replace\s+[“"](.+?)["”]\s+with\s+[“"](.+?)["”]$/i);
  if (m) {
    const fields = [v.title, v.message, ...v.bullets];
    if (!fields.some((x) => x.includes(m[1])))
      throw Error("That text is not on this slide.");
    const replace = (x) => x.split(m[1]).join(m[2]);
    v.title = replace(v.title);
    v.message = replace(v.message);
    v.bullets = v.bullets.map(replace);
    return;
  }
  const q = s.toLowerCase();
  if (
    /^(?:make (?:it|the (?:message|text)|this slide) (?:shorter|more concise)|(?:shorten|condense|summarize)(?: (?:it|this|the (?:message|text)|this slide))?)$/.test(
      q,
    )
  ) {
    const first = v.message.split(/(?<=[.!?])\s+|\s+[·—]\s+/)[0];
    if (first === v.message)
      throw Error(
        "There is only one sentence. Specify the new message or use Local AI.",
      );
    v.message = first;
    return;
  }
  if (
    /^(?:delete|remove|clear|hide) (?:the |all )?(?:bullet points|bullets|supporting points|notes|speaker notes)$/.test(
      q,
    )
  ) {
    if (q.endsWith("notes")) v.notes = "";
    else {
      v.bullets = [];
      if (
        ["comparison", "timeline", "process", "relationships"].includes(v.type)
      )
        v.type = "essay";
    }
    return;
  }
  if (!v.editorial)
    throw Error(
      "Use a title, message, bullet or notes command on this classic slide.",
    );
  if (
    /^(?:turn (?:off|on)|remove|disable|enable|use|add|no|stop) (?:the )?(?:motion|animations?|animated effects)$/.test(
      q,
    )
  ) {
    v.motion = /on |enable|use|add/.test(q) ? "guided" : "none";
    return;
  }
  m = q.match(
    /^(?:make |increase |decrease |enlarge |shrink )?(?:the )?(?:slide )?(title|headline|text|body|message|font)(?: font)?(?: size)?(?: (?:a bit |much )?(larger|bigger|smaller))?$/,
  );
  if (m && (m[2] || /^(increase|decrease|enlarge|shrink)/.test(q))) {
    const k = /title|headline/.test(m[1]) ? "titleScale" : "bodyScale";
    v[k] = Math.min(
      1.42,
      Math.max(
        0.8,
        (v[k] || 1) * (/smaller|decrease|shrink/.test(q) ? 0.89 : 1.12),
      ),
    );
    return;
  }
  if (
    /^(?:move |put |place |align )?(?:the )?(?:chart|graph|plot) (?:on |to )?(?:the )?(left|right)(?: side)?$/.test(
      q,
    )
  ) {
    if (!v.chart)
      throw Error(
        "This slide has no linked chart. Select a source chart under Edit first.",
      );
    v.type = "chart";
    v.side = q.includes("left") ? "left" : "right";
    return;
  }
  if (
    /^(?:center|centre|left|right)(?: align)? (?:the )?(?:title|text|headline|copy|slide)$/.test(
      q,
    ) ||
    /^align (?:the )?(?:text|title|headline) (?:to the )?(left|center|right)$/.test(
      q,
    )
  ) {
    v.align = q.includes("left")
      ? "left"
      : q.includes("right")
        ? "right"
        : "center";
    return;
  }
  m = q.match(
    /^(?:(?:use|switch to|change (?:this|it|the chart|the graph|the plot) to|make (?:this|it)|show (?:this|it) as|turn (?:this|it) into) )?(?:a |an )?(horizontal bar|vertical bar|bar|dot|column|flow|line|pie|donut|doughnut|comparison|timeline|process|essay|statement|relationships)(?: chart| graph| plot| layout| slide| diagram)?$/,
  );
  if (m) {
    const plot = {
      bar: "bar",
      "horizontal bar": "bar",
      "vertical bar": "flow",
      column: "flow",
      flow: "flow",
      line: "line",
      pie: "pie",
      donut: "donut",
      doughnut: "donut",
      dot: "dot",
    }[m[1]];
    if (plot) {
      if (!v.chart)
        throw Error(
          "This slide has no linked chart. Select a source chart under Edit first.",
        );
      if (plot === "flow" && v.chart.points.some((p) => p.label.length > 9))
        throw Error(
          "These labels need more space. Try a bar chart or a dot plot.",
        );
      Object.assign(v, { type: "chart", plot, plotOverride: true });
      if (v.side === "wide") delete v.side;
    } else {
      if (m[1] === "comparison" && v.bullets.length !== 2)
        throw Error("A comparison needs exactly two supporting points.");
      if (
        ["timeline", "process", "relationships"].includes(m[1]) &&
        v.bullets.length < 2
      )
        throw Error("Add at least two supporting points first.");
      v.type = m[1];
    }
    return;
  }
  m = q.match(
    /^(?:(?:set|make|change|use|give) )?(?:the |a |this )?(?:(slide|background|accent|chart|bars|graph) )?(?:to )?(?:a )?(#[\da-f]{6}|[a-z]+)(?: (background|accent|bars|theme|mode))?$/,
  );
  if (m && (Object.hasOwn(colors, m[2]) || m[2].startsWith("#"))) {
    const color = colors[m[2]] || m[2];
    v[/accent|chart|bars|graph/.test(m[1] || m[3] || "") ? "accent" : "paper"] =
      color;
    return;
  }
  throw Error(
    "I could not apply “" +
      s +
      "”. Try an example below or choose Local AI to rewrite the wording.",
  );
}
export function requestChanges(slide, input) {
  const v = structuredClone(slide);
  for (const line of input.split(/\n+/).filter((s) => s.trim())) {
    if (
      /(?:title|headline|message|subtitle|notes|bullet)\s*(?:to |as |:|=)/i.test(
        line,
      ) ||
      /^replace /i.test(line)
    )
      apply(v, line);
    else
      for (const part of line.split(
        /\s+and\s+|,\s+(?=(?:make|use|move|set|put|change) )/i,
      ))
        apply(v, part);
  }
  return v;
}

// Keep a title-only rewrite from silently changing the body, notes or points.
export function scopedCopy(slide, changes, prompt) {
  const parts = prompt.split(
    /\b(?:leave|keep|without changing|do not change|don't change)\b/i,
  );
  const fields = {
    title: /\b(?:headline|title)\b/i,
    message: /\b(?:message|body|subtitle)\b/i,
    notes: /\bnotes?\b/i,
    bullets: /\b(?:bullets?|points?)\b/i,
  };
  const specific = Object.keys(fields).filter((k) => fields[k].test(parts[0]));
  const result = { ...slide };
  for (const key of Object.keys(fields)) {
    if (specific.length && !specific.includes(key)) continue;
    if (fields[key].test(parts.slice(1).join(" "))) continue;
    result[key] = changes[key];
  }
  return result;
}
