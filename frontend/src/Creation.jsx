import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Paperclip,
  Link2,
  X,
  FileText,
  Check,
  Monitor,
  RefreshCw,
} from "lucide-react";
import { artworkMode } from "./design";
import { studio } from "./studioApi";
import { Sculpture } from "./Sculpture";
import { Mark } from "./Library";
import "./creation.css";
export function Progress({ step, cancel }) {
  const steps = [
    "Index sources",
    "Read visuals",
    "Understand sources",
    "Cross-reference",
    "Plan narrative",
    "Storyboard",
    "Art direction",
    "Render & measure",
    "Local visual critique",
    "Revise & recheck",
  ];
  const current = steps.indexOf(
    step.stage === "Verify sources" ? "Local visual critique" : step.stage,
  );
  return (
    <div className="progress-view" role="status">
      <section>
        <Mark />
        <div className="row">
          <small>LOCAL STUDIO</small>
          <span className="grow" />
        </div>
        <div className="phase-track">
          {steps.map((s, i) => (
            <i key={s} className={i <= current ? "lit" : ""} />
          ))}
        </div>
        <h1>{step.stage}</h1>
        <p>{step.detail}</p>
        <button onClick={cancel}>Cancel</button>
      </section>
    </div>
  );
}
export function Creation({
  text,
  type,
  files,
  add,
  attach,
  style,
  choose,
  box,
  input,
  show,
  start,
  move,
  report,
  engine,
  setEngine,
  images,
  setImages,
  direction,
  slideCount,
  setSlideCount,
  setDirection,
}) {
  const [info, update] = useState(null),
    [drag, hover] = useState(false);
  async function check() {
    update(null);
    try {
      update(await studio("status"));
    } catch {
      update({ error: "Start the local AutoDeck API to connect." });
    }
  }
  const sheet = files.some((f) => /\.(xlsx?|csv)$/i.test(f.name));
  const analysis =
    engine === "analysis" || (sheet && ["auto", "ai"].includes(engine));
  const cloudArt = artworkMode(engine, images);
  useEffect(() => {
    if (["ai", "gemini", "nvidia"].includes(engine)) check();
  }, [engine]);
  return (
    <main className="create-grid">
      <div className="intro">
        <h1>
          What’s your <em>story?</em>
        </h1>
      </div>
      <Sculpture />
      <div className="composer-wrap">
        <div
          className={"brief-box" + (drag ? " dragging" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            hover(true);
          }}
          onDragLeave={() => hover(false)}
          onDrop={(e) => {
            e.preventDefault();
            hover(false);
            add(e.dataTransfer.files);
          }}
        >
          <textarea
            aria-label="Presentation brief"
            ref={box}
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") start();
            }}
            placeholder={
              sheet
                ? "Describe your goal. Attach notes as a file to include them as evidence."
                : "Paste your brief or drop your files here…"
            }
          />
          <div className="attachments">
            {files.map((f, i) => (
              <button
                key={i}
                className="soft"
                onClick={() => attach(files.filter((_, j) => j !== i))}
              >
                <FileText />
                {f.name}
                <X />
              </button>
            ))}
          </div>
          <input
            hidden
            type="file"
            ref={input}
            multiple
            accept={
              report
                ? ".csv,.xlsx,.xls,.pptx,.potx"
                : ".pdf,.docx,.csv,.xlsx,.xls,.pptx,.potx,.txt,.md,.jpeg,.jpg,.png,.webp"
            }
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="row import-row">
            <button onClick={() => input.current.click()}>
              <Paperclip />
              Attach files
            </button>
            <button aria-label="Use a URL" onClick={() => show("url")}>
              <Link2 />
              URL
            </button>
            {style && (
              <button onClick={() => choose(null)} title="Use automatic design">
                {style.name} <X />
              </button>
            )}
            <span className="grow" />
            {!report && (
              <select
                className="art-select"
                aria-label="Presentation artwork"
                value={images}
                onChange={(e) => setImages(e.target.value)}
              >
                <option value="auto">
                  {engine === "nvidia"
                    ? "Images · NVIDIA"
                    : "Auto · Bundled artwork"}
                </option>
                <option value="nvidia">Generate · NVIDIA</option>
                <option value="gemini">Generate · Gemini</option>
                <option value="local">Bundled artwork</option>
                <option value="off">Skip illustrations</option>
              </select>
            )}
          </div>
          {!report && (
            <div className="plan-options">
              <input
                className="direction"
                aria-label="Audience and objective"
                placeholder="Objective or instructions, e.g. Slide 3: financing"
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              />
              <label>
                Slides
                <input
                  aria-label="Slide count"
                  placeholder="Auto"
                  type="number"
                  min="1"
                  max="150"
                  value={slideCount}
                  onChange={(e) => setSlideCount(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className="row actions">
            <select
              aria-label="Generation mode"
              value={engine}
              onChange={(e) => setEngine(e.target.value)}
            >
              <option value="auto">
                {sheet ? "Auto · Spreadsheet analysis" : "Auto · Local studio"}
              </option>
              <option value="analysis">Source analysis · No AI</option>
              <option value="nvidia">Source analysis + NVIDIA</option>
              <option value="gemini">Source analysis + Gemini</option>
              <option value="ai">
                {sheet ? "Local · Spreadsheet analysis" : "Local AI · Ollama"}
              </option>
              <option value="classic">Classic data report</option>
            </select>
            <span className="grow" />
            <button className="primary" onClick={() => start()}>
              {report ? "Create outline" : "Plan presentation"} <ArrowRight />
            </button>
          </div>
        </div>
        <div className="row model-line">
          <Monitor />
          {report ? (
            "Rule-based Excel and template workflow"
          ) : ["nvidia", "gemini"].includes(engine) ? (
            <>
              {engine === "gemini" && !style && "Leadership Meet design. "}
              {"Sends summaries, draft and objective to " +
                (engine === "nvidia" ? "NVIDIA" : "Gemini") +
                ". "}
              {info &&
              ((engine === "gemini" && info.geminiConfigured === false) ||
                (engine === "nvidia" && info.nvidiaConfigured === false))
                ? `Set ${engine.toUpperCase()}_API_KEY in backend/.env and restart the launcher.`
                : engine === "gemini" && info?.geminiConfigured
                  ? `Configured (${info.geminiModel || "gemini-helium"}). Provider quotas and fees may apply.`
                  : "Provider quotas and fees may apply."}
            </>
          ) : analysis ? (
            "Data analysis runs locally."
          ) : engine === "auto" ? (
            "Auto selects a design from your content. You can restyle the finished deck."
          ) : info?.ready ? (
            <>
              <b>{info.model}</b> · Local inference ·{" "}
              {info.context.toLocaleString()} context
            </>
          ) : (
            info?.error || "Checking Ollama…"
          )}
          {!report && ["nvidia", "gemini"].includes(cloudArt) && (
            <span>
              {cloudArt.toUpperCase()} receives up to three preset image
              prompts. Fees may apply.
            </span>
          )}
          {engine === "ai" && !sheet && (
            <button aria-label="Check local model" onClick={check}>
              <RefreshCw />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
