import React, { useEffect, useRef, useState } from "react";
import { studio } from "./studioApi";

export function GeneratePicture({ apply, preferred }) {
  const [provider, select] = useState(preferred || "nvidia");
  const [subject, describe] = useState("");
  const [image, preview] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const controller = useRef();
  useEffect(() => () => controller.current?.abort(), []);
  async function generate() {
    fail("");
    wait(true);
    const c = (controller.current = new AbortController());
    try {
      const data = await studio(
        "illustration",
        { provider, subject },
        null,
        c.signal,
      );
      preview(data.image);
    } catch (e) {
      if (e.name !== "AbortError") fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="generate-art">
      <summary>Generate a picture</summary>
      <select
        aria-label="Image provider"
        value={provider}
        onChange={(e) => select(e.target.value)}
        disabled={busy}
      >
        <option value="nvidia">NVIDIA</option>
        <option value="gemini">Gemini</option>
      </select>
      <textarea
        aria-label="Picture subject"
        placeholder="Describe the picture…"
        maxLength={500}
        value={subject}
        disabled={busy}
        onChange={(e) => describe(e.target.value)}
      />
      <small>
        Only this description and photo styling go to {provider.toUpperCase()}.
        Fees may apply.
      </small>
      <button
        className="soft"
        onClick={generate}
        disabled={busy || subject.trim().length < 3}
      >
        {busy ? "Generating…" : "Generate preview"}
      </button>
      {busy && (
        <button onClick={() => controller.current.abort()}>Cancel</button>
      )}
      {error && <p role="alert">{error} Your slide is unchanged.</p>}
      {image && (
        <>
          <img style={{ width: "100%" }} src={image} alt="Generated preview" />
          <button
            disabled={busy}
            onClick={() => {
              apply(image);
              preview("");
            }}
          >
            Use picture on this slide
          </button>
        </>
      )}
    </details>
  );
}
