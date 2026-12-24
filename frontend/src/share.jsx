import React, { useState } from "react";
import { Dialog } from "./Library";
import { linkFor } from "./share.js";
export function Share({ p, show }) {
  const [copied, set] = useState(false);
  let url, problem;
  try {
    url = linkFor(p);
  } catch (e) {
    problem = e.message;
  }
  return (
    <Dialog close={() => show("")}>
      <h2>Share a snapshot</h2>
      <p>
        The link contains slide text and linked chart values, including
        underlying KPI values. Displayed images, source labels and the
        underlying values of plotted lines are included. Notes and unused
        columns are excluded. Imported masters use a simplified design.
      </p>
      <p>
        Anyone with the link and access to this site can read the snapshot. It
        cannot be revoked. For a local app, use HTML to send a copy to another
        computer.
      </p>
      {problem ? (
        <p>{problem}</p>
      ) : (
        <>
          <input
            aria-label="View link"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="primary"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              set(true);
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <a target="_blank" rel="noopener noreferrer" href={url}>
            　Open preview ↗
          </a>
        </>
      )}
    </Dialog>
  );
}
