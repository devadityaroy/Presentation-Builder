# AutoDeck Studio

Turn a workbook, document collection or brief into a storyboard. Inspect the evidence, build the slides, and review the rendered deck before presenting or exporting.

## Start on Mac or Windows

1. Extract the complete project into a writable folder. Install Python 3.12 and Node.js with npm. Use Node 22 or newer. On Windows include the Python launcher. On Mac make sure `python3.12` is on your PATH.
2. On Mac open **Start-Mac.command**. On Windows run **Start-Windows.bat**. If the Mac file lost its executable bit during copying, open Terminal in this folder and run `zsh Start-Mac.command`.
3. The first launch downloads Python and JavaScript packages. Keep the terminal open. The app opens at [127.0.0.1:5173](http://127.0.0.1:5173/). Press Ctrl+C in the terminal to stop services started by that launcher.

The Studio runs on your computer. Guest mode needs no account. File analysis, browser presentation, and Studio exports work without a paid API, subscription, Office installation, or AI model. Internet access is needed for initial dependencies, optional model downloads, explicitly selected cloud editing and URL imports.

## Run from a terminal

On this Mac, open Terminal and run both lines.

    cd "$HOME/Documents/Projects/Presentation"
    python3.12 start.py

The Mac shortcut runs the same launcher. If you prefer the shortcut from Terminal, run `zsh Start-Mac.command` inside the project folder. To skip starting Ollama for a spreadsheet session, use `AUTODECK_SKIP_OLLAMA=1 python3.12 start.py` instead of the second line.

On Windows, extract the ZIP, open PowerShell in the extracted folder that contains start.py, then run the following command.

    py -3.12 start.py

If your folder is elsewhere, change into it first. For example, a copy extracted to Documents can be started with these commands.

    Set-Location "$HOME\Documents\AutoDeck Studio"
    py -3.12 start.py

The launcher installs missing dependencies and starts both local servers. Keep the terminal open, use [AutoDeck](http://127.0.0.1:5173/) in your browser, and press **Ctrl+C** in the same terminal to stop the services it launched. You only need one running copy. Avoid switching between localhost and 127.0.0.1 because browser storage is separate.

## Why spreadsheets are fast and how to check the results

In Auto, XLSX, XLS and CSV uploads bypass language-model inference. Python reads the tables, groups rows, computes values and identifies the source rows behind each point. The browser composes the slides and measures them locally. There is no per-row API call, prompt window or model quota. Very wide files, many charts and large embedded images still take more memory and time.

For a recognized transaction ledger, amounts are rounded to two decimal places and summed with decimal arithmetic. Net flow is total credits less total debits. The app checks each recorded balance in row order and compares the results with recognized workbook totals when available. If there is no independent opening balance, it can infer one from the first transaction and recorded balance. That first row then provides a starting point, not independent confirmation.

For general tables the planner sums measures such as units sold, compares rates in percentage points and presents related columns in a single table when the groups match. It uses a median for a general numeric column only when requested. A specialized housing review can still use medians for prices and other distributions. Inspect the chart heading and speaker notes before treating a comparison as a sum. Review the count, **Source index** and **Review** panel. A passing review checks the rendered deck against the imported figures. It cannot detect every incorrect source entry, ambiguous header, misclassified currency, duplicate transaction or stale cached formula. Recalculate formulas in the spreadsheet application before uploading.

## Choose the length and the contents

- Enter a whole number in **Slides**. This overrides any count in your brief. You can also type “Make 15 slides” and leave the box on Auto. The count includes the opening and conclusion. Source analysis defaults to at most 15 slides.
- Give a numbered instruction on its own line, for example `Slide 3: mortgage status` or `Slide 8: sale price`. The planner matches words to available findings and flags unmatched requests. Check the assignment in the storyboard.
- **Arrange & resize** works in both the storyboard and finished Studio deck. Enter the new count, press **Resize**, then **Apply plan**. Pin a slide to retain it when shortening. Use a topic dropdown to swap two slides or replace a slide with an unused finding. The arrows change the order. No AI is called during resizing.
- The planner can use 1–150 slides when the evidence supports them. It restores unused topics. When a new request exceeds the available topics, the storyboard reports the shorter count. Resize will suggest adding sources or choosing a smaller count. **Add slide** lets you write your own.
- Use **Explore fields** to search column profiles. A long workbook can have more fields than slides. The field index keeps those summaries accessible. **Source index** shows the original passages. The Edit tab also lets you upload a picture for a particular slide.

## Workbook coverage and artwork

For spreadsheet uploads, the composer text and objective guide the plan. Attach extra evidence as a text file. Check **Workbook coverage** for record counts, inferred reference sheets, excluded totals and input warnings. The source index retains formula text. An exact-match code list in the same workbook can supply labels and reference values. Check the classification before sharing, especially for unlabeled tables.

For recognized status lists the app counts entries, summarizes pending work and sums supported quantity fields. It keeps these calculations and the associated copy local even with a cloud writing mode selected. It preserves duplicate names as separate entries. Blank cells and text are excluded from numeric totals. The Review panel flags some missing and invalid values for follow-up.

The XLSX reader recognizes timetables with consecutive numbered period headers and numbered days or weekdays, including schedules arranged side by side. It counts each marked period, expands merged cells across their periods and skips blank cells, breaks, open hours and dashes. The summary compares grids on the same cycle. Check **Workbook coverage** for hidden sheets and grid counts. Faculty, room and section views may describe the same class, so their totals remain separate. A room code in another timetable is a prompt to verify a booking. It cannot prove a conflict.

**Source analysis + Gemini** defaults to **Leadership Meet** and **Bundled artwork**. The design uses navy slides, teal headings, matching cover and closing artwork, and editable PowerPoint charts and tables. When measures share the same categories, a compact table can show the last measure alongside it as a chart. Choose another design or image provider to override the defaults. If Gemini is unavailable, the local analysis and layout still work and the storyboard reports the issue.

**Presentation artwork** uses bundled illustrations in Auto and the NVIDIA image provider in NVIDIA mode by default. You can also select a provider independently. The selected image provider can receive up to three locally selected preset descriptions per plan. Generation stops on a provider error. It sends no workbook rows to the image provider. Provider fees and quotas can apply. If an image is missing, blank or rejected, the storyboard reports the issue and uses available bundled art. To request a specific picture, open **Edit → Generate a picture** on a text or picture slide. Only the description and styling are sent. Review the preview before applying it. A failed request leaves the existing picture in place.

Both PowerPoint exports check the slide count and required text or media links before downloading. The visual export checks each captured page for blank pixels and retries failed captures. Use the editable version for native tables and chart objects and the visual version to preserve the browser layout.

## Optional cloud writing

**Auto** keeps spreadsheet processing local. For external writing, select **Source analysis + NVIDIA** or **Source analysis + Gemini**. Set `NVIDIA_API_KEY` or `GEMINI_API_KEY` in `backend/.env` (or as a local environment variable) and restart the launcher. Keep secrets out of browser code, screenshots and shared copies. The optional model names are in `backend/.env.example`:

- `GEMINI_MODEL` defaults to `gemini-helium` (free-tier text model in Google AI Studio; the legacy `gemini-2.5-flash` text model is deprecated and can return HTTP 404 on newer projects/keys — update `GEMINI_MODEL=gemini-helium` in `backend/.env` if it still specifies `gemini-2.5-flash`, then restart). Responses ignore internal `thought` parts, omit unsupported `temperature` on Gemini 3.6+/3.8+ and Helium/Hydrogen models, send `responseSchema` for structured JSON, set `thinkingLevel: "MINIMAL"` for `gemini-helium` (`"LOW"` for `gemini-hydrogen`, overridable via `GEMINI_THINKING_LEVEL`) with `maxOutputTokens: 4096` and a 60s per-batch timeout, batch up to 5 slides per request (capped at 3 batches / 15 slides per run to respect free-tier 5 RPM / 20 RPD limits), preserve accepted edits from earlier batches if a later batch fails, and report timeout/network errors distinctly from malformed responses. Slide checks allow reordered wording and trailing-zero formatting equivalence when all exact values and units match, and validate each slide individually.
- `GEMINI_IMAGE_MODEL` defaults to `gemini-3.1-flash-image`.
- `GET /api/studio/status` reports `geminiConfigured` (boolean only, never the key) and `geminiModel`, and the creation screen shows whether `GEMINI_API_KEY` is configured when **Source analysis + Gemini** is selected.

Check your account limits and prices before enabling cloud use.

### Excel workbook compatibility

The XLSX/XLS reader supports native Excel tables, leading merged title/subtitle banners above data tables (preserved as metadata rather than counted as records), vertical merged category labels, Excel 365 `ArrayFormula` cells, trailing blank columns, offset category columns, underscore helper sheets such as `DATA_DICTIONARY`, legacy `.xls` dates/booleans/errors, and boolean cells with percentage formats. Large secondary sheets are kept as data tables rather than misclassified as lookup codebooks, and dimensionless `Discount` rates are kept separate from currency `Discounts` totals. The 500,000 populated-cell safety limit per worksheet remains in place to protect browser memory.

When cloud writing is used, the request sends the selected provider the audience instructions, draft slide text, supporting points and up to 400 aggregate field summaries for context. The app computes the numbers first. It does not attach the workbook. Labels, summaries and slide text can still contain personal information. The provider returns wording suggestions. The app keeps the original draft when a call fails or a proposed change fails its checks. The storyboard reports the outcome. Compare changed wording against the originals and review the meaning of each claim. Matching figures alone cannot guarantee a correct interpretation.

In the editor, choose a cloud rewrite from the menu below a slide to send that slide’s text, speaker notes, linked claims and requested edit. Review the preview before applying. Quick edits and resizing stay local regardless of the writing mode.

## Design, motion and slide requests

- Studio uses a consistent navy and teal theme by default. Select a template to override it. A deck can combine a key finding, exact figures in editable tables, charts for comparisons and follow-up actions when the data supports them. Regenerating a saved deck uses its stored source index. Upload a workbook again to run the latest reader.
- On the home screen, **Templates** selects a starting design for a new deck. **My decks** opens saved work. Inside a deck, open **Templates** to preview a new design. The gallery uses the selected slide. Pick a thumbnail, browse other slides and choose **Apply to deck** or **Cancel**. The adaptive design is available alongside 42 templates. Applying a template resets slide-specific color and alignment overrides and reruns checks. The template stays selected on regeneration until you choose the adaptive option again.
- In **My decks**, the preview follows the first slide. Reordering the deck changes the preview after saving.
- In the box below the active slide, try “Change the title to Cash flow review”, “Move the chart to the left”, “Use a dot plot” or “Make the title bigger”. Use Shift+Enter between requests. Review the preview, then choose **Apply change**. Undo restores the previous version. Quick edits recognize specific commands. Unsupported instructions leave the slide alone. Choose **Local AI rewrite** for free-form copy changes when Ollama is available. Read the preview and recheck any edited figures.
- Use **Present** to see charts travel between slides with guided motion. Reduced motion disables these transitions. The editable PowerPoint uses native Office objects with simpler geometry. Choose **Replay motion** to preview a slide. Studio HTML plays the animated presentation offline using the arrow keys. The visual PowerPoint uses rendered slide images. Both Studio PowerPoint modes include standard transitions when enabled. The chart movement between slides is available in Present and Studio HTML. PDF and PNG are static.

## Make a presentation from a spreadsheet

1. Choose **Attach files** and select XLSX, XLS or CSV. Leave **Auto · Spreadsheet analysis** selected. Try the bundled Sales workbook in the samples folder.
2. Optionally set **Slides** and the audience or slide topics. Choose **Plan presentation**. Check the record count, claims, source locations and warnings. Reorder slides or choose another analysis focus before building.
3. Choose **Build & inspect**. Use **Review** to resolve warnings, **Source index** to inspect evidence, and **Present** for browser motion. **Export** offers editable PowerPoint or rendered copies.

For transaction workbooks, put one transaction on each row under a header containing Debit and Credit. A Date, Balance, Category and Payment Method column enable more checks and charts. A Metric/Value summary in the same workbook can supply independent totals. Excel table ranges identify headers even below a title. Recognized overview and dictionary tabs are indexed separately. Housing tables with the matching purchase fields also get price, financing, risk and property summaries with illustrative images. Other tables use general column analysis. Check the units, header detection and source summary before distributing a deck.

## Optional local AI

For narrative documents, Auto tries Ollama and can fall back to source analysis during planning. To avoid inference for any input, select **Source analysis · No AI**. To skip launching the optional Ollama process, set the environment variable `AUTODECK_SKIP_OLLAMA=1` before startup. This setting does not disable an already running model service.

To enable AI on another computer, install Ollama, start it, then download the configured models once.

    ollama pull qwen3.5:4b-q4_K_M
    ollama pull qwen3-vl:2b-instruct

The launcher creates backend/.env from .env.example if missing. The defaults use an 8,192-token context and limit launcher-managed Ollama to one loaded model. Restart the API after editing the configuration. Check **Local AI · Ollama** for model availability. Local inference may be slow on low-memory computers. Spreadsheets in Auto bypass it even when available.

## Storage and troubleshooting

- Reopen the same address in the same browser profile for guest decks. Clearing site data deletes guest projects. Account projects use a separate local database. A blank JWT_SECRET signs accounts out when the server restarts.
- Keep ports 5173 and 8000 available. Check [API health](http://127.0.0.1:8000/api/health) if planning fails. Start the complete app from this folder, including the Python service.
- See [the workflow and limits](docs/Studio.md), [implementation audit](docs/Audit.md) and [test commands](docs/Tests.md). Older demo and design material describes the classic editor.
