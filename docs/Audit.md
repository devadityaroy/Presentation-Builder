# Studio implementation audit

| Baseline problem | Change | Remaining check |
| --- | --- | --- |
| Document intake capped pages and text. Spreadsheet reporting had a separate account workflow. | The Studio ingestion service builds a common index of passages, table rows, assets and source locations before planning. | Inspect unreadable images, unusual tables and uncached formulas. |
| Topic rules and early slide creation could miss context. Passing spreadsheets through a small language model made record coverage and arithmetic unreliable. | Auto runs direct table analysis whenever a spreadsheet is present. Document AI uses structured batches, linked facts and a global narrative before the storyboard. | Source analysis extracts original prose. Model interpretation still needs human review. |
| Summary cells could be mistaken for data records. | A transaction ledger can reconcile debit and credit rows, independent totals and recorded balances. | Check the account scope, row order, units and any flagged discrepancies. |
| Repeated generic compositions and uniform motion weakened the story. | The editorial renderer uses source images, statistics, comparisons, diagrams, data plots and a browser presenter with composition-specific motion. | Exported slide images are static. Native Office layout differs from the browser. |
| Initial rendering had no final measurement gate. | The browser measures real slides, tries fit and layout repairs, and checks content against source data. AI mode adds local critique. The editor marks unresolved checks for review. | Browser geometry does not guarantee identical display in desktop PowerPoint. |
| Hosted planning required a key and introduced quota and privacy concerns. | File-based source analysis works without AI. Local inference uses loopback Ollama. The optional cloud modes contact NVIDIA or Gemini with summarized material. | First launch and optional model installation download dependencies. |

The original editor, accounts, history, template import and classic report remain available. Historical source in studio.bundle predates the Studio changes.
