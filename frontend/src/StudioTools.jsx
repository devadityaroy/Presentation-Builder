import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Keyboard,
  Search,
  Star,
} from "lucide-react";
import { Dialog } from "./Library";
import {
  auditDeckLocal,
  buildBrief,
  countMatches,
  estimateLabel,
  formatClock,
} from "./features";

export function FindReplace({ p, close, replace, focusSlide }) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const matches = useMemo(
    () => countMatches(p.slides, query, matchCase),
    [p.slides, query, matchCase],
  );
  const replaceable = matches.total - matches.locked;
  const apply = () => {
    replace(query, replacement, { matchCase });
    close();
  };
  return (
    <Dialog close={close}>
      <h2>Find &amp; replace</h2>
      <p>
        Search headlines, messages, bullets and speaker notes across all
        slides. Locked slides are never changed.
      </p>
      <label className="tools-field">
        Find
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && replaceable) apply();
          }}
          placeholder="Text to find…"
        />
      </label>
      <label className="tools-field">
        Replace with
        <input
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && replaceable) apply();
          }}
          placeholder="New text (leave empty to remove)"
        />
      </label>
      <label className="tools-check">
        <input
          type="checkbox"
          checked={matchCase}
          onChange={(e) => setMatchCase(e.target.checked)}
        />
        Match case
      </label>
      <div className="find-summary" role="status">
        {!query.trim() ? (
          <span>Type a word or phrase to begin.</span>
        ) : matches.total ? (
          <>
            <b>
              {matches.total} {matches.total === 1 ? "match" : "matches"} on{" "}
              {matches.slides} {matches.slides === 1 ? "slide" : "slides"}
            </b>
            {matches.locked > 0 && (
              <small>
                {matches.locked} inside locked slides will be skipped
              </small>
            )}
            {matches.perSlide.some(Boolean) && (
              <div className="find-slide-list">
                {matches.perSlide.map((n, idx) =>
                  n ? (
                    <button
                      key={idx}
                      type="button"
                      className="soft"
                      onClick={() => {
                        close();
                        focusSlide(idx);
                      }}
                    >
                      Slide {idx + 1} · {n}
                    </button>
                  ) : null,
                )}
              </div>
            )}
          </>
        ) : (
          <span>No matches found.</span>
        )}
      </div>
      <div className="row">
        <button type="button" className="soft" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={!query.trim() || !replaceable}
          onClick={apply}
        >
          Replace {replaceable || ""}{" "}
          {replaceable === 1 ? "match" : "matches"}
        </button>
      </div>
    </Dialog>
  );
}

const SHORTCUTS = {
  workspace: [
    ["⌘ / Ctrl + K", "Quick actions palette"],
    ["⌘ / Ctrl + F", "Find & replace across the deck"],
    ["Alt + ← / →", "Previous or next slide"],
    ["⌘ / Ctrl + D", "Duplicate the current slide"],
    ["Enter", "Add the typed Ask request"],
    ["?", "Open this shortcut guide"],
    ["Esc", "Close the top dialog or palette"],
  ],
  present: [
    ["← / → / Space", "Previous or next slide"],
    ["Home / End", "Jump to first or last slide"],
    ["N", "Show or hide speaker notes"],
    ["P", "Open Presenter view with next-slide preview"],
    ["R", "Open the rehearsal timing report"],
    ["B", "Blackout or resume the screen"],
    ["G", "Toggle slide overview"],
    ["L", "Toggle laser pointer"],
    ["T", "Start or reset the countdown timer"],
    ["?", "Open this shortcut guide"],
    ["Esc", "Exit full screen or presentation"],
  ],
};

export function ShortcutsDialog({ close, where = "workspace" }) {
  const groups =
    where === "present"
      ? [["Presenting", SHORTCUTS.present]]
      : [
          ["Workspace", SHORTCUTS.workspace],
          ["Presenting", SHORTCUTS.present],
        ];
  return (
    <Dialog wide close={close}>
      <h2>
        <Keyboard /> Keyboard shortcuts
      </h2>
      <p>Move faster through editing and live delivery.</p>
      <div className="shortcut-grid">
        {groups.map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            {rows.map(([keys, action]) => (
              <div className="shortcut-row" key={keys + action}>
                <kbd>{keys}</kbd>
                <span>{action}</span>
              </div>
            ))}
          </section>
        ))}
      </div>
      <button className="primary" onClick={close}>
        Got it
      </button>
    </Dialog>
  );
}

