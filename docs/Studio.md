# Using Studio

## Choose a mode

| Mode | What happens |
| --- | --- |
| Auto with a spreadsheet | The local Python service reads the collection and computes the figures directly. No model is contacted, including during review and regeneration. |
| Auto with other sources | The local model analyzes evidence in batches and plans a narrative. If local planning is unavailable or fails model validation, the storyboard explains why it used source analysis. |
| Source analysis · No AI | Computes table summaries, ranks original sentences and retains source images for manual review. It cannot interpret a scan, infer unstated relationships or follow arbitrary creative instructions. |
| Local AI · Ollama | Requests structured model planning, including for tables. The model can be slow or return invalid content. Source analysis is the fallback for local inference errors during initial planning. |
| Source analysis + NVIDIA or Gemini | Locally calculates the evidence and sends summaries, draft text and objectives to the selected provider for editing. A provider failure leaves the original wording available. |
| Classic data report | Retains the existing account-based report, data refresh and PowerPoint master workflow. |

## Inspect before building

Studio indexes the brief, text, Markdown, PDFs, Word documents, spreadsheets, PowerPoint decks and templates, and JPEG, PNG or WebP images. The source index links extracted information to its file and location. Text is divided into passages. The model uses validated plans and linked facts. Model-free analysis derives claims and charts from the indexed values. A claim can represent many rows. The record count excludes recognized headers, blank rows, detected totals and ledger summary cells.

For general data, compare the labels and units before interpreting grouped medians, ranges and frequencies. Missing or nonnumeric entries in numeric columns are excluded from the calculation. Mixed units trigger review. For a single recognized ledger, the app calculates credits less debits in hundredths, compares running balances in sheet order, checks available summary totals and can plot monthly flows, debit categories and payment channels. Unrecognized layouts use general table analysis. Date plots require readable dates. The monthly comparison supports two to twelve observed months.

Use **Slides** for an exact target including the cover. Enter instructions such as `Slide 4: cross-border purchases` in the objective or brief. On the storyboard or in the editor, **Arrange & resize** can shorten or expand the deck without calling a model. Pin important slides, swap a topic with an unused one and choose **Apply plan**. Unused slides remain available. If a source offers too few topics for the target, the app reports the available count.

Read the storyboard and source warnings before building. Change the order, layout or wording there. The analysis focus changes what the deterministic planner emphasizes. Use the editor to change the visual direction or motion, inspect notes, and restore a slide or regenerate the deck. Regeneration can replace edits. A manual change to a calculated claim triggers review, even when the new wording is accurate.

## Review and present

Studio renders each slide at 1440 × 810 and waits for its fonts and images. It checks the grid, text size, fit, collisions, contrast, label integrity, missing assets, repeated compositions, evidence coverage and changes to chart data. It can adjust fit and try another composition. The AI path can also request a local screenshot critique and a revision. Unresolved checks leave a draft warning. Visual checks cannot establish complete coverage or factual correctness. Review financial figures and model-generated interpretations yourself.

Use Present, the arrow keys, Replay and Escape. The player respects reduced motion. Browser motion is available in the live player. Editable PowerPoint rebuilds text, charts and notes in a simplified layout. Visual PowerPoint preserves the rendered design as slide images with notes. PDF and PNG are static. Studio HTML includes keyboard navigation and animated slide elements. PowerPoint uses standard transitions, with the full chart movement available in the live and offline HTML players.

## Limits and privacy

Each upload must be nonempty and at most 20 MiB. Office archives with macros or more than 100 MB of expanded data are rejected. XLSX worksheets have guards for 500,000 populated cells and very sparse ranges. Input images above 50 megapixels are rejected. Recalculate and save formula workbooks before upload. Missing cached results generate warnings. Unusual table structures and unsupported embedded objects may require manual review. Large projects and version history use browser storage and memory.

Guest decks and their evidence stay in the current browser profile. Local accounts store projects under the configured server data directory. Local AI uses Ollama on loopback. Optional cloud planning sends objectives, draft text and aggregate field summaries to NVIDIA or Gemini. Per-slide cloud rewrites send the selected text, notes, request and linked claims. Review the material before enabling either option. Explicit URL imports contact the requested site. A shared snapshot can expose visible values and images to anyone with the link. Inspect it before sharing. A localhost link only resolves on the same computer.

## Adaptive design and template previews

The creation screen displays an original ribbon drawn with WebGL. The geometry responds to pointer movement, pauses at rest, and respects reduced motion. A static render is included for browsers without WebGL.

Studio composes the initial design from the storyboard. A per-browser counter varies the composition on subsequent builds of the same storyboard. The saved project retains the direction. There is no random template selection. Different decks may share a layout when their content has similar structure.

Use **Design** on a selected slide or **Templates** in the editor to see your work in different styles. The gallery includes the adaptive direction, 42 built-in choices and any custom brand themes you saved in this browser. The preview arrows move between real slides. Apply changes to the full deck or cancel. Rechecking can adjust text fit. The Templates section on the home screen opens saved presentations for restyling.

Use the request box under the slide for precise edits. Common commands are listed in the README and under **Examples**. Quick edits work offline. Free-form rewrites use the selected local or cloud model and can change wording. Check the proposed copy, click **Apply change** and use **Review** to verify the result. The chart series and its evidence remain linked when editing the wording.

The guided presenter measures the positions of the old and new graphics. The outgoing graph expands and travels toward the next visual as its labels disappear. New labels and values enter together. The effect does not interpolate quantities from unrelated metrics. **Motion** controls playback and **Replay** repeats the entrance.
