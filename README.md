# AutoDeck Studio

**Turn a spreadsheet, a set of documents or a short brief into a presentation you can check, edit and export.**

AutoDeck reads your sources, plans a storyboard, builds the slides and keeps figures linked to where they came from. It runs on your own computer. Guest mode needs no account, and spreadsheet analysis needs no AI model, API key or Office installation.

## Features

- **Many source types:** XLSX, XLS, CSV, PDF, DOCX, PPTX, POTX, TXT, Markdown, JPEG, PNG, WebP and public HTTPS articles.
- **Computed figures:** spreadsheets are analysed in Python, not by a language model. Transaction ledgers are reconciled against running balances and totals where available.
- **Storyboard first:** reorder, rewrite, resize (1–150 slides, evidence permitting) and pin slides before building.
- **Traceable claims:** a source index links extracted information to its file and location.
- **Automatic checks:** text fit, collisions, contrast, missing assets and changes to chart data.
- **Design:** an adaptive layout plus 42 templates, with previews using your own slides.
- **Editing:** plain-language quick edits, speaker notes, undo and version history.
- **Presenting:** animated transitions between charts, with reduced-motion support.
- **Export:** editable PowerPoint, visual PowerPoint, PDF, PNG and offline HTML.

## How it works

```mermaid
flowchart LR
    A[Files, URL or brief] --> B[Index sources]
    B --> C[Analyse and plan]
    C --> D[Review storyboard]
    D --> E[Build and check slides]
    E --> F[Present or export]
```

## Quick start

**You need:** [Python 3.12](https://www.python.org/downloads/) and [Node.js 22+](https://nodejs.org/) with npm.

```bash
git clone https://github.com/devadityaroy/Presentation-Builder.git
cd Presentation-Builder
python3.12 start.py          # Windows: py -3.12 start.py
```

You can also double-click `Start-Mac.command` or `Start-Windows.bat`.

The launcher creates a virtual environment, installs dependencies, copies `backend/.env.example` to `backend/.env` and starts both servers. The app opens at **http://127.0.0.1:5173**. Press `Ctrl+C` to stop it. The first launch needs internet access to download packages.

### Try it in a minute

1. Choose **Attach files** and pick `samples/Sales.xlsx`. Use **Presentation settings** to change slide count, writing mode or imagery.
2. Choose **Plan presentation** and review the storyboard.
3. Choose **Build & inspect**.
4. Press **Present**, or open **Export**.

### Docker

```bash
cp backend/.env.example backend/.env
docker compose up --build
```

Local AI is not available in this setup, because the backend looks for Ollama inside its own container.

## Generation modes

| Mode | What it does | What leaves your computer |
| --- | --- | --- |
| **Auto** (spreadsheets) | Computes figures directly from the tables | Nothing |
| **Auto** (other sources) | Plans with a local Ollama model, falling back to source analysis | Nothing |
| **Source analysis · No AI** | Summarises tables and ranks original sentences | Nothing |
| **Source analysis + NVIDIA / Gemini** | Computes locally, then asks the provider to improve wording | Brief, draft slide text and aggregate field summaries |
| **Local AI · Ollama** | Model-based planning for documents; spreadsheets are still computed directly | Nothing |
| **Classic data report** | Account-based report with data refresh and PowerPoint master templates | Nothing |

URL imports contact the site you enter. Cloud image providers receive image descriptions. Share links contain visible slide text and chart values, and cannot be revoked.

### Optional: local AI

Install [Ollama](https://ollama.com/), then pull the default models:

```bash
ollama pull qwen3.5:4b-q4_K_M
ollama pull qwen3-vl:2b-instruct
```

Set `AUTODECK_SKIP_OLLAMA=1` to stop the launcher from starting Ollama.

### Optional: cloud writing and images

Add `NVIDIA_API_KEY` or `GEMINI_API_KEY` to `backend/.env` and restart. Provider fees and quotas may apply. Never commit this file.

### Photos and motion

AutoDeck selects local photos by topic and uses template artwork when the subject is unfamiliar. Selecting a gallery template applies its cover photo and layout. Uploaded photos and provider-generated artwork take priority. Both PowerPoint downloads include the artwork. Editable PowerPoint keeps text and data editable over a composed photo layer. Visual PowerPoint preserves the exact web typography as rendered slide images. Choose **No extra images** in presentation settings to keep only source images. If a cloud photo request fails, AutoDeck reports the issue and tries relevant local photos. The picture editor also offers an optional vector fallback.

Illustrated slides can pan or zoom in Present and offline HTML. Reduced motion disables the effect. Photos stay still in PowerPoint, PDF and PNG. Share links may use smaller photos to meet URL length limits. Use HTML for the full-size files.

## Tips

- **Set the length:** enter a number in **Slides**, or write “Make 15 slides” in your brief.
- **Assign topics:** put instructions on their own lines, such as `Slide 3: mortgage status`.
- **Quick edits:** try “Change the title to Cash flow review”, “Use a dot plot” or “Make the title bigger”.
- **Ledgers:** use one transaction per row with `Debit` and `Credit` headers. `Date`, `Balance`, `Category` and `Payment Method` enable more checks and charts.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 18, Vite 6, Tailwind CSS, Recharts, Framer Motion, PptxGenJS, jsPDF |
| Backend | Python 3.12, FastAPI, SQLAlchemy, pandas, openpyxl, python-docx, python-pptx, PyMuPDF |
| AI (optional) | Ollama, NVIDIA, Gemini |

## Project structure

```text
backend/
  app/routers/     API endpoints
  app/services/    ingestion, analysis, planning, artwork, export
  tests/           pytest suite
frontend/src/      storyboard, editor, renderer, presenter, export
samples/           example workbooks, documents and templates
docs/              usage notes, design notes and test records
start.py           one-command launcher
smoke.py           end-to-end browser test
```

## Testing

Activate the virtual environment (`source backend/.venv/bin/activate`, or `backend\.venv\Scripts\Activate.ps1` on Windows), then:

```bash
cd backend && python -m pytest -q                  # backend tests
cd ../frontend && npm run build                    # production build
node src/verify.mjs check.pptx                     # export checks
```

For the browser test, keep the app running and, from the project root:

```bash
python -m pip install playwright
python -m playwright install chromium --only-shell
python smoke.py
```

## Limitations

- Uploads are limited to 20 MB per file. Macro-enabled Office files are rejected.
- Scanned documents and unusual table layouts need manual review.
- Save formula workbooks with calculated values before uploading.
- Passing checks do not prove that the source data or an interpretation is correct.
- Editable PowerPoint uses simpler layouts and motion than the browser version.
- Guest decks live in your browser; clearing site data deletes them.
- With a blank `JWT_SECRET`, accounts are signed out when the server restarts.

## Documentation

- [Using Studio](docs/Studio.md): modes, checks, limits and privacy
- [Testing](docs/Tests.md)
- [Implementation audit](docs/Audit.md)
