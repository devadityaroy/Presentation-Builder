# Studio verification

## Reproduce

Start the app using the launcher. Activate the Python environment from the project root with `source backend/.venv/bin/activate` on macOS or `backend\.venv\Scripts\Activate.ps1` in Windows PowerShell.

Run the backend suite from the backend folder.

    python -m pytest -q

Run the frontend checks from the frontend folder.

    npm run build
    node src/verify.mjs check.pptx

For browser tests, return to the project root with both servers running. Install the optional test runner in the activated environment.

    python -m pip install playwright
    python -m playwright install chromium --only-shell
    python smoke.py

To verify a transaction file, replace the example filename and expected count.

    python smoke.py "path/to/ledger.xlsx" --records 100

Pass a slide count to test planning and a model-free shorten and restore cycle.

    python smoke.py "path/to/housing.xlsx" --records 100 --slides 15

The browser test uses a fresh Chromium profile. It attaches the actual workbook, reviews the storyboard, checks rendered slides, searches the source index, exercises the presenter, downloads both PowerPoint formats and PDF, checks slide counts and rendered pixels, restores a slide, regenerates the deck and makes a deliberately unsupported edit. It expects that edit to trigger review. The test also rejects unexpected Studio API calls.

## macOS test record

- 38 backend tests passed. Register tests cover links, summary rows, headerless references, late records, invalid cells, short drafts, image decoding and blank image rejection. These include source indexing, unsupported claims, ledger discrepancies, cross-workbook isolation, model fallback and complete row coverage at 100, 1,000 and 10,000 CSV records with model calls blocked.
- The housing workbook produced 100 records and 200 indexed fields. Three illustrations, four charts, narrative sections and a conclusion fit in 15 slides. A separate browser test pinned a slide and resized from 15 to 8, back to 15, and then to 18. HTML played offline. Both PowerPoint files contained 15 slides and 14 standard transitions.
- The production build and theme, sharing and editable export checks passed. Vite reported a large bundle warning.
- The Mac launcher started the API and frontend with Ollama stopped. The browser tests passed with a 100-transaction XLSX and the bundled sales workbook.
- For the financial workbook, independent decimal calculations matched 100 running balances, 12 period values, eight category values, five payment method values and the summary totals. Both PowerPoints reopened programmatically with seven slides and notes. The editable version contained three native charts. PDF, offline HTML and PNG ZIP each contained seven slides.
- Local model and vision calls were exercised separately. Incorrect figures and invalid outputs can occur. The planner checks model responses and can switch to source analysis on a planning error.

A Windows runtime and desktop PowerPoint were unavailable for this test run. Browser measurements and programmatic file checks do not verify desktop Office rendering. No maximum supported record count was established by the CSV tests.


## Design and editor regression checks

The design sweep rendered all 42 gallery choices and three further adaptive editions against the seven-slide transaction workbook and four-slide sales workbook. All passed the browser layout checks. Programmatic checks include palette contrast, content bounds, overlap, chart value integrity and reference coverage.

The editor walkthrough used a clean Chromium profile and exercised preview, cancel, apply, restyling from My decks, undo, label placement, title edits, guided transitions, rapid navigation, reduced motion, native PPTX and PDF. The WebGL creation page was inspected at 1440, 1280, 1024 and 390 pixel widths. The graphics fallback also ran with WebGL disabled. The local AI copy endpoint was exercised with a live model. Validation tests cover unsupported figures and extra response fields.