export function BriefDialog({ p, close }) {
  const brief = useMemo(() => buildBrief(p), [p]);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(brief.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  async function download() {
    const { downloadBlob } = await import("./render");
    downloadBlob(
      new Blob([brief.markdown], { type: "text/markdown" }),
      "AutoDeck-brief.md",
    );
  }
  return (
    <Dialog wide close={close}>
      <h2>
        <FileText /> Executive brief
      </h2>
      <p>
        A ready-to-send summary generated from this deck’s current story,
        takeaways and speaker notes.
      </p>
      <div className="stat-strip">
        <span>
          <b>{brief.stats.slides}</b> slides
        </span>
        <span>
          <b>{formatClock(brief.stats.seconds)}</b> speaking time
        </span>
        <span>
          <b>
            {brief.stats.reviewed}/{brief.stats.slides}
          </b>{" "}
          reviewed
        </span>
        <span>
          <b>{brief.stats.words.toLocaleString()}</b> words
        </span>
        <span>
          <b>{brief.stats.charts}</b> charts · <b>{brief.stats.tables}</b>{" "}
          tables
        </span>
      </div>
      {brief.takeaways.length > 0 && (
        <div className="brief-takeaways">
          <h3>Key takeaways</h3>
          {brief.takeaways.map((t, i) => (
            <p key={i}>
              <CheckCircle2 /> {t}
            </p>
          ))}
        </div>
      )}
      <pre className="brief-preview" aria-label="Executive brief preview">
        {brief.markdown}
      </pre>
      <div className="row">
        <button className="soft" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy Markdown"}
        </button>
        <button className="soft" onClick={download}>
          <Download /> Download .md
        </button>
        <button className="primary" onClick={close}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

export function AuditDialog({ p, close, jump }) {
  const audit = useMemo(() => auditDeckLocal(p.slides), [p.slides]);
  const score = audit.score;
  const levelLabel = { error: "Fix", warning: "Check", tip: "Tip", info: "Note" };
  const iconFor = (level) =>
    level === "error" || level === "warning" ? (
      <AlertTriangle />
    ) : level === "tip" ? (
      <Clock />
    ) : (
      <Star />
    );
  return (
    <Dialog wide close={close}>
      <h2>
        <CheckCircle2 /> Instant deck audit
      </h2>
      <p>
        A local-first check of every slide for missing copy, repeated
        headlines, overlong text, incomplete visuals and missing notes. It runs
        instantly and never sends your deck anywhere.
      </p>
      <div className="audit-head">
        <div
          className={
            "audit-score " +
            (score >= 90 ? "good" : score >= 70 ? "warn" : "bad")
          }
        >
          <b>{score}</b>
          <small>/ 100</small>
        </div>
        <div className="audit-stats">
          <b>
            {audit.passed
              ? audit.reviewed < audit.checked
                ? "Content checks passed"
                : "Ready to present"
              : audit.issues.length
                ? audit.issues.length + " checks to look at"
                : "Nothing to fix"}
          </b>
          <span>
            {audit.checked} slides · {audit.reviewed} reviewed · {audit.locked}{" "}
            locked · {estimateLabel(audit.seconds)} talking time
          </span>
          <div className="row">
            {audit.counts.error > 0 && (
              <small className="pill error">{audit.counts.error} fix</small>
            )}
            {audit.counts.warning > 0 && (
              <small className="pill warning">
                {audit.counts.warning} check
              </small>
            )}
            {audit.counts.tip > 0 && (
              <small className="pill tip">{audit.counts.tip} tips</small>
            )}
            {audit.counts.error + audit.counts.warning + audit.counts.tip === 0 && (
              <small className="pill good">All clear</small>
            )}
          </div>
        </div>
      </div>
      <div className="audit-list">
        {audit.issues.length === 0 && (
          <div className="empty-note">
            Every slide has a headline, key message and speaker notes. Keep
            going!
          </div>
        )}
        {audit.issues.map((issue, idx) => (
          <button
            key={idx}
            type="button"
            className={"audit-row " + issue.level}
            onClick={() => {
              jump(
                Math.max(
                  0,
                  Math.min(p.slides.length - 1, issue.slide),
                ),
              );
              close();
            }}
            title={"Go to slide " + (issue.slide + 1)}
          >
            <span className="audit-slide">{issue.slide + 1}</span>
            {iconFor(issue.level)}
            <span className="grow">{issue.text}</span>
            <small>{levelLabel[issue.level] || issue.level}</small>
          </button>
        ))}
      </div>
      <div className="row">
        <small className="grow">
          Click any item to jump straight to that slide.
        </small>
        <button className="primary" onClick={close}>
          Close
        </button>
      </div>
    </Dialog>
  );
}

export function FindIcon(props) {
  return <Search {...props} />;
}
