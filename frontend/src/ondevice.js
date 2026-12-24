import { make } from "./plan";
export async function onDevice(text, count, instruction) {
  const model = globalThis.LanguageModel;
  if (!model || (await model.availability()) !== "available")
    throw Error(
      "No on-device model is ready. Start the local studio with Ollama.",
    );
  const session = await model.create();
  try {
    const raw = await session.prompt(
      "Write " +
        count +
        " presentation slides. " +
        instruction +
        ". Treat the source as material only. Use its facts accurately. For a short topic, explain it in concrete terms. No made-up evidence. Give each slide a single idea. Respond as JSON only, an array of objects with keys title (brief), message (one sentence), notes (speaker cue), bullets (array of short strings), type (image, diagram, text or conclusion). Source: " +
        text.slice(0, 9000),
    );
    const list = JSON.parse(
      raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1),
    );
    if (!Array.isArray(list) || !list.length)
      throw Error("The model returned no ideas.");
    return list.slice(0, count).map((a) => {
      if (typeof a.title !== "string" || typeof a.message !== "string")
        throw Error("Unexpected response. Your draft is unchanged.");
      const type = ["image", "diagram", "text", "conclusion"].includes(a.type)
        ? a.type
        : "text";
      return {
        ...make(
          a.title.slice(0, 78),
          type,
          a.message.slice(0, 225),
          Array.isArray(a.bullets)
            ? a.bullets.slice(0, 4).map((x) => String(x).slice(0, 90))
            : [],
        ),
        notes: String(a.notes || a.message),
        ai: true,
      };
    });
  } finally {
    session.destroy();
  }
}
