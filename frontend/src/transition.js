// Carry the visual between real measured slide bounds. A transient copy lets
// the outgoing chart travel while React swaps the live slide synchronously.
const target = ".ed-body > [data-visual],.ed-lead > strong,.ed-body > .imprint";
const ease = "cubic-bezier(.22,.76,.18,1)";
export function carry(frame, jump, direction, slow = false) {
  const outgoing = frame.querySelector(".editorial");
  if (!outgoing || !outgoing.animate) {
    jump();
    return;
  }
  const bounds = outgoing.getBoundingClientRect();
  const old = outgoing.cloneNode(true);
  const src = old.querySelector(target) || old.querySelector(".ed-lead");
  old.classList.remove("ed-live");
  old.setAttribute("aria-hidden", "true");
  Object.assign(old.style, {
    position: "fixed",
    zIndex: 95,
    pointerEvents: "none",
    left: bounds.left + "px",
    top: bounds.top + "px",
    width: bounds.width + "px",
    height: bounds.height + "px",
  });
  document.body.appendChild(old);
  const from = src.getBoundingClientRect();
  jump();
  const incoming = frame.querySelector(".editorial");
  if (!incoming) {
    old.remove();
    return;
  }
  const dest =
    incoming.querySelector(target) || incoming.querySelector(".ed-lead");
  const to = dest.getBoundingClientRect();
  const dx = to.x + to.width / 2 - from.x - from.width / 2,
    dy = to.y + to.height / 2 - from.y - from.height / 2;
  const duration = slow ? 420 : 870;
  const running = [];
  const play = (el, frames, len = 1, start = 0) => {
    const a = el.animate(frames, {
      duration: duration * len,
      delay: duration * start,
      fill: "both",
      easing: ease,
    });
    running.push(a);
    return a;
  };
  // Do not interpolate unrelated numerical values. Carry the graph as a
  // complete object and reveal the new labels and values together.
  const graphic = src.matches(target) || dest.matches(target);
  const x = graphic ? dx : direction * bounds.width * -0.14;
  const y = graphic ? dy : 0;
  const size = Math.max(
    0.65,
    Math.min(1.5, to.width / Math.max(1, from.width)),
  );
  if (graphic) {
    play(
      src,
      [
        { transform: "none", opacity: 1 },
        {
          transform:
            "translate(" + x * 0.42 + "px," + y * 0.42 + "px) scale(1.17)",
          opacity: 0.96,
          offset: 0.49,
        },
        {
          transform: "translate(" + x + "px," + y + "px) scale(" + size + ")",
          opacity: 0,
        },
      ],
      0.77,
    );
    play(
      dest,
      [
        {
          opacity: 0,
          transform:
            "translate(" + -x * 0.6 + "px," + -y * 0.6 + "px) scale(.78)",
        },
        { opacity: 1, transform: "translate(0,0) scale(1.035)", offset: 0.75 },
        { opacity: 1, transform: "none" },
      ],
      0.64,
      0.36,
    );
    if (src.tagName === "STRONG")
      for (const part of old.querySelectorAll(".ed-lead > :not(strong)"))
        play(part, [{ opacity: 1 }, { opacity: 0 }], 0.29);
    if (dest.tagName === "STRONG")
      for (const part of incoming.querySelectorAll(".ed-lead > :not(strong)"))
        play(part, [{ opacity: 0 }, { opacity: 1 }], 0.4, 0.49);
    for (const label of src.querySelectorAll(
      ".ed-axis,.ed-bar>span,.ed-bar>b,.ed-flow text",
    ))
      play(label, [{ opacity: 1 }, { opacity: 0 }], 0.2);
    if (!src.closest(".ed-lead"))
      play(
        old.querySelector(".ed-lead"),
        [
          { opacity: 1 },
          { opacity: 0, transform: "translateX(" + -direction * 38 + "px)" },
        ],
        0.4,
      );
  }
  // Fade out all non-traveling elements of the outgoing slide quickly so slides never overlap.
  for (const el of old.querySelectorAll(".ed-top, .ed-foot, .ed-body > *")) {
    if (el !== src && !el.contains(src))
      play(el, [{ opacity: 1 }, { opacity: 0 }], 0.26);
  }
  play(
    old,
    [
      { backgroundColor: getComputedStyle(old).backgroundColor, opacity: 1 },
      { backgroundColor: "transparent", opacity: 0 },
    ],
    0.62,
  );
  if (!graphic)
    play(
      old,
      [{ opacity: 1 }, { opacity: 0, transform: "translateX(" + x + "px)" }],
      0.42,
    );
  const copy = incoming.querySelector(".ed-lead");
  if (!graphic || !copy.contains(dest))
    play(
      copy,
      [
        { opacity: 0, transform: "translateY(25px)" },
        { opacity: 1, transform: "none" },
      ],
      0.56,
      0.34,
    );
  for (const a of incoming.getAnimations({ subtree: true })) {
    if (a.animationName && a.effect?.target.closest("[data-visual]")) {
      const timing = a.effect.getTiming();
      a.effect.updateTiming({ delay: timing.delay + duration * 0.32 });
    }
  }
  const cleanup = () => {
    old.remove();
    running.forEach((a) => a.cancel());
  };
  Promise.allSettled(running.map((a) => a.finished)).then(cleanup);
  return cleanup;
}
